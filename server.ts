import express from "express";
import path from "path";
import multer from "multer";
import { spawn, type ChildProcessWithoutNullStreams } from "child_process";
import fs from "fs";
import net from "net";
import os from "os";
import http from "http";

// Python do sistema (no Windows "python3" costuma não existir ou abrir a Microsoft Store) e saída em UTF-8
const PYTHON_CMD = process.platform === 'win32' ? 'python' : 'python3';
const PY_ENV = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' };
const APP_ROOT = process.cwd();

// Um erro inesperado em uma rota não pode derrubar o servidor (e com ele os downloads em andamento)
process.on('uncaughtException', (err) => console.error('Erro não tratado:', err));
process.on('unhandledRejection', (err) => console.error('Promessa rejeitada sem tratamento:', err));

// Só o próprio computador acessa o servidor (ele abre pastas e lê arquivos locais).
// Para usar pela rede local de propósito, inicie com HOST=0.0.0.0.
const HOST = process.env.HOST || '127.0.0.1';
// Porta própria (o VideoStudio usa a 3000): os dois apps podem ficar abertos ao mesmo tempo
const DEFAULT_PORT = 3100;

// Arquivos que o app mostra (prévia de vídeo, áudio e imagem) ou lê do computador
const MEDIA_EXT = /\.(mp4|m4v|mkv|webm|mov|avi|wmv|flv|ts|mts|m2ts|3gp|ogv|mpg|mpeg|mp3|m4a|m4b|aac|ogg|oga|opus|wav|flac|wma|aiff?|alac|mka|jpe?g|png|webp|gif|bmp|avif|heic|srt|vtt|lrc|ass|txt|json)$/i;

function isPortFree(port: number, host: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', (err: any) => {
      if (err.code === 'EADDRINUSE' || err.code === 'EACCES') resolve(false);
      else if (err.code === 'EADDRNOTAVAIL' || err.code === 'EAFNOSUPPORT') resolve(true); // sem IPv6 nesta máquina
      else reject(err);
    });
    server.listen(port, host, () => server.close(() => resolve(true)));
  });
}

async function getAvailablePort(startPort: number, extraHosts: string[] = []): Promise<number> {
  for (let port = startPort; port < startPort + 100; port++) {
    let free = true;
    for (const host of ['::', '0.0.0.0', HOST, ...extraHosts]) {
      if (!(await isPortFree(port, host))) { free = false; break; }
    }
    if (free) return port;
  }
  throw new Error(`Nenhuma porta livre a partir de ${startPort}`);
}

const uploadsDir = path.join(APP_ROOT, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });
const upload = multer({ dest: uploadsDir, limits: { fileSize: 16 * 1024 ** 3 } });

const novoId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const nomeSeguro = (s: string) => String(s || '').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);

// ===== Serviço Python (videostudio.interface servico) =====
// Fica aberto junto com o servidor: análises de links, dados de arquivos e previsões respondem rápido,
// sem carregar o yt-dlp de novo a cada pedido. Se cair, sobe de novo no próximo pedido.
type Pendente = { ok: (v: any) => void; timer: NodeJS.Timeout };
let servico: ChildProcessWithoutNullStreams | null = null;
let servicoPronto: Promise<void> | null = null;
const pendentes = new Map<string, Pendente>();

function iniciarServico(): Promise<void> {
  if (servico && servico.exitCode === null && servicoPronto) return servicoPronto;
  const proc = spawn(PYTHON_CMD, ['-u', '-m', 'videostudio.interface', 'servico'], { env: PY_ENV, windowsHide: true, cwd: APP_ROOT });
  servico = proc;
  let resto = '';
  let erro = '';
  servicoPronto = new Promise<void>((pronto, falhou) => {
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (d: string) => {
      resto += d;
      const linhas = resto.split('\n');
      resto = linhas.pop() || '';
      for (const l of linhas) {
        const t = l.trim();
        if (!t.startsWith('{')) continue;
        try {
          const msg = JSON.parse(t);
          if (msg.pronto) { pronto(); continue; }
          const p = pendentes.get(String(msg.id));
          if (p) { clearTimeout(p.timer); pendentes.delete(String(msg.id)); p.ok(msg.resposta); }
        } catch { /* linha incompleta */ }
      }
    });
    proc.stderr.on('data', (d) => { erro = (erro + d.toString()).slice(-4000); });
    proc.on('error', (e) => falhou(e));
    proc.on('close', (code) => {
      servico = null;
      servicoPronto = null;
      falhou(new Error(erro.trim().split('\n').pop() || `o serviço saiu (código ${code})`));
      // Quem esperava resposta recebe o erro (e o próximo pedido sobe o serviço de novo)
      for (const [id, p] of pendentes) {
        clearTimeout(p.timer);
        p.ok({ ok: false, code: 'err_service', error: explicarFalha(erro, code), details: erro.slice(-2000) });
        pendentes.delete(id);
      }
    });
  });
  servicoPronto.catch(() => undefined);
  return servicoPronto;
}

function explicarFalha(stderr: string, code: number | null): string {
  const missing = stderr.match(/No module named '([^']+)'/);
  if (missing) return `Falta a biblioteca do Python "${missing[1]}". Rode o instalador de novo (ou: pip install ${missing[1].replace(/_/g, '-')}).`;
  if (/ENOENT|not recognized|não é reconhecido/i.test(stderr)) return 'Python não encontrado. Rode o instalador de novo.';
  const last = stderr.trim().split('\n').filter(Boolean).pop();
  return last ? last.slice(0, 300) : `O motor parou inesperadamente${code !== null ? ` (código ${code})` : ''}.`;
}

async function pedirServico(comando: string, dados: any, limiteMs = 180_000): Promise<any> {
  try { await iniciarServico(); } catch (e: any) {
    return { ok: false, code: 'err_service', error: explicarFalha(String(e?.message || e), null) };
  }
  const id = novoId();
  return new Promise((ok) => {
    const timer = setTimeout(() => { pendentes.delete(id); ok({ ok: false, code: 'err_timeout', error: 'O motor demorou demais para responder.' }); }, limiteMs);
    pendentes.set(id, { ok, timer });
    servico!.stdin.write(JSON.stringify({ id, comando, dados }) + '\n');
  });
}

// ===== Trabalhos (download, conversão, transcrição...) =====
// Cada trabalho é um processo (python -m videostudio.interface trabalho pedido.json) que manda eventos em linhas
// JSON. O app acompanha pelo id (GET /api/jobs/:id?from=N), então recarregar a página não perde nada.
// Parar = encerrar o processo: os pedaços já baixados (.part) ficam e o download continua de onde parou.
type Job = { id: string; chave?: string; tipo: string; events: any[]; status: 'running' | 'done' | 'error' | 'stopped'; proc?: ReturnType<typeof spawn>; started: number };
const jobs = new Map<string, Job>();

function iniciarJob(tipo: string, args: string[], pedidoArquivo?: string): Job {
  const id = novoId();
  const job: Job = { id, tipo, events: [], status: 'running', started: Date.now() };
  jobs.set(id, job);
  const proc = spawn(args[0], args.slice(1), { env: PY_ENV, windowsHide: true, cwd: APP_ROOT });
  job.proc = proc;
  let buffer = '';
  let stderr = '';
  const linha = (l: string) => {
    const t = l.trim();
    if (!t) return;
    if (t.startsWith('{')) {
      try {
        const ev = JSON.parse(t);
        job.events.push(ev);
        if (ev.type === 'done') job.status = 'done';
        if (ev.type === 'error') job.status = 'error';
        return;
      } catch { /* não é JSON */ }
    }
    job.events.push({ type: 'log', message: t.slice(0, 500) });
  };
  proc.stdout!.setEncoding('utf8');
  proc.stdout!.on('data', (d) => { buffer += d; const ls = buffer.split('\n'); buffer = ls.pop() || ''; ls.forEach(linha); });
  proc.stderr!.on('data', (d) => { stderr = (stderr + d.toString()).slice(-4000); });
  proc.on('error', (err) => { job.status = 'error'; job.events.push({ type: 'error', code: 'err_service', error: `Não foi possível iniciar o Python: ${err.message}` }); });
  proc.on('close', (code) => {
    if (buffer) linha(buffer);
    job.proc = undefined;
    if (pedidoArquivo) { try { fs.unlinkSync(pedidoArquivo); } catch { /* já saiu */ } }
    if (job.status === 'running') {
      job.status = code === 0 ? 'done' : 'error';
      if (code === 0) job.events.push({ type: 'done' });
      else job.events.push({ type: 'error', code: 'err_unknown', error: explicarFalha(stderr, code), details: stderr.slice(-2000) });
    }
    for (const [k, j] of jobs) if (j.status !== 'running' && Date.now() - j.started > 3600_000) jobs.delete(k);
  });
  return job;
}

function pararJob(job: Job) {
  const p = job.proc;
  if (p && p.exitCode === null) {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(p.pid), '/f', '/t'], { windowsHide: true });
    else { try { p.kill('SIGTERM'); } catch { /* já saiu */ } }
  }
}

async function startServer() {
  const app = express();
  const PORT = await getAvailablePort(Number(process.env.PORT) || DEFAULT_PORT);
  const hmrPort = await getAvailablePort(24778, ['::1']);

  // Sobras de sessões anteriores (pedidos e envios do navegador)
  try { for (const name of fs.readdirSync(uploadsDir)) fs.rmSync(path.join(uploadsDir, name), { force: true, recursive: true }); } catch { /* opcional */ }

  // O serviço Python já começa a carregar (o primeiro link colado responde mais rápido)
  iniciarServico().catch(() => undefined);

  app.use(express.json({ limit: '25mb' }));

  // ===== Biblioteca e ajustes (na pasta do usuário, iguais para qualquer janela ou porta) =====
  const LIB_DIR = path.join(os.homedir(), '.video-studio');
  const LIB_FILE = path.join(LIB_DIR, 'library.json');
  const SETTINGS_FILE = path.join(LIB_DIR, 'settings.json');
  const gravarJson = (arquivo: string, dados: any) => {
    fs.mkdirSync(LIB_DIR, { recursive: true });
    const tmp = arquivo + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(dados));
    fs.renameSync(tmp, arquivo); // troca de uma vez: nunca fica um arquivo pela metade
  };
  app.get('/api/library', (req, res) => {
    try {
      if (!fs.existsSync(LIB_FILE)) return res.json({ exists: false, history: [] });
      const data = JSON.parse(fs.readFileSync(LIB_FILE, 'utf8'));
      res.json({ exists: true, history: Array.isArray(data.history) ? data.history : [] });
    } catch (e) { res.json({ exists: false, history: [], error: String(e) }); }
  });
  app.post('/api/library', express.json({ limit: '100mb' }), (req, res) => {
    const history = Array.isArray(req.body?.history) ? req.body.history : null;
    if (!history) return res.status(400).json({ error: 'dados inválidos' });
    try { gravarJson(LIB_FILE, { version: 1, history }); res.json({ success: true }); }
    catch (e) { res.status(500).json({ error: String(e) }); }
  });
  app.get('/api/settings', (req, res) => {
    try {
      if (!fs.existsSync(SETTINGS_FILE)) return res.json({ exists: false, settings: {} });
      const data = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
      res.json({ exists: true, settings: data.settings && typeof data.settings === 'object' ? data.settings : {} });
    } catch (e) { res.json({ exists: false, settings: {}, error: String(e) }); }
  });
  app.post('/api/settings', (req, res) => {
    const settings = req.body?.settings;
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return res.status(400).json({ error: 'dados inválidos' });
    try { gravarJson(SETTINGS_FILE, { version: 1, settings }); res.json({ success: true }); }
    catch (e) { res.status(500).json({ error: String(e) }); }
  });

  // Quais arquivos da biblioteca ainda existem (apagados ou movidos fora do app somem da lista)
  app.post('/api/exists', (req, res) => {
    const paths: string[] = Array.isArray(req.body?.paths) ? req.body.paths.slice(0, 5000) : [];
    res.json({ exists: paths.map(p => { try { return fs.existsSync(String(p)); } catch { return false; } }) });
  });

  // Apagar arquivos gerados (pela Biblioteca): só arquivos de mídia, nunca pastas
  app.post('/api/delete-files', (req, res) => {
    const paths: string[] = Array.isArray(req.body?.paths) ? req.body.paths : [];
    const removidos: string[] = [];
    for (const p of paths) {
      const arq = path.resolve(String(p));
      try {
        if (!MEDIA_EXT.test(arq) || !fs.statSync(arq).isFile()) continue;
        fs.rmSync(arq, { force: true });
        removidos.push(arq);
      } catch { /* já não existe */ }
    }
    res.json({ removed: removidos });
  });

  // ===== Motor =====
  const COMANDOS: Record<string, number> = {
    analisar: 180_000, arquivo: 90_000, prever: 60_000, componentes: 60_000, metadados: 60_000,
    gravar_metadados: 300_000, pasta_padrao: 20_000, instalar_componente: 900_000, instalar_ferramenta: 900_000,
  };
  app.post('/api/engine/:comando', async (req, res) => {
    const comando = req.params.comando;
    if (!(comando in COMANDOS)) return res.status(400).json({ ok: false, error: 'Comando desconhecido.' });
    res.json(await pedirServico(comando, req.body || {}, COMANDOS[comando]));
  });

  app.post('/api/jobs', (req, res) => {
    const pedido = req.body?.pedido;
    if (!pedido || typeof pedido !== 'object' || !pedido.acao || !pedido.item) return res.status(400).json({ error: 'Pedido inválido.' });
    // O mesmo pedido já está rodando (clique duplo, duas janelas): acompanha o que existe em vez de fazer outro
    const chave = JSON.stringify(pedido);
    for (const j of jobs.values()) if (j.chave === chave && j.status === 'running') return res.json({ id: j.id });
    const arquivo = path.join(uploadsDir, `pedido_${novoId()}.json`);
    fs.writeFileSync(arquivo, JSON.stringify(pedido), 'utf-8');
    const job = iniciarJob(String(pedido.acao), [PYTHON_CMD, '-u', '-m', 'videostudio.interface', 'trabalho', arquivo], arquivo);
    job.chave = chave;
    res.json({ id: job.id });
  });
  app.get('/api/jobs/:id', (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job) return res.status(404).json({ error: 'Trabalho não encontrado (o app foi reiniciado?).', lost: true });
    const from = Math.max(0, Number(req.query.from) || 0);
    res.json({ status: job.status, events: job.events.slice(from), next: job.events.length });
  });
  app.post('/api/jobs/:id/stop', (req, res) => {
    const job = jobs.get(req.params.id);
    if (job) { job.status = 'stopped'; pararJob(job); }
    res.json({ ok: true });
  });

  // ===== Imagens e arquivos =====
  // Miniaturas dos sites pelo servidor: sem o bloqueio entre sites (a cor do card é lida da imagem)
  const cacheMiniaturas = new Map<string, { at: number; tipo: string; buf: Buffer }>();
  app.get('/api/thumb', async (req, res) => {
    const url = String(req.query.url || '');
    let valido = false;
    try { const u = new URL(url); valido = u.protocol === 'https:' || u.protocol === 'http:'; } catch { /* inválido */ }
    if (!valido) return res.status(400).end();
    const c = cacheMiniaturas.get(url);
    if (c) return res.set('Cache-Control', 'public, max-age=86400').type(c.tipo).send(c.buf);
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' }, signal: AbortSignal.timeout(20000) });
      const tipo = r.headers.get('content-type') || '';
      if (!r.ok || !tipo.startsWith('image/') || tipo.includes('svg')) return res.status(404).end();
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 8 * 1024 ** 2) {
        cacheMiniaturas.set(url, { at: Date.now(), tipo, buf });
        if (cacheMiniaturas.size > 400) cacheMiniaturas.delete(cacheMiniaturas.keys().next().value!);
      }
      res.set('Cache-Control', 'public, max-age=86400').type(tipo).send(buf);
    } catch { res.status(404).end(); }
  });

  // Um arquivo do computador para a prévia (vídeo, áudio, imagem ou texto), com avanço pela barra (Range)
  app.get('/api/media', (req, res) => {
    const arquivo = path.resolve(String(req.query.path || ''));
    if (!MEDIA_EXT.test(arquivo)) return res.status(400).end();
    if (!fs.existsSync(arquivo)) return res.status(404).end();
    res.sendFile(arquivo, { dotfiles: 'allow', acceptRanges: true });
  });

  // Navegador (sem o caminho do arquivo): o arquivo é enviado e guardado na pasta do app para o motor ler
  app.post('/api/upload', upload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
    const pasta = path.join(uploadsDir, novoId());
    fs.mkdirSync(pasta, { recursive: true });
    const destino = path.join(pasta, nomeSeguro(String(req.body?.filename || req.file.originalname)) || 'arquivo');
    fs.renameSync(req.file.path, destino);
    res.json({ path: destino });
  });

  // ===== Pastas =====
  app.post('/api/open-folder', (req, res) => {
    try {
      const folderPath = path.normalize(String(req.body?.path || ''));
      if (!folderPath || folderPath.includes('"')) return res.status(400).json({ success: false });
      const isFile = Boolean(req.body?.isFile);
      if (!isFile && !fs.existsSync(folderPath)) {
        try { fs.mkdirSync(folderPath, { recursive: true }); } catch { return res.status(404).json({ success: false }); }
      }
      let program: string;
      let args: string[];
      if (process.platform === 'win32') {
        program = 'explorer.exe';
        args = isFile ? [`/select,"${folderPath}"`] : [`"${folderPath}"`];
      } else if (process.platform === 'darwin') {
        program = 'open';
        args = isFile ? ['-R', folderPath] : [folderPath];
      } else {
        program = 'xdg-open';
        args = [isFile ? path.dirname(folderPath) : folderPath];
      }
      const child = spawn(program, args, { detached: true, stdio: 'ignore', windowsVerbatimArguments: process.platform === 'win32' });
      child.once('spawn', () => { child.unref(); res.json({ success: true }); });
      child.once('error', () => { if (!res.headersSent) res.status(500).json({ success: false }); });
    } catch { res.status(500).json({ success: false }); }
  });

  // Abrir um arquivo no programa padrão do sistema (o player de vídeo, por exemplo)
  app.post('/api/open-file', (req, res) => {
    const arquivo = path.resolve(String(req.body?.path || ''));
    if (!MEDIA_EXT.test(arquivo) || !fs.existsSync(arquivo) || arquivo.includes('"')) return res.status(400).json({ success: false });
    const [program, args] = process.platform === 'win32' ? ['cmd.exe', ['/c', 'start', '""', `"${arquivo}"`]]
      : process.platform === 'darwin' ? ['open', [arquivo]] : ['xdg-open', [arquivo]];
    const child = spawn(program as string, args as string[], { detached: true, stdio: 'ignore', windowsVerbatimArguments: process.platform === 'win32', windowsHide: true });
    child.once('spawn', () => { child.unref(); res.json({ success: true }); });
    child.once('error', () => { if (!res.headersSent) res.status(500).json({ success: false }); });
  });

  app.all('/api/select-folder', (req, res) => {
    let program: string;
    let args: string[];
    if (process.platform === 'win32') {
      const psScript = [
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
        'Add-Type -AssemblyName System.Windows.Forms',
        '$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false }',
        '$f = New-Object System.Windows.Forms.FolderBrowserDialog',
        '$f.ShowNewFolderButton = $true',
        "$f.Description = 'VideoStudio'",
        'if ($f.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($f.SelectedPath) }',
      ].join('; ');
      program = 'powershell.exe';
      args = ['-NoProfile', '-STA', '-Command', psScript];
    } else if (process.platform === 'darwin') {
      program = 'osascript';
      args = ['-e', 'POSIX path of (choose folder with prompt "VideoStudio")'];
    } else {
      program = 'zenity';
      args = ['--file-selection', '--directory', '--title=VideoStudio'];
    }
    const child = spawn(program, args);
    let output = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (data) => output += data);
    child.on('error', () => { if (!res.headersSent) res.status(501).json({ error: 'Seletor de pastas indisponível neste sistema' }); });
    child.on('close', () => {
      if (res.headersSent) return;
      const selected = output.trim().replace(/[\\/]+$/, '');
      res.json(selected ? { path: selected } : { cancelled: true });
    });
  });

  // Pasta padrão: Downloads/VideoStudio (a mesma da versão de terminal)
  app.post('/api/default-folder', async (req, res) => {
    // Pasta própria do app (a do motor de terminal é a pasta Downloads inteira)
    const folder = path.join(os.homedir(), 'Downloads', 'VideoStudio');
    try { fs.mkdirSync(folder, { recursive: true }); res.json({ path: folder }); }
    catch { res.status(500).json({ error: 'Não foi possível criar a pasta padrão.' }); }
  });

  app.get('/api/system-info', (req, res) => {
    const cpus = os.cpus();
    res.json({
      cores: cpus.length,
      cpuModel: (cpus[0]?.model || '').replace(/\s+/g, ' ').trim(),
      ramGB: Math.round(os.totalmem() / 1024 ** 3 * 10) / 10,
      platform: process.platform,
    });
  });

  // Identifica o servidor (o app de desktop só reaproveita um servidor que seja do VideoStudio)
  app.get('/api/health', (req, res) => res.json({ app: 'videostudio', ok: true }));

  // ===== Atualizações (GitHub Releases) =====
  const RELEASES_API = 'https://api.github.com/repos/thenauan/video-studio/releases/latest';
  const ZIP_NAME = process.platform === 'win32' ? 'VideoStudio-Windows.zip' : 'VideoStudio-Unix.zip';
  const UA = { 'User-Agent': 'VideoStudio', 'Accept': 'application/vnd.github+json' };
  const versaoAtual = () => {
    try { return String(JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'package.json'), 'utf8')).version || '0.0.0'); }
    catch { return '0.0.0'; }
  };
  const maisNova = (a: string, b: string) => {
    const pa = a.replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
    const pb = b.replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    }
    return false;
  };
  const pastaDev = () => fs.existsSync(path.join(APP_ROOT, '.git'));
  type EstadoAtualizacao = { stage: 'idle' | 'downloading' | 'installing' | 'deps' | 'ready' | 'error'; progress: number; version?: string; message?: string };
  let atualizacao: EstadoAtualizacao = { stage: 'idle', progress: 0 };

  app.get('/api/update/check', async (req, res) => {
    try {
      const r = await fetch(RELEASES_API, { headers: UA });
      if (!r.ok) return res.json({ error: `GitHub respondeu ${r.status}`, current: versaoAtual() });
      const rel: any = await r.json();
      const latest = String(rel.tag_name || '').replace(/^v/, '');
      const asset = (rel.assets || []).find((a: any) => a.name === ZIP_NAME);
      res.json({
        current: versaoAtual(), latest, available: maisNova(latest, versaoAtual()),
        notes: String(rel.body || ''), url: rel.html_url, publishedAt: rel.published_at,
        downloadSize: asset?.size || 0, canInstall: Boolean(asset) && !pastaDev(), devFolder: pastaDev(),
      });
    } catch (e) {
      res.json({ error: `Sem conexão com o GitHub (${String((e as Error).message || e)})`, current: versaoAtual() });
    }
  });
  app.get('/api/update/status', (req, res) => res.json(atualizacao));
  app.post('/api/update/install', async (req, res) => {
    if (['downloading', 'installing', 'deps'].includes(atualizacao.stage)) return res.json({ started: false, ...atualizacao });
    if (pastaDev()) return res.status(409).json({ error: 'Esta é uma pasta de desenvolvimento (git): atualize com git pull.' });
    res.json({ started: true });
    const falhar = (message: string) => { atualizacao = { ...atualizacao, stage: 'error', message }; };
    try {
      atualizacao = { stage: 'downloading', progress: 0 };
      const r = await fetch(RELEASES_API, { headers: UA });
      const rel: any = await r.json();
      const versao = String(rel.tag_name || '').replace(/^v/, '');
      const asset = (rel.assets || []).find((a: any) => a.name === ZIP_NAME);
      if (!asset) return falhar(`A versão ${versao} não tem o arquivo ${ZIP_NAME}.`);
      atualizacao.version = versao;
      const zipPath = path.join(os.tmpdir(), `video-studio-${versao}.zip`);
      const dl = await fetch(asset.browser_download_url, { headers: { 'User-Agent': 'VideoStudio' } });
      if (!dl.ok || !dl.body) return falhar(`Falha no download (${dl.status}).`);
      const total = Number(dl.headers.get('content-length')) || asset.size || 0;
      const saida = fs.createWriteStream(zipPath);
      let recebido = 0;
      const leitor = (dl.body as any).getReader();
      for (;;) {
        const { done, value } = await leitor.read();
        if (done) break;
        recebido += value.length;
        if (!saida.write(Buffer.from(value))) await new Promise<void>(ok => saida.once('drain', () => ok()));
        if (total) atualizacao.progress = Math.min(1, recebido / total);
      }
      await new Promise<void>(ok => saida.end(() => ok()));
      atualizacao = { stage: 'installing', progress: 0, version: versao };
      const resultado: any = await new Promise((ok) => {
        const proc = spawn(PYTHON_CMD, ['updater.py', zipPath, APP_ROOT], { cwd: APP_ROOT, env: PY_ENV, windowsHide: true });
        let fim: any = { error: 'O instalador da atualização parou sem responder.' };
        let resto = '';
        proc.stdout.on('data', (d) => {
          resto += d.toString();
          const linhas = resto.split('\n');
          resto = linhas.pop() || '';
          for (const l of linhas) {
            try {
              const ev = JSON.parse(l);
              if (typeof ev.progress === 'number') atualizacao.progress = ev.progress;
              if (ev.done || ev.error) fim = ev;
            } catch { /* linha incompleta */ }
          }
        });
        proc.on('error', (e) => ok({ error: String(e) }));
        proc.on('close', () => ok(fim));
      });
      fs.rmSync(zipPath, { force: true });
      if (resultado.error) return falhar(resultado.error);
      if (resultado.packageChanged) {
        atualizacao = { stage: 'deps', progress: 0, version: versao };
        const npm = await new Promise<number>((ok) => {
          const p = spawn(process.execPath, [path.join('scripts', 'instalar.mjs')], { cwd: APP_ROOT, env: { ...process.env, ELECTRON_MODE: 'true' }, windowsHide: true });
          p.on('error', () => ok(1));
          p.on('close', (c) => ok(c ?? 1));
        });
        if (npm !== 0) return falhar('A atualização foi extraída, mas as bibliotecas não puderam ser instaladas. Rode o instalador de novo.');
      }
      atualizacao = { stage: 'ready', progress: 1, version: versao };
    } catch (e) {
      falhar(String((e as Error).message || e));
    }
  });
  app.post('/api/update/restart', (req, res) => {
    res.json({ restarting: true });
    setTimeout(() => {
      if (process.env.ELECTRON_MODE) {
        try { fs.writeFileSync(path.join(APP_ROOT, '.reiniciar'), String(Date.now())); } catch { /* reinicia como queda */ }
      } else {
        const raiz = JSON.stringify(APP_ROOT);
        spawn(process.execPath, ['-e', `setTimeout(()=>require('child_process').spawn('npm',['start'],{cwd:${raiz},shell:true,detached:true,stdio:'ignore',windowsHide:true}).unref(),2500)`],
          { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      }
      for (const j of jobs.values()) pararJob(j);
      try { servico?.kill(); } catch { /* já saiu */ }
      process.exit(0);
    }, 300);
  });

  // Rotas que a interface herdada do BookStudio ainda chama e que o VideoStudio não usa: respostas neutras
  app.get('/api/progress', (_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(': ok\n\n');
  });
  app.post('/api/snippet', (req, res) => {
    const p = String(req.body?.path || '');
    if (!p || !fs.existsSync(p)) return res.status(404).json({ error: 'arquivo não encontrado' });
    res.json({ url: `/api/media?path=${encodeURIComponent(p)}` });
  });
  app.post('/api/scan-library', (_req, res) => res.json({ items: [] }));
  app.all(['/api/foreground', '/api/delete-snippet', '/api/clean-cache', '/api/cancel'], (_req, res) => res.json({ success: true }));

  app.all('/api/*', (req, res) => res.status(404).json({ error: `API Route ${req.method} ${req.url} not found` }));

  // Uso normal: a versão compilada (dist/). O modo de desenvolvimento (Vite) só com --dev ou sem a pasta dist.
  const distIndex = path.join(APP_ROOT, 'dist', 'index.html');
  const modoDev = process.argv.includes('--dev') || process.env.NODE_ENV === 'development' || !fs.existsSync(distIndex);
  console.log(modoDev ? 'Interface em modo de desenvolvimento' : 'Interface otimizada (dist)');
  if (modoDev) {
    const { createServer: createViteServer } = await import('vite');
    const react = (await import('@vitejs/plugin-react')).default;
    const tailwindcss = (await import('@tailwindcss/vite')).default;
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.HMR === 'true' ? { port: hmrPort } : false,
        ws: process.env.HMR === 'true' ? undefined : false,
        watch: {
          ignored: (p: string) => {
            const rel = path.relative(APP_ROOT, p);
            if (!rel) return false;
            if (rel.startsWith('..')) return true;
            return !['src', 'public', 'index.html'].includes(rel.split(/[\\/]/)[0]);
          },
        },
      },
      appType: 'spa',
      configFile: false,
      plugins: [react(), tailwindcss()],
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(APP_ROOT, 'dist');
    app.use('/assets', express.static(path.join(distPath, 'assets'), { index: false, maxAge: '30d', immutable: true }));
    app.use(express.static(distPath, { index: false, maxAge: 0 }));
    app.use(express.static(path.join(APP_ROOT, 'public')));
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled error:', err);
    if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'O arquivo é grande demais para enviar pelo navegador.' });
    res.status(500).json({ error: err.message || 'Internal server error' });
  });

  // Ao fechar: os processos do motor saem junto
  const encerrar = () => { for (const j of jobs.values()) pararJob(j); try { servico?.kill(); } catch { /* já saiu */ } process.exit(0); };
  process.on('SIGINT', encerrar);
  process.on('SIGTERM', encerrar);

  if (HOST === '127.0.0.1') {
    const v6 = http.createServer(app);
    v6.on('error', () => { /* sem IPv6 nesta máquina */ });
    v6.listen(PORT, '::1');
  }

  app.listen(PORT, HOST, async () => {
    console.log(`Server running on http://localhost:${PORT}`);
    const url = `http://localhost:${PORT}`;
    if (!process.env.ELECTRON_MODE && !process.env.NO_OPEN) {
      import('child_process').then(({ exec }) => {
        let command = '';
        if (process.platform === 'win32') {
          command = `start msedge --app="${url}" || start chrome --app="${url}" || start "" "${url}"`;
        } else if (process.platform === 'darwin') {
          command = `open -n -a "Google Chrome" --args --app="${url}" || open -n -a "Microsoft Edge" --args --app="${url}" || open "${url}"`;
        } else {
          command = `google-chrome --app="${url}" || microsoft-edge --app="${url}" || chromium-browser --app="${url}" || xdg-open "${url}"`;
        }
        exec(command);
      });
    }
  });
}

startServer();

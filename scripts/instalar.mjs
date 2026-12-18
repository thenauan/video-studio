// Instala e confere as bibliotecas do app (usado pelo instalador, pelo VideoStudio.exe e pelo "npm start").
// O "npm install" sozinho não basta: se arquivos somem de dentro do node_modules (OneDrive, antivírus ou uma
// instalação interrompida), ele vê as pastas, acha que está tudo certo e o app não abre. Aqui cada biblioteca essencial é carregada
// de verdade; se alguma falha, o node_modules é refeito. Só usa módulos do próprio Node.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pasta = path.join(raiz, 'node_modules');

/** O que está faltando ou quebrado ('' se está tudo certo) */
export function problema({ electron = false } = {}) {
  if (!fs.existsSync(pasta)) return 'as bibliotecas ainda não foram instaladas';
  const teste = `
    import fs from 'node:fs';
    for (const m of ['express', 'multer', 'vite', '@vitejs/plugin-react', '@tailwindcss/vite', 'esbuild']) await import(m);
    const r = await import('vite');
    const alvos = ['react', 'react-dom/client', 'motion/react', 'lucide-react', 'react-icons/lu', 'howler', 'tailwindcss/package.json'];
    const { createRequire } = await import('node:module');
    const req = createRequire(process.cwd() + '/package.json');
    for (const a of alvos) if (!fs.existsSync(req.resolve(a))) throw new Error('falta ' + a);`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', teste], { cwd: raiz, encoding: 'utf-8' });
  if (r.status !== 0) return (r.stderr.match(/(?:Error[^\n]*: .*)/)?.[0] || 'bibliotecas incompletas').slice(0, 300);
  if (electron) {
    const exe = process.platform === 'win32' ? 'electron.exe' : process.platform === 'darwin' ? 'Electron.app' : 'electron';
    if (!fs.existsSync(path.join(pasta, 'electron', 'dist', exe))) return 'o Electron não está completo';
  }
  return '';
}

/** Apaga o node_modules. O OneDrive marca pastas como "somente leitura", e o npm não consegue removê-las (EPERM).
 *  O Electron em uso fica: o Windows não deixa apagar um programa aberto. */
function limpar(manterElectron) {
  if (!fs.existsSync(pasta)) return;
  if (process.platform === 'win32') spawnSync('attrib', ['-R', pasta, '/S', '/D'], { stdio: 'ignore' });
  for (const nome of fs.readdirSync(pasta)) {
    if (nome === 'electron' && manterElectron) continue;
    try { fs.rmSync(path.join(pasta, nome), { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); }
    catch (e) { console.error(`Não foi possível apagar ${nome}: ${e.message}`); }
  }
}

function npm(args) {
  const r = spawnSync('npm', args, { cwd: raiz, shell: true, encoding: 'utf-8', maxBuffer: 1 << 26 });
  process.stdout.write(r.stdout || '');
  process.stderr.write(r.stderr || '');
  return r.status === 0;
}

export function garantir({ electron = false } = {}) {
  let falta = problema({ electron });
  if (!falta) return true;
  // Escrita direta: aparece na hora na tela de abertura (o npm, em seguida, bloqueia este processo)
  try { fs.writeSync(1, `Instalando as bibliotecas do app (${falta})...\n`); } catch { /* sem saída */ }
  const dentroDoElectron = process.env.ELECTRON_MODE === 'true';
  for (let vez = 1; vez <= 2; vez++) {
    // Instalação quebrada: refaz do zero (o "npm install" por cima não repõe os arquivos que faltam)
    const eletronBom = fs.existsSync(path.join(pasta, 'electron', 'package.json')) && falta !== 'o Electron não está completo';
    limpar(dentroDoElectron || (eletronBom && vez === 1));
    npm(['install', '--no-audit', '--no-fund']);
    falta = problema({ electron });
    if (!falta) return true;
    console.error(`Ainda falta: ${falta}`);
  }
  return false;
}

/** Instalador e atualizações: põe as bibliotecas nas versões do package.json e depois confere */
function instalarTudo() {
  if (fs.existsSync(pasta)) {
    if (process.platform === 'win32') spawnSync('attrib', ['-R', pasta, '/S', '/D'], { stdio: 'ignore' });
    npm(['install', '--no-audit', '--no-fund']);
  }
  return garantir({ electron: true });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!instalarTudo()) {
    console.error('Não foi possível instalar as bibliotecas. Confira a internet, feche o app e outros programas que usem esta pasta e tente de novo.');
    process.exit(1);
  }
  console.log('Bibliotecas prontas.');
}

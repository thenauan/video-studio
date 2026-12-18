// ===== VideoStudio: rodar o trabalho de cada card =====
// Cada card vira um trabalho no servidor (videostudio.interface trabalho). O progresso volta para o card; ao
// terminar, o resultado entra na Biblioteca e o card sai do Estúdio.
import { criarProgresso } from './progresso';
import type { AppFile, HistoryItem, MediaItem } from '../app/types';
import { diskPathFor } from './studio';
import { engine, followJob, msg, startJob, stopJob, thumbUrl } from './vengine';
import { pedidoDe, tipoDoResultado } from './vstudio';

export interface RunnerDeps {
  update: (id: string, patch: Partial<AppFile>) => void;
  getFile: (id: string) => AppFile | undefined;
  outputFolder: () => Promise<string>;
  addToLibrary: (item: HistoryItem) => void;
  removeFile: (id: string) => void;
  showToast: (msg: string) => void;
  /** O item pronto "voa" para a Biblioteca no menu lateral (a capa aparece ao lado dela), como no BookStudio */
  onFinished?: (cover: string | undefined, title: string) => void;
  translation?: () => unknown;
  syncDefaults?: () => unknown;
  interfaceLang: string;
  simultaneous?: number;
  cookies?: string;
}

const running = new Map<string, { jobId?: string; signal: { stopped: boolean } }>();
export const isStudioRunning = (fileId: string) => running.has(fileId);

/** Pausa o trabalho do card: o processo para; "Baixar" de novo continua de onde parou (os pedaços ficam) */
export async function pauseStudioFile(fileId: string, deps: Pick<RunnerDeps, 'update'>) {
  const r = running.get(fileId);
  if (!r) return;
  r.signal.stopped = true;
  if (r.jobId) await stopJob(r.jobId);
  running.delete(fileId);
  deps.update(fileId, { status: 'idle', paused: true, progress: 0, stageMessage: undefined });
}

const KIND: Record<string, HistoryItem['kind']> = { video: 'video', audio: 'audio', imagem: 'image', texto: 'text' };

export async function runStudioFile(f: AppFile, deps: RunnerDeps): Promise<void> {
  const m = f.media;
  if (!m || running.has(f.id)) return;
  const signal = { stopped: false };
  running.set(f.id, { signal });
  deps.update(f.id, { status: 'processing', progress: 0, paused: false, stageMessage: 'Preparando', errorMessage: undefined, errorDetails: undefined });
  try {
    const pasta = await deps.outputFolder();
    const item: MediaItem = { ...m, nome: f.title };
    const jobId = await startJob(pedidoDe(item, pasta, deps.interfaceLang.split('-')[0], { simultaneos: deps.simultaneous, cookies: deps.cookies || null }));
    running.set(f.id, { jobId, signal });
    let fim: any = null;
    const progresso = criarProgresso(m);
    const estado = await followJob(jobId, 0, (ev) => {
      if (ev.type === 'stage') {
        const geral = progresso.evento(ev);
        deps.update(f.id, { stageMessage: msg(ev.code) || 'Trabalhando', ...(geral != null ? { progress: geral } : {}) });
      } else if (ev.type === 'progress') {
        const geral = progresso.evento(ev);
        const patch: Partial<AppFile> = { stageMessage: msg(ev.code) || undefined, ...(geral != null ? { progress: geral } : {}) };
        if (ev.speed) patch.speedBps = ev.speed;
        deps.update(f.id, patch);
      } else if (ev.type === 'done' || ev.type === 'error') fim = ev;
    }, signal);
    if (signal.stopped || estado === 'stopped') return;
    if (!fim || fim.type === 'error') {
      deps.update(f.id, { status: 'error', errorMessage: msg(fim?.code, fim?.args) || fim?.error || 'Não deu certo.', errorDetails: fim?.details });
      return;
    }
    const paths: string[] = fim.paths || [];
    const principal: string = fim.principal || paths[0] || '';
    if (principal) {
      deps.addToLibrary({
        id: `media-${f.id}`, title: f.title, author: f.author, date: new Date().toLocaleString(deps.interfaceLang), createdAt: Date.now(),
        status: 'success', cover: m.miniatura ? thumbUrl(m.miniatura) : undefined, coverColor: f.coverColor, path: principal, files: paths,
        kind: KIND[tipoDoResultado(principal)], ebookFormat: principal.split('.').pop()?.toLowerCase(),
        duration: m.duracao ? String(m.duracao) : undefined, sizeStr: fim.tamanhos?.[principal] ? `${(fim.tamanhos[principal] / 1048576).toFixed(1)} MB` : undefined,
        description: m.descricao, fromTranscription: ['transcrever', 'gerar_legendas'].includes(m.acao) || undefined,
      });
    }
    deps.update(f.id, { status: 'success', progress: 100, generatedPaths: paths, stageMessage: undefined });
    if (principal && !fim.pulado) deps.onFinished?.(f.customCover || f.cover || (m.miniatura ? thumbUrl(m.miniatura) : undefined), f.title);
    deps.showToast(fim.pulado ? `"${f.title}" já estava pronto.` : `"${f.title}" pronto e adicionado à Biblioteca.`);
    setTimeout(() => deps.removeFile(f.id), 1000);
  } catch (e) {
    if (!signal.stopped) deps.update(f.id, { status: 'error', errorMessage: e instanceof Error ? e.message : String(e) });
  } finally {
    running.delete(f.id);
  }
}

/** Dados de um arquivo do computador (título, artista, duração, miniatura) lidos pelo motor */
export async function loadStudioInfo(f: AppFile, file: File, update: RunnerDeps['update'], prepare?: (m: Partial<MediaItem>) => MediaItem): Promise<void> {
  try {
    const diskPath = await diskPathFor(file);
    update(f.id, { diskPath });
    const r: any = await engine('arquivo', { caminho: diskPath });
    if (!r.ok) throw new Error(msg(r.code, r.args) || 'Não foi possível ler esse arquivo.');
    const d = r.item;
    const media = prepare?.({ origem: 'arquivo', caminho: d.caminho, titulo: d.titulo, canal: d.canal, duracao: d.duracao, data: d.data, miniatura: d.miniatura,
      tipo: d.tipo === 'outro' ? 'video' : d.tipo, tamanho: d.tamanho, extensao: d.extensao, vcodec: d.vcodec, altura: d.altura,
      capitulos: d.capitulos, descricao: d.descricao, album: d.album, genero: d.genero, idioma: d.idioma || undefined, status: 'ready' });
    update(f.id, { title: d.titulo || f.title, author: d.canal || '', description: d.descricao || undefined, year: d.data || undefined, cover: d.miniatura ? thumbUrl(d.miniatura) : undefined, metadataStatus: 'loaded', metadataPartial: true,
      ...(media ? { media, action: media.acao as any } : {}) });
  } catch (e) {
    update(f.id, { metadataStatus: 'error', errorMessage: e instanceof Error ? e.message : String(e) });
  }
}

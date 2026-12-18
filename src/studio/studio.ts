// ===== VideoStudio: o que dá para fazer com cada link ou arquivo =====
// Um link colado ou um arquivo solto no Estúdio vira um card. A primeira tag do card é a ação, e as outras tags
// mudam conforme a ação (catálogo em vcatalog.ts). Os trabalhos rodam no motor videostudio/ pelo servidor.
import type { AppFile, MediaItem } from '../app/types';
import { ACOES, EXT_VIDEO, EXT_AUDIO, EXT_LEGENDA, type Acao } from './vcatalog';
import { engine, fmtDuracao, fmtTamanho, fmtTempo } from './vengine';
import { acoesPara } from './vstudio';

export type StudioKind = 'ebook' | 'audio';
/** Acao do VideoStudio; os nomes antigos ficam só para os ramos herdados do BookStudio, que nunca recebem esses valores */
export type StudioAction = Acao | 'audiobook' | 'translate' | 'sync' | 'ebook-from-audio' | 'metadata' | 'convert-ebook' | 'convert-audio';

const re = (exts: string[]) => new RegExp(`\\.(${exts.join('|')})$`, 'i');
export const AUDIO_EXT = re([...EXT_VIDEO, ...EXT_AUDIO]);
export const NARRATABLE_EXT = /$^/; // nada é narrado no VideoStudio
export const ACCEPTED_EXT = re([...EXT_VIDEO, ...EXT_AUDIO, ...EXT_LEGENDA]);
export const ACCEPT_ATTR = [...EXT_VIDEO, ...EXT_AUDIO, ...EXT_LEGENDA].map(e => `.${e}`).join(',');

export const kindOf = (name: string): StudioKind | null => ACCEPTED_EXT.test(name) ? 'audio' : null;

export interface ActionInfo { label: string; description: string; kind: StudioKind }
export const ACTIONS = Object.fromEntries(Object.entries(ACOES).map(([k, a]) => [k, { label: a.rotulo, description: a.descricao, kind: 'audio' as StudioKind }])) as Record<StudioAction, ActionInfo>;
export const actionsFor = (f: AppFile): StudioAction[] => f.media ? acoesPara(f.media) : [];
export const defaultAction = (): StudioAction => 'converter';
export const actionOf = (f: AppFile): StudioAction => (f.media?.acao || f.action || 'converter') as StudioAction;

export const TRANSCRIPTION_WARNING = 'A transcrição pela IA pode errar nomes, palavras parecidas e pontuação. Revise o resultado.';

/** Caminho do arquivo no disco: no app de computador vem direto do arquivo (sem copiar); no navegador, o arquivo é enviado */
export async function diskPathFor(file: File): Promise<string> {
  const direto = (window as any).electron?.pathForFile?.(file);
  if (direto) return direto;
  const form = new FormData();
  form.append('filename', file.name);
  form.append('file', file);
  const res = await fetch('/api/upload', { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.path) throw new Error(data.error || 'não foi possível enviar o arquivo');
  return data.path;
}

/** Pedidos rápidos ao motor (componentes instalados, por exemplo) */
export const studioTool = <T = any>(acao: string, dados?: unknown) => engine<T>(acao, dados || {}) as Promise<T & { ok: boolean; error?: string }>;
export async function ensureComponent(componente: string, onStage: (msg: string) => void): Promise<boolean> {
  const st: any = await engine('componentes');
  if (st?.[componente]?.installed) return true;
  onStage('Instalando o componente (só na primeira vez)…');
  const r: any = await engine('instalar_componente', { nome: componente });
  return Boolean(r.ok);
}
export { startJob, followJob } from './vengine';

/** Linhas do pop-up "Informações de conversão" ([rótulo, valor]) a partir da previsão do motor */
export function studioEstimateRows(f: AppFile, _engine?: unknown): [string, string][] {
  const m = f.media;
  if (!m) return [];
  const p = m.previsao?.previsao;
  const linhas: [string, string][] = [['O que será feito', ACOES[m.acao].rotulo]];
  if (m.duracao) linhas.push(['Duração', fmtDuracao(m.duracao)]);
  linhas.push(['Tempo estimado', p ? (p.tempo ? `~${fmtTempo(p.tempo)}` : 'Alguns segundos') : 'Calculando…']);
  linhas.push(['Tamanho do arquivo', p?.tamanho ? `~${fmtTamanho(p.tamanho)}` : '—']);
  if (p?.formato?.length) linhas.push(['Formato', p.formato.join(' · ')]);
  if (m.previsao?.nome) linhas.push(['Arquivo', m.previsao.nome]);
  return linhas;
}
export async function estimateTranslation(_f: AppFile, _e: unknown, _t: string) { return null; }

export const mediaOf = (f: AppFile): MediaItem | undefined => f.media;

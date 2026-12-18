// ===== Conversa com o motor (servidor -> videostudio.interface) =====
// Pedidos rápidos vão ao serviço Python que fica aberto (/api/engine/<comando>); downloads e conversões são
// trabalhos com id (/api/jobs), acompanhados por eventos. As mensagens do motor (etapas e erros) vêm em códigos,
// e o texto de cada um sai dos mesmos dicionários da versão de terminal, no idioma da interface.

export async function engine<T = any>(comando: string, dados: any = {}): Promise<T & { ok?: boolean; code?: string; error?: string; details?: string }> {
  try {
    const r = await fetch(`/api/engine/${comando}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) });
    return await r.json();
  } catch (e: any) {
    return { ok: false, code: 'err_service', error: String(e?.message || e) } as any;
  }
}

export async function startJob(pedido: any): Promise<string> {
  const r = await fetch('/api/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pedido }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.id) throw new Error(d.error || 'Não foi possível começar.');
  return d.id;
}

export async function stopJob(id: string) {
  await fetch(`/api/jobs/${id}/stop`, { method: 'POST' }).catch(() => undefined);
}

/** Acompanha um trabalho até o fim. onEvent recebe cada evento; devolve o estado final. */
export async function followJob(id: string, from: number, onEvent: (ev: any, next: number) => void, signal?: { stopped: boolean }): Promise<'done' | 'error' | 'stopped' | 'lost'> {
  let next = from;
  let falhas = 0;
  for (;;) {
    if (signal?.stopped) return 'stopped';
    try {
      const r = await fetch(`/api/jobs/${id}?from=${next}`);
      if (r.status === 404) return 'lost';
      const d = await r.json();
      falhas = 0;
      for (const ev of d.events || []) { next += 1; onEvent(ev, next); }
      next = d.next ?? next;
      if (d.status !== 'running') return d.status;
    } catch {
      if (++falhas > 40) return 'lost';
    }
    await new Promise(ok => setTimeout(ok, 450));
  }
}

// ----- Textos do motor -----
type Dic = Record<string, string>;
const CARREGAR: Record<string, () => Promise<{ default: Dic }>> = {
  pt: () => import('../../videostudio/dados/i18n/pt.json'),
  en: () => import('../../videostudio/dados/i18n/en.json'),
  es: () => import('../../videostudio/dados/i18n/es.json'),
  fr: () => import('../../videostudio/dados/i18n/fr.json'),
  it: () => import('../../videostudio/dados/i18n/it.json'),
  ru: () => import('../../videostudio/dados/i18n/ru.json'),
  ar: () => import('../../videostudio/dados/i18n/ar.json'),
  tr: () => import('../../videostudio/dados/i18n/tr.json'),
  hi: () => import('../../videostudio/dados/i18n/hi.json'),
  zh: () => import('../../videostudio/dados/i18n/zh.json'),
  ur: () => import('../../videostudio/dados/i18n/ur.json'),
};
let dic: Dic = {};
let reserva: Dic = {};
const ouvintes = new Set<() => void>();
export const motorLang = (interfaceLang: string) => {
  const c = (interfaceLang || 'pt').split('-')[0];
  return CARREGAR[c] ? c : 'en';
};
export async function setEngineLanguage(interfaceLang: string) {
  const c = motorLang(interfaceLang);
  try {
    const [a, b] = await Promise.all([CARREGAR[c](), CARREGAR.en()]);
    dic = a.default; reserva = b.default;
  } catch { /* fica o anterior */ }
  ouvintes.forEach(l => l());
}
export const onEngineLanguage = (l: () => void) => { ouvintes.add(l); return () => { ouvintes.delete(l); }; };

/** O texto de um código do motor (etapas, erros), com {nome} preenchidos */
export function msg(code?: string, args?: Record<string, any> | any[]): string {
  if (!code) return '';
  let t = dic[code] ?? reserva[code];
  if (!t) return code.startsWith('err_') ? (dic.err_unknown || 'Não deu certo.') : '';
  if (Array.isArray(args)) {
    let i = 0;
    t = t.replace(/\{(\w+)\}/g, () => String(args[i++] ?? ''));
  } else if (args) {
    t = t.replace(/\{(\w+)\}/g, (m, k) => (k in args ? String(args[k]) : m));
  }
  return t;
}

// ----- Formatação -----
export function fmtDuracao(s?: number | null): string {
  if (s == null || !isFinite(s)) return '';
  s = Math.round(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`;
}
export function fmtTamanho(b?: number | null): string {
  if (!b || !isFinite(b)) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return `${b >= 100 || i === 0 ? Math.round(b) : b.toFixed(1).replace('.', ',')} ${u[i]}`;
}
export function fmtTempo(s?: number | null): string {
  if (s == null || !isFinite(s)) return '';
  if (s < 60) return `${Math.max(1, Math.round(s))} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}
/** "1:20" ou "80" -> segundos */
export function lerTempo(t: string): number | null {
  const p = t.trim().split(':').map(x => x.trim());
  if (!p.length || p.some(x => !/^\d+([.,]\d+)?$/.test(x))) return null;
  return p.reduce((acc, x) => acc * 60 + parseFloat(x.replace(',', '.')), 0);
}

export const thumbUrl = (u?: string | null) => !u ? '' : u.startsWith('data:') || u.startsWith('/') ? u : `/api/thumb?url=${encodeURIComponent(u)}`;
export const mediaUrl = (p: string) => `/api/media?path=${encodeURIComponent(p)}`;

export async function openFolder(p: string, isFile = false) {
  const r = await fetch('/api/open-folder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: p, isFile }) }).catch(() => null);
  return Boolean(r?.ok);
}
export async function openFile(p: string) {
  const r = await fetch('/api/open-file', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: p }) }).catch(() => null);
  return Boolean(r?.ok);
}

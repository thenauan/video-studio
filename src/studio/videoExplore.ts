// ===== Explorar (protótipo, sem tela) =====
// Para uma versão futura do VideoStudio, no lugar do Explorar de e-books e audiobooks do BookStudio:
//  - inscrições: canais do YouTube (ou de outros sites com login, pelos cookies dos Ajustes) cujos vídeos novos
//    aparecem como sugestão ou são baixados sozinhos para o Estúdio;
//  - semelhantes: vídeos parecidos com os da Biblioteca (mesmo canal, mesmo tema).
// Nada aqui está ligado ao menu ainda.
import { engine } from './vengine';

export interface Subscription {
  id: string;
  /** Link do canal ou da playlist */
  url: string;
  title: string;
  /** Baixar sozinho os vídeos novos, com a ação padrão dos Ajustes */
  autoDownload: boolean;
  lastChecked?: number;
  /** Links já vistos, para só sugerir os novos */
  seen: string[];
}

export interface Suggestion {
  url: string;
  title: string;
  channel?: string;
  thumbnail?: string | null;
  reason: 'subscription' | 'similar';
}

const KEY = 'video_explore_subscriptions';

export const loadSubscriptions = (): Subscription[] => {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
};
export const saveSubscriptions = (subs: Subscription[]) => {
  try { localStorage.setItem(KEY, JSON.stringify(subs)); } catch { /* armazenamento cheio */ }
};

/** Vídeos novos de uma inscrição (o motor lista o canal ou a playlist pelo mesmo "analisar" do Estúdio) */
export async function checkSubscription(sub: Subscription, cookies?: string): Promise<Suggestion[]> {
  const r: any = await engine('analisar', { url: sub.url, cookies: cookies || null });
  if (!r.ok) return [];
  return (r.itens || [])
    .filter((d: any) => d.url && !sub.seen.includes(d.url))
    .map((d: any) => ({ url: d.url, title: d.titulo || d.url, channel: d.canal, thumbnail: d.miniatura, reason: 'subscription' as const }));
}

/** Semelhantes: por enquanto, buscas pelo canal dos itens da Biblioteca (a definir) */
export async function similarTo(_titles: string[]): Promise<Suggestion[]> {
  return [];
}

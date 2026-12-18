// ===== Sinopse (como na página do livro no Audiobook Player) =====
// Título "Sinopse" e o texto na largura toda, em até 6 linhas. Quando não cabe, "Ler sinopse completa" abre a tela da
// sinopse (com o fundo na cor da capa, como a página de onde veio).
import React, { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import { useApp } from '../app/AppContext';

// O que a tela da sinopse mostra
export interface OpenSynopsis { title: string; text: string; color?: string }
let aberta: OpenSynopsis | null = null;
const ouvintes = new Set<() => void>();
export const synopsisStore = {
  get: () => aberta,
  set(s: OpenSynopsis) { aberta = s; ouvintes.forEach(l => l()); },
  subscribe(l: () => void) { ouvintes.add(l); return () => { ouvintes.delete(l); }; },
};
export const useOpenSynopsis = () => useSyncExternalStore(synopsisStore.subscribe, synopsisStore.get, synopsisStore.get);

export function SynopsisSection({ text, title, color, loading }: { text?: string; title: string; color?: string; loading?: boolean }) {
  const { navigateTo } = useApp();
  const ref = useRef<HTMLParagraphElement>(null);
  const [cortada, setCortada] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const medir = () => setCortada(el.scrollHeight > el.clientHeight + 2);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text]);
  if (!loading && (!text || !text.trim())) return null;
  return (
    <div className="w-full mt-12 max-md:mt-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-bold text-[var(--text-main)]">Descrição</h2>
        {cortada && text && (
          <motion.button data-hover-grow onClick={() => { synopsisStore.set({ title, text, color }); navigateTo('synopsis'); }}
            className="h-8 pl-3.5 pr-2.5 rounded-full bg-card/75 backdrop-blur-3xl shadow-sm text-[var(--text-main)] hover:bg-[var(--hover-fill)] flex items-center gap-1 text-xs font-semibold transition-all cursor-pointer shrink-0 ml-3 [&_svg]:text-inherit">
            <span>Ler descrição completa</span>
            <ChevronRight size={15} className="-mr-0.5 rtl:rotate-180" />
          </motion.button>
        )}
      </div>
      {loading && !text ? (
        <div className="space-y-2" aria-busy="true">
          {[92, 100, 84, 60].map((w, i) => <div key={i} className="h-3.5 rounded-full bg-[var(--ios-fill)] animate-pulse" style={{ width: `${w}%` }} />)}
        </div>
      ) : (
        <p ref={ref} className="w-full text-[var(--text-main)]/90 text-sm leading-relaxed whitespace-pre-line line-clamp-6 select-text">{text}</p>
      )}
    </div>
  );
}

// ===== Barra de filtros da Biblioteca (no cabeçalho, à esquerda de "Ordenar por") =====
// Como a barra de abas do Audiobook Player: ícone e texto; a escolhida tem o destaque na cor de destaque, que cresce,
// desliza até a nova opção e encolhe para se encaixar. Só aparecem as abas com ao menos um item.
import React from 'react';
import { motion } from 'motion/react';
import { BookOpen, Headphones, Captions, Layers, Film, Image as ImageIcon } from 'lucide-react';
import { useApp } from '../app/AppContext';

export type LibraryFilter = 'works' | 'videos' | 'audiobooks' | 'images' | 'ebooks' | 'texts';

export function useLibraryTabs() {
  const { history, generatedTexts } = useApp();
  const conta = {
    works: history.length,
    videos: history.filter(h => h.kind === 'video').length,
    audiobooks: history.filter(h => !h.kind || h.kind === 'audiobook' || h.kind === 'audio').length,
    images: history.filter(h => h.kind === 'image').length,
    ebooks: history.filter(h => h.kind === 'ebook').length,
    texts: history.filter(h => h.kind === 'sync' || h.kind === 'text').length + generatedTexts.length,
  };
  const todas: [LibraryFilter, string, React.ReactNode][] = [
    ['works', 'Tudo', <Layers size={14} key="w" />], ['videos', 'Vídeos', <Film size={14} key="v" />], ['audiobooks', 'Áudios', <Headphones size={14} key="a" />],
    ['images', 'Imagens', <ImageIcon size={14} key="i" />], ['ebooks', 'E-books', <BookOpen size={14} key="e" />], ['texts', 'Textos', <Captions size={14} key="t" />],
  ];
  return todas.filter(([id]) => conta[id] > 0);
}

export function LibraryFilterBar() {
  const { libraryFilter, setLibraryFilter, isTitleScrolledPast } = useApp();
  const abas = useLibraryTabs();
  if (abas.length < 2) return null;
  const atual = abas.some(a => a[0] === libraryFilter) ? libraryFilter : abas[0][0];
  return (
    <div data-header-like data-library-filter className="h-9 inline-flex items-stretch gap-0.5 p-[3px] rounded-full bg-card/75 backdrop-blur-3xl shadow-xl pointer-events-auto box-border">
      {abas.map(([id, rotulo, icone]) => {
        const ativo = atual === id;
        return (
          <button
            key={id}
            type="button"
            data-no-press
            title={rotulo}
            aria-label={rotulo}
            onClick={() => setLibraryFilter(id)}
            aria-pressed={ativo}
            className={`relative h-full px-3 rounded-full text-xs font-semibold flex items-center cursor-pointer transition-colors duration-200 [&_svg]:text-inherit ${ativo ? 'text-winblue' : 'text-[var(--text-main)] hover:bg-[var(--hover-fill)]'}`}
          >
            {ativo && (
              <motion.span
                layoutId="library-filter-highlight"
                className="absolute inset-0 rounded-full bg-winblue/20"
                initial={false}
                animate={{ scale: [1, 1.16, 1] }}
                transition={{ layout: { type: 'spring', stiffness: 420, damping: 28 }, scale: { duration: 0.42, times: [0, 0.4, 1], ease: [0.2, 0, 0, 1] } }}
              />
            )}
            <span className="relative z-10 flex items-center">
              {icone}
              {/* Com o título no centro do cabeçalho, a barra encolhe (só ícones) para não encostar nele */}
              <span className={`overflow-hidden whitespace-nowrap transition-all duration-200 ms-1.5 max-w-32 ${!isTitleScrolledPast ? '' : ativo ? 'max-[1120px]:max-w-0 max-[1120px]:ms-0 max-[1120px]:opacity-0' : 'max-[1380px]:max-w-0 max-[1380px]:ms-0 max-[1380px]:opacity-0'}`}>{rotulo}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

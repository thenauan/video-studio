// ===== Tela: all-audiobooks =====
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2, Headphones, Play, Pause, Film } from 'lucide-react';
import { transicaoConteudo } from '../navigation/transitions';
import { UniversalCard } from '../components/cards/UniversalCard';
import { useApp } from '../app/AppContext';
import { AiStarsIcon } from '../components/AppGlyph';
import React from 'react';
import type { HistoryItem } from '../app/types';
import { HEADER_SWAP } from '../lib/motion';
import { createPortal } from 'react-dom';

/** Lista agrupada pelo "Ordenar por", com a barra lateral de letras, anos... `embedded`: dentro da Biblioteca (sem
 *  o título e o vazio desta tela); `renderItem`: como desenhar cada item (obras, e-books e textos têm cards próprios) */
export function AllAudiobooksScreen({ embedded = false, renderItem }: { embedded?: boolean; renderItem?: (item: HistoryItem) => React.ReactNode } = {}) {
  const { navigateTo, t, playingSnippet, toggleSnippet, activeNavGroupId, sortBy, audiobooksNavGroups, handleScrollToGroup, activeBookMenu, setActiveBookMenu , selectingConverted, selectedConverted, toggleConvertedSelection } = useApp();
  return (
    <motion.div
      key="screen-all-audiobooks"
      variants={transicaoConteudo}
      initial="escondido"
      animate="visivel"
      exit="saindo"
      className={`w-full flex flex-col relative ${audiobooksNavGroups.length > 0 ? (sortBy === 'name-asc' || sortBy === 'name-desc' ? 'pr-[60px]' : 'pr-[74px]') : ''}`}
    >
      {!embedded && (
      <div className="mb-12 max-md:mb-6">
        <h1 className="text-4xl md:text-5xl font-semibold tracking-tight text-[var(--text-main)]">
          {t.myAudiobooks}
        </h1>
      </div>
      )}

      {audiobooksNavGroups.length === 0 ? (
        <div className="flex flex-col items-center justify-center min-h-[45vh] text-center px-4">
          <div className="w-20 h-20 rounded-full bg-card/75 flex items-center justify-center text-winblue shadow-xl backdrop-blur-3xl mb-5">
            <Film size={36} />
          </div>
          <h2 className="text-2xl sm:text-3xl font-semibold text-[var(--text-main)] tracking-tight mb-2.5">
            Nada por aqui ainda
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-md mb-7">
            Os vídeos, áudios e legendas que você criar aparecerão aqui.
          </p>
          <motion.button
            onClick={() => navigateTo('converter')}
            className="h-11 px-6 rounded-full bg-winblue/20 hover:bg-winblue/30 text-winblue shadow-xl backdrop-blur-3xl font-semibold text-sm transition-all flex items-center gap-2.5 cursor-pointer [&_svg]:text-inherit"
          >
            <AiStarsIcon size={18} />
            <span>Ir para o Estúdio</span>
          </motion.button>
        </div>
      ) : (
        <div className="space-y-12">
          <AnimatePresence>
            {audiobooksNavGroups.map(group => (
              <motion.section
                key={group.id}
                layout="position"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25, ease: "easeOut" }}
                id={`group-section-${group.id}`}
                className="space-y-4 scroll-mt-24"
              >
                <h2 className="text-xl font-bold text-[var(--text-main)]">
                  {group.title}
                </h2>
                <div className="grid grid-cols-4 max-lg:grid-cols-3 max-md:grid-cols-2 gap-5">
                  {group.items.map((item) => renderItem ? <React.Fragment key={item.id}>{renderItem(item)}</React.Fragment> : (
                    <UniversalCard
                      key={item.id}
                      id={item.id}
                      title={item.title}
                      subtitle={item.author}
                      image={item.cover}
                      onAction={item.path ? () => toggleSnippet(item.path!) : undefined}
                      actionIcon={playingSnippet?.path === item.path ? <Pause size={22} /> : <Play size={22} className="translate-x-[1px]" />}
                      actionTooltip={t.playSnippet}
                      isMenuOpen={activeBookMenu?.item.id === item.id}
                      onOptions={(anchorEl) => setActiveBookMenu({ item, anchorEl })}
                      selectMode={selectingConverted}
                      selected={selectedConverted.includes(`book:${item.id}`)}
                      onToggleSelect={() => toggleConvertedSelection(`book:${item.id}`)}
                    />
                  ))}
                </div>
              </motion.section>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Pop up / Barra de Navegação e Filtro Vertical Fixa na Margem Direita */}
      {typeof document !== 'undefined' && createPortal(
      <AnimatePresence propagate mode="wait">
      {audiobooksNavGroups.length > 0 && (() => {
        const isAlphabetMode = sortBy === 'name-asc' || sortBy === 'name-desc';
        const hasMoreThan12 = audiobooksNavGroups.length > 12;
        const navMaxHeight = hasMoreThan12 
          ? (isAlphabetMode ? '458px' : '432px') 
          : undefined;

        return (
          <motion.aside key={`nav-${isAlphabetMode ? 'letras' : 'grupos'}`}
            variants={HEADER_SWAP as any} initial="initial" animate="animate" exit="exit"
            className={`fixed z-30 pointer-events-auto flex items-center justify-center transition-[width] duration-300 right-6 top-1/2 -translate-y-1/2 select-none ${
                      isAlphabetMode ? 'w-11' : 'w-[58px]'
                    }`}
            style={{
              maxHeight: 'calc(100vh - 120px)',
            }}
            aria-label="Filtro da Biblioteca"
          >
            <nav 
              className={`w-full p-1.5 bg-card/85 backdrop-blur-3xl shadow-2xl flex flex-col items-center overflow-y-auto no-scrollbar select-none transition-all duration-300 ${
                        isAlphabetMode
                          ? 'rounded-full gap-1'
                          : 'rounded-[18px] gap-1.5'
                      }`}
              style={{
                maxHeight: navMaxHeight || '100%',
              }}
            >
              {audiobooksNavGroups.map(group => {
                const isSelected = (activeNavGroupId || audiobooksNavGroups[0]?.id) === group.id;
                return (
                  <button
                    key={group.id}
                    id={`nav-item-${group.id}`}
                    onClick={() => handleScrollToGroup(group.id)}
                    className={`relative flex items-center justify-center font-bold transition-all duration-200 cursor-pointer shrink-0 ${
                              isAlphabetMode
                                ? 'aspect-square w-8 h-8 rounded-full text-xs'
                                : 'w-full h-7 px-1 rounded-[12px] text-[10px] tracking-tight'
                            } ${
                              isSelected
                                ? 'bg-winblue/20 text-winblue hover:bg-winblue/25'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--hover-fill)]'
                            }`}
                    title={group.title}
                  >
                    <span className="relative z-10 whitespace-nowrap select-none">
                      {group.navLabel}
                    </span>
                  </button>
                );
              })}
            </nav>
          </motion.aside>
        );
      })()}
      </AnimatePresence>,
      (document.querySelector('.app-shell') as HTMLElement | null) || document.body)}
    </motion.div>
  );
}

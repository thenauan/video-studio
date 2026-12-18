// ===== Tela: history (Biblioteca) =====
// A aba escolhida no cabeçalho (Obras, Audiobooks, E-books, Textos) abre direto a lista completa, organizada pelo
// "Ordenar por" e com a barra lateral de letras, anos... Em Obras, cada livro aparece uma vez, com os tipos dele na
// capa; uma obra com mais de um tipo abre a página dela, com um card por arquivo.
import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, Pause, BookOpen, Headphones, Captions, BookOpenText, Trash2, Film, Image as ImageIcon, FileText } from 'lucide-react';
import { RiBookOpenLine } from 'react-icons/ri';
import { AnchoredPopup } from '../components/AnchoredPopup';
import { MenuOptionItem } from '../components/Popovers';
import { ConfirmPanel } from '../components/ConfirmPanel';
import type { HistoryItem } from '../app/types';
import { openFile } from '../studio/vengine';

// Vídeo abre inteiro no reprodutor do computador; áudio toca a prévia aqui mesmo
const ehVideo = (h?: HistoryItem) => h?.kind === 'video';
import { transicaoConteudo } from '../navigation/transitions';
import { getGenericBookCover } from '../lib/covers';
import { UniversalCard } from '../components/cards/UniversalCard';
import { useApp } from '../app/AppContext';
import { AiStarsIcon } from '../components/AppGlyph';
import { AllAudiobooksScreen } from './AllAudiobooksScreen';
import { useLibraryTabs } from '../components/LibraryFilterBar';

const kindIcon = (h: HistoryItem, size = 11) => h.kind === 'video' ? <Film size={size} /> : h.kind === 'audio' ? <Headphones size={size} /> : h.kind === 'image' ? <ImageIcon size={size} /> : h.kind === 'text' ? <FileText size={size} /> : h.kind === 'ebook' ? <BookOpen size={size} /> : h.kind === 'sync' ? <Captions size={size} /> : <Headphones size={size} />;
const kindLabel = (h: HistoryItem) => h.kind === 'video' ? 'Vídeo' : h.kind === 'audio' ? 'Áudio' : h.kind === 'image' ? 'Imagem' : h.kind === 'text' ? 'Texto' : h.kind === 'ebook' ? `E-book ${(h.ebookFormat || '').toUpperCase()}`.trim() : h.kind === 'sync' ? 'Texto' : 'Audiobook';
const norm = (s?: string) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function HistoryHubScreen() {
  const { navigateTo, t, playingSnippet, toggleSnippet, history, generatedTexts, setViewingTextModal, setViewingTextAnchor, activeBookMenu, setActiveBookMenu,
    activeTextMenu, setActiveTextMenu, selectingConverted, selectedConverted, toggleConvertedSelection, libraryFilter, setLibraryFilter, libraryWorks, setOpenWorkKey, handleDeleteHistoryItems } = useApp();
  const abas = useLibraryTabs();
  const filtro = abas.some(a => a[0] === libraryFilter) ? libraryFilter : (abas[0]?.[0] ?? libraryFilter);
  // A aba guardada pode não existir mais (sem itens desse tipo): a lista segue a aba que aparece
  useEffect(() => { if (filtro !== libraryFilter) setLibraryFilter(filtro as any); }, [filtro, libraryFilter]);
  const [obraMenu, setObraMenu] = useState<{ key: string; anchor: HTMLElement; confirmar?: boolean } | null>(null);
  const obra = obraMenu ? libraryWorks.find(w => w.key === obraMenu.key) : undefined;

  // Capa dos textos: a do audiobook ou e-book da mesma obra; genérica só se não houver
  const capaDaObra = (title: string, author?: string) =>
    history.find(h => norm(h.title) === norm(title) && (h.customCover || h.cover))?.customCover
    || history.find(h => norm(h.title) === norm(title) && h.cover)?.cover
    || getGenericBookCover(title, author || '', undefined);

  const abrirObra = (key: string) => { setOpenWorkKey(key); navigateTo('work'); };

  const renderItem = (item: HistoryItem) => {
    // Obras: um card por livro, com os tipos na capa (um tipo: nome e ícone; vários: só os ícones, lado a lado)
    if (filtro === 'works' && item.workKey) {
      const w = libraryWorks.find(x => x.key === item.workKey);
      if (!w) return null;
      const tipos = [...new Set(w.items.map(i => i.kind || 'audiobook'))];
      const varios = tipos.length > 1;
      const chaves = w.items.map(i => `book:${i.id}`);
      const unico = w.items.length === 1 ? w.items[0] : undefined;
      return (
        <UniversalCard
          id={item.id}
          title={item.title}
          subtitle={item.author}
          image={item.cover || capaDaObra(item.title, item.author)}
          badgeText={varios ? ' ' : kindLabel(w.items[0])}
          badgeIcon={varios ? <span className="flex items-center gap-1.5">{tipos.map(k => <span key={k}>{kindIcon({ kind: k } as HistoryItem)}</span>)}</span> : kindIcon(w.items[0])}
          onClick={() => abrirObra(w.key)}
          onAction={unico && (!unico.kind || unico.kind === 'audiobook' || unico.kind === 'audio' || unico.kind === 'video') && unico.path ? () => (ehVideo(unico) ? openFile(unico.path!) : toggleSnippet(unico.path!)) : undefined}
          actionIcon={unico && playingSnippet?.path === unico.path ? <Pause size={22} /> : <Play size={22} className="translate-x-[1px]" />}
          actionTooltip={ehVideo(unico) ? 'Reproduzir' : t.playSnippet}
          isMenuOpen={unico ? activeBookMenu?.item.id === unico.id : obraMenu?.key === w.key}
          onOptions={(anchorEl) => unico ? setActiveBookMenu({ item: unico, anchorEl }) : setObraMenu({ key: w.key, anchor: anchorEl })}
          selectMode={selectingConverted}
          selected={chaves.every(k => selectedConverted.includes(k))}
          onToggleSelect={() => {
            const todos = chaves.every(k => selectedConverted.includes(k));
            chaves.forEach(k => { if (todos === selectedConverted.includes(k)) toggleConvertedSelection(k); });
          }}
        />
      );
    }
    // Textos gerados no app: card de livro, com a capa da obra
    if (item.id.startsWith('text:')) {
      const tx = generatedTexts.find(g => g.id === item.id.slice(5));
      if (!tx) return null;
      return (
        <UniversalCard
          id={item.id}
          title={tx.title}
          subtitle={tx.author || tx.genre}
          image={capaDaObra(tx.title, tx.author)}
          badgeText="Texto"
          badgeIcon={<BookOpenText size={11} />}
          onClick={(e?: any) => { setViewingTextAnchor((e?.currentTarget as HTMLElement) || null); setViewingTextModal(tx); }}
          isMenuOpen={activeTextMenu?.item.id === tx.id}
          onOptions={(anchorEl) => setActiveTextMenu({ item: tx, anchorEl })}
          selectMode={selectingConverted}
          selected={selectedConverted.includes(`text:${tx.id}`)}
          onToggleSelect={() => toggleConvertedSelection(`text:${tx.id}`)}
        />
      );
    }
    const audio = (!item.kind || item.kind === 'audiobook' || item.kind === 'audio' || item.kind === 'video') && item.path;
    const obraDoItem = libraryWorks.find(w => w.items.some(i => i.id === item.id));
    return (
      <UniversalCard
        onClick={obraDoItem ? () => abrirObra(obraDoItem.key) : undefined}
        id={item.id}
        title={item.title}
        subtitle={item.fromTranscription ? `${item.author} · pode conter erros` : item.author}
        image={item.customCover || item.cover || capaDaObra(item.title, item.author)}
        badgeText={kindLabel(item)}
        badgeIcon={kindIcon(item)}
        onAction={audio ? () => (ehVideo(item) ? openFile(item.path!) : toggleSnippet(item.path!)) : undefined}
        actionIcon={playingSnippet?.path === item.path ? <Pause size={22} /> : <Play size={22} className="translate-x-[1px]" />}
        actionTooltip={ehVideo(item) ? 'Reproduzir' : t.playSnippet}
        isMenuOpen={activeBookMenu?.item.id === item.id}
        onOptions={(anchorEl) => setActiveBookMenu({ item, anchorEl })}
        selectMode={selectingConverted}
        selected={selectedConverted.includes(`book:${item.id}`)}
        onToggleSelect={() => toggleConvertedSelection(`book:${item.id}`)}
      />
    );
  };

  return (
    <motion.div key="screen-history" variants={transicaoConteudo} initial="escondido" animate="visivel" exit="saindo" className="w-full flex flex-col">
      <h1 className="text-4xl md:text-5xl font-semibold tracking-tight text-[var(--text-main)] mb-12 max-md:mb-6">{t.history}</h1>

      {history.length === 0 && generatedTexts.length === 0 ? (
        <div className="flex flex-col items-center justify-center min-h-[48vh] text-center px-4">
          <div className="w-20 h-20 rounded-full bg-card/75 flex items-center justify-center text-winblue shadow-xl backdrop-blur-3xl mb-5">
            <RiBookOpenLine size={36} />
          </div>
          <h2 className="text-2xl sm:text-3xl font-semibold text-[var(--text-main)] tracking-tight mb-2.5">Nada na Biblioteca ainda</h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-md mb-7">Os vídeos, áudios, imagens e legendas que você criar no Estúdio aparecem aqui.</p>
          <motion.button onClick={() => navigateTo('converter')} data-hover-grow
            className="h-11 px-6 rounded-full bg-winblue/20 hover:bg-winblue/30 text-winblue shadow-xl backdrop-blur-3xl font-semibold text-sm transition-all flex items-center gap-2.5 cursor-pointer [&_svg]:text-inherit">
            <AiStarsIcon size={18} />
            <span>Ir para o Estúdio</span>
          </motion.button>
        </div>
      ) : (
        // Troca de aba: o conteúdo sai e entra num fade curto, sem travar
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={filtro} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}>
            <AllAudiobooksScreen embedded renderItem={renderItem} />
          </motion.div>
        </AnimatePresence>
      )}

      {/* Obra com várias versões: abrir a página dela ou excluir todos os arquivos */}
      <AnimatePresence>
        {obra && obraMenu && (
          <AnchoredPopup key="obra" anchor={obraMenu.anchor} width={obraMenu.confirmar ? 300 : 240} estimatedHeight={obraMenu.confirmar ? 170 : 110} onClose={() => setObraMenu(null)}>
            {obraMenu.confirmar ? (
              <ConfirmPanel
                title="Excluir todos os arquivos?"
                description={`As ${obra.items.length} versões de "${obra.items[0].title}" saem da Biblioteca e os arquivos vão para a Lixeira do computador.`}
                confirmLabel="Excluir todos"
                onConfirm={() => { handleDeleteHistoryItems(obra.items.map(i => i.id)); setObraMenu(null); }}
                onCancel={() => setObraMenu(null)}
              />
            ) : (
              <div className="p-2 flex flex-col space-y-0.5">
                <MenuOptionItem icon={<BookOpen size={14} />} onClick={() => { const k = obra.key; setObraMenu(null); abrirObra(k); }}>Abrir página</MenuOptionItem>
                <MenuOptionItem danger icon={<Trash2 size={14} />} onClick={() => setObraMenu({ ...obraMenu, confirmar: true })}>Excluir todos os arquivos</MenuOptionItem>
              </div>
            )}
          </AnchoredPopup>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

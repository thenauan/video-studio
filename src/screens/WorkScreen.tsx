// ===== Tela: work (página da obra) =====
// Como a página do livro no Audiobook Player: fundo na cor da capa, capa, título, autor e os dados da obra. No lugar
// dos capítulos, "Arquivos": um card por arquivo (audiobook, e-books, texto sincronizado) no desenho dos cards de
// coleção do Player, maiores e um por linha, num degradê da cor da capa com preto (tema escuro) ou branco (claro).
// O play do trecho e os três pontinhos aparecem ao passar o mouse.
import React from 'react';
import { motion } from 'motion/react';
import { BookOpen, Headphones, Captions, Edit3, MoreHorizontal, Play, Pause, Wand2, Film, Image as ImageIcon, FileText } from 'lucide-react';
import { fmtDuracao, openFile } from '../studio/vengine';
import { transicaoConteudo } from '../navigation/transitions';
import { useApp } from '../app/AppContext';
import type { HistoryItem } from '../app/types';
import { getGenericBookCover } from '../lib/covers';
import { CoverPageTint, coverTheme, useCoverColor } from '../components/CoverPageTint';
import { SynopsisSection } from '../components/SynopsisSection';
import { AUDIO_EXT, NARRATABLE_EXT } from '../studio/studio';

// Os mesmos botões da página do item de Explorar
const primaryBtn = 'h-10 px-5 rounded-full bg-winblue/20 shadow-xl backdrop-blur-3xl hover:bg-winblue/30 text-winblue text-xs font-bold transition-all flex items-center gap-2 cursor-pointer [&_svg]:text-inherit';
const secondaryBtn = 'h-10 px-4 rounded-full bg-card/75 backdrop-blur-3xl shadow-xl hover:bg-[var(--hover-fill)] text-xs font-semibold text-[var(--text-main)] transition-all flex items-center gap-2 cursor-pointer [&_svg]:text-inherit';

const tipo = (h: HistoryItem) => h.kind === 'video' ? 'Vídeo' : h.kind === 'audio' ? 'Áudio' : h.kind === 'image' ? 'Imagem' : h.kind === 'text' ? 'Texto' : h.kind === 'ebook' ? 'E-book' : h.kind === 'sync' ? 'Texto sincronizado' : 'Audiobook';
const icone = (h: HistoryItem, size = 22) => h.kind === 'video' ? <Film size={size} /> : h.kind === 'audio' ? <Headphones size={size} /> : h.kind === 'image' ? <ImageIcon size={size} /> : h.kind === 'text' ? <FileText size={size} /> : h.kind === 'ebook' ? <BookOpen size={size} /> : h.kind === 'sync' ? <Captions size={size} /> : <Headphones size={size} />;
const formato = (h: HistoryItem) => (h.kind === 'ebook' ? h.ebookFormat : h.format || (h.path || '').split('.').pop())?.toUpperCase() || '';

export function WorkScreen() {
  const { libraryWorks, openWorkKey, activeBookMenu, setActiveBookMenu, playingSnippet, toggleSnippet, t, resolvedTheme, addPathToStudio, handleStartEditWork } = useApp();
  const obra = libraryWorks.find(w => w.key === openWorkKey);
  const base = obra?.items[0];
  const capa = obra ? (obra.items.find(i => i.customCover || i.cover)?.customCover || obra.items.find(i => i.cover)?.cover || getGenericBookCover(base!.title, base!.author, base!.coverColor)) : undefined;
  const corCapa = useCoverColor(capa, base?.title, base?.author, obra?.items.find(i => i.coverColor)?.coverColor);
  if (!obra || !base) return <div className="text-sm text-[var(--text-muted)]">Este item não está mais na Biblioteca.</div>;
  const escuro = resolvedTheme === 'dark';
  const tema = coverTheme(corCapa, escuro);
  // Degradê dos cards: a cor de destaque da capa em outro tom, misturada com preto (escuro) ou branco (claro)
  const degrade = escuro
    ? `linear-gradient(135deg, color-mix(in oklch, ${tema.accent} 78%, black) 0%, color-mix(in oklch, ${tema.accent} 40%, black) 100%)`
    : `linear-gradient(135deg, color-mix(in oklch, ${tema.accent} 70%, white) 0%, color-mix(in oklch, ${tema.accent} 30%, white) 100%)`;
  const textoCard = escuro ? 'text-white' : 'text-[var(--text-main)]';
  const genero = [base.genre, base.subgenre].filter(Boolean).join(' · ');

  // O que falta na obra: o botão principal leva ao Estúdio com tudo pronto para gerar
  const audio = obra.items.find(h => (!h.kind || h.kind === 'audiobook') && h.path && AUDIO_EXT.test(h.path));
  const temAudio = obra.items.some(h => !h.kind || h.kind === 'audiobook');
  const ebook = obra.items.find(h => h.kind === 'ebook' && h.path && NARRATABLE_EXT.test(h.path));
  const temTexto = obra.items.some(h => h.kind === 'sync' || ((!h.kind || h.kind === 'audiobook') && h.hasTranscript));
  const principal = obra.items.find(h => h.path && ['video', 'audio', 'image', 'text'].includes(h.kind as string)) || obra.items.find(h => h.path);
  const dados = { title: base.title, author: base.author, cover: capa, genre: base.genre, subgenre: base.subgenre, year: base.year, description: base.description };
  const gerarTexto = () => addPathToStudio(audio!.path!, {
    ...dados, narrator: audio!.narrator, action: 'sync',
    studio: ebook ? { syncMode: 'ambos', pairedPath: ebook.path, pairedName: ebook.title } : { syncMode: 'audio' },
  });

  return (
    <CoverPageTint color={corCapa}>
      <motion.div key="screen-work" variants={transicaoConteudo} initial="escondido" animate="visivel" exit="saindo" className="w-full flex flex-col">
        {/* Cabeçalho: a capa deitada, o título e o canal (as ações ficam no cabeçalho do app) */}
        <div className="flex items-center gap-8">
          <div className="relative w-80 max-md:w-56 aspect-video rounded-2xl shadow-2xl shrink-0 overflow-hidden bg-black/20">
            <img src={capa} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover scale-125 blur-2xl opacity-70" />
            <img src={capa} alt={base.title} className="relative w-full h-full object-contain" />
          </div>
          <div className="min-w-0">
            <h1 className="text-4xl md:text-5xl font-semibold tracking-tight text-[var(--text-main)] line-clamp-2">{base.title}</h1>
            <p className="text-lg text-[var(--text-muted)] mt-2">{base.author}</p>
            {/* Como o "Ouvir" dos audiobooks: reproduzir em destaque e, ao lado, usar no Estúdio */}
            {principal?.path && (
              <div className="flex flex-wrap items-center gap-3 mt-6">
                {(principal.kind === 'video' || principal.kind === 'audio' || principal.kind === 'image' || principal.kind === 'text') && (
                  <motion.button type="button" data-hover-grow onClick={() => openFile(principal.path!)} className={primaryBtn}>
                    <Play size={15} className="translate-x-[1px]" fill="currentColor" />
                    {principal.kind === 'video' ? 'Reproduzir vídeo' : principal.kind === 'audio' ? 'Reproduzir áudio' : 'Abrir'}
                  </motion.button>
                )}
                <motion.button type="button" data-hover-grow className={secondaryBtn}
                  onClick={() => addPathToStudio(principal.path!, { title: principal.title, author: principal.author, cover: principal.customCover || principal.cover })}>
                  <Wand2 size={15} /> Usar no Estúdio
                </motion.button>
              </div>
            )}
          </div>
        </div>

        <SynopsisSection text={obra.items.find(i => i.description)?.description} title={base.title} color={corCapa} />

        <h2 className="text-xl font-bold text-[var(--text-main)] mb-4 mt-12 max-md:mt-6">Arquivos</h2>
        <div className="flex flex-col gap-4">
          {obra.items.map(h => {
            const infos = [
              formato(h) && `Formato ${formato(h)}`,
              h.size || h.sizeStr,
              (!h.kind || h.kind === 'audiobook' || h.kind === 'audio' || h.kind === 'video') && (h.duration && /^\d+$/.test(String(h.duration)) ? fmtDuracao(Number(h.duration)) : (h.duration || h.durationEst)),
              h.language,
              h.date && `Criado em ${h.date}`,
              h.fromTranscription && 'Transcrição pela IA: pode conter erros',
            ].filter(Boolean) as string[];
            const aberto = activeBookMenu?.item.id === h.id;
            const audio = (!h.kind || h.kind === 'audiobook' || h.kind === 'audio' || h.kind === 'video') && h.path;
            const tocando = playingSnippet?.path === h.path;
            return (
              <div key={h.id} data-tap-card className="relative isolate h-[88px] rounded-3xl px-5 py-4 flex flex-col justify-center shadow-lg group overflow-hidden">
                {/* Rosto do card, como as coleções do Player: degradê, um véu leve e o ícone grande no canto */}
                <div className="absolute inset-0 rounded-[inherit] overflow-hidden pointer-events-none -z-10">
                  <div className="absolute inset-0" style={{ background: degrade }} />
                  <div className={`absolute inset-0 ${escuro ? 'bg-black/20' : 'bg-white/10'}`} />
                  <span className="absolute -bottom-2 right-24 rtl:right-auto rtl:left-24 text-black/25 transition-transform duration-500 ease-out group-hover:scale-[1.3] group-hover:-rotate-6">{icone(h, 64)}</span>
                </div>
                <div className="relative z-10 min-w-0 pr-28 origin-left rtl:origin-right transition-transform duration-500 ease-out group-hover:scale-[1.06]">
                  <h3 className={`text-lg font-bold tracking-tight truncate drop-shadow-sm ${textoCard}`}>{tipo(h)}</h3>
                  <p className={`text-xs font-medium mt-0.5 line-clamp-1 ${escuro ? 'text-white/80' : 'text-[var(--text-main)]/75'}`}>{infos.join(' · ')}</p>
                </div>
                {/* Ao passar o mouse: ouvir o trecho e as opções deste arquivo */}
                <div className={`absolute top-1/2 -translate-y-1/2 right-5 rtl:right-auto rtl:left-5 z-20 flex items-center gap-2 transition-opacity duration-200 ${aberto || tocando ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                  {audio && (
                    <motion.button type="button" data-hover-grow onClick={() => (h.kind === 'video' ? openFile(h.path!) : toggleSnippet(h.path!))} title={h.kind === 'video' ? 'Reproduzir' : t.playSnippet} aria-label={h.kind === 'video' ? 'Reproduzir' : t.playSnippet}
                      className="w-8 h-8 rounded-full bg-card/75 backdrop-blur-3xl shadow-sm text-[var(--text-main)] hover:bg-[var(--hover-fill)] flex items-center justify-center transition-colors cursor-pointer">
                      {tocando ? <Pause size={15} /> : <Play size={15} className="translate-x-[1px]" />}
                    </motion.button>
                  )}
                  <motion.button type="button" data-popup-trigger
                    animate={aberto ? { scale: 1.22, opacity: 0, pointerEvents: 'none' } : { scale: 1, opacity: 1, pointerEvents: 'auto' }}
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                    onClick={(e) => { e.stopPropagation(); setActiveBookMenu({ item: h, anchorEl: e.currentTarget }); }}
                    className="w-8 h-8 rounded-full bg-card/75 backdrop-blur-3xl shadow-sm text-[var(--text-main)] hover:bg-[var(--hover-fill)] flex items-center justify-center transition-colors cursor-pointer"
                    aria-label="Opções do arquivo">
                    <MoreHorizontal size={16} />
                  </motion.button>
                </div>
              </div>
            );
          })}
        </div>
      </motion.div>
    </CoverPageTint>
  );
}

export default WorkScreen;

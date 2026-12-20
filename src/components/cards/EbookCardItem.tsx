import React, { useState, useRef, useEffect } from 'react';
import { AUDIO_FORMATS, audioFormatInfo, type AudioFormat } from '../../app/audioFormats';
import { audioFormatIcon } from '../../app/audioFormatIcons';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { FileText, X, CheckCircle2, Headphones, BookOpen, Check, Info, Sparkles, Globe, Lightbulb, Bookmark, Layers, Cpu, Edit3, Camera, Tag, User, Mic, Calendar, Heart, Flame, Zap, Brain, TrendingUp, Landmark, Compass, Trash2, RotateCcw, Clock, HardDrive, Loader2, FileX, Play } from 'lucide-react';
import { LuFileAudio } from 'react-icons/lu';
import { getButtonCoverPopupStyle, clearButtonCoverAnchorCache } from '../Popovers';
import { ActiveSettingSelector, AppFile } from '../../app/types';
import { getCoverAmbientStyle, getGenericBookCover, getGenericMediaCover, normalizeLanguageName } from '../../lib/covers';
import { CoverAmbientBackground } from './CoverAmbientBackground';
import { useApp } from '../../app/AppContext';
import { fmtDuracao, mediaUrl } from '../../studio/vengine';
import { StudioTags } from '../../studio/StudioTags';
import { actionOf, studioEstimateRows, estimateTranslation } from '../../studio/studio';
import { estimateConversion } from '../../app/estimates';
import { voicesFor, narrationLang, effectiveVoice, languageCode } from '../../data/voices';
import { LANGUAGES, languageByName, translationTargets, targetLanguageName, appLangCode } from '../../data/languages';
import { RiTranslateAi2 } from 'react-icons/ri';
import { GENRES, SUBGENRES, genreSelectorOptions, splitGenres, joinGenres } from '../../data/genres';
import { voiceOptions as buildVoiceOptions } from '../../data/voiceOptions';
import { CARD_EXIT, ebookLayoutId, useCardEntrance } from './cardMotion';

export interface EbookCardItemProps {
  file: AppFile;
  accentColor: string;
  resolvedTheme: 'light' | 'dark';
  fileTypeOption: 'ask' | AudioFormat;
  availableVoices: { code: string; label: string; flag: string }[];
  selectedVoice: string;
  setSelectedVoice: (v: string) => void;
  onUpdateFile: (updated: Partial<AppFile>) => void;
  onRemoveFile: () => void;
  onOpenMetadataModal: () => void;
  onEditCover: () => void;
  activeSettingSelector: ActiveSettingSelector | null;
  setActiveSettingSelector: (s: ActiveSettingSelector | null) => void;
  showToast: (msg: string) => void;
  /** Atraso da animação de entrada (cascata quando vários e-books entram juntos) */
  enterDelay?: number;
}

export const EbookCardItem: React.FC<EbookCardItemProps> = ({
  file,
  accentColor,
  resolvedTheme,
  fileTypeOption,
  availableVoices,
  selectedVoice,
  setSelectedVoice,
  onUpdateFile,
  onRemoveFile,
  onOpenMetadataModal,
  onEditCover,
  activeSettingSelector,
  setActiveSettingSelector,
  showToast,
  enterDelay = 0
}) => {
  // Lendo o e-book: ainda sem título e autor (chegam primeiro, antes dos capítulos)
  const lendoDados = file.metadataStatus === 'loading' && !file.metadataPartial;
  // VideoStudio: prévia deitada (16:9) para vídeo; quadrada quando o resultado é só som
  const acaoMidia = file.media?.acao;
  // Na interface tudo é 16:9; quando o resultado é só som, a capa quadrada fica no centro sobre ela mesma desfocada
  const capaQuadrada = !!file.media && (acaoMidia === 'baixar_audio' || acaoMidia === 'extrair_audio' || (file.media.tipo === 'audio' && acaoMidia !== 'audio_para_video'));
  const [playing, setPlaying] = useState(false);
  const playSrc = (() => {
    const m = file.media;
    if (!m) return { kind: 'none', src: '' };
    const yt = m.url && /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(m.url);
    if (yt) return { kind: 'youtube', src: `https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=1&playsinline=1&rel=0` };
    const caminho = m.caminho || file.diskPath;
    if (caminho) return { kind: 'file', src: mediaUrl(caminho) };
    return { kind: 'none', src: '' };
  })();
  const isTitleMissing = !lendoDados && (!file.title || !file.title.trim());
  const isAuthorMissing = false; // VideoStudio: o canal é opcional
  const isError = isTitleMissing || isAuthorMissing;
  const coverUrl = file.customCover || file.cover || getGenericMediaCover(lendoDados ? '' : (file.title || ''), file.author || '', file.coverColor, /audio|mp3|m4a|opus|wav|flac/i.test(String((file as any).media?.acao || (file as any).media?.tipo || '')) ? 'audio' : 'video');
  const ambientStyle = getCoverAmbientStyle(accentColor, resolvedTheme === 'dark', isError);

  const cardRef = useRef<HTMLDivElement>(null);
  const corRef = useRef(accentColor); corRef.current = accentColor;
  const entrada = useCardEntrance(file.id, enterDelay, cardRef, () => corRef.current);
  const tagsScrollRef = useRef<HTMLDivElement>(null);
  const [expectationsAnchor, setExpectationsAnchor] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!expectationsAnchor) return;
    const handleScrollOrResize = () => {
      clearButtonCoverAnchorCache(expectationsAnchor);
      setExpectationsAnchor(null);
    };
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [expectationsAnchor]);

  // Rolagem suave e irrestrita via roda do mouse (wheel) para a barra de tags
  useEffect(() => {
    const el = tagsScrollRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  const isDraggingTags = useRef(false);
  const startX = useRef(0);
  const scrollLeftPos = useRef(0);

  const handleMouseDown = (e: React.MouseEvent) => {
    isDraggingTags.current = true;
    startX.current = e.pageX - (tagsScrollRef.current?.offsetLeft || 0);
    scrollLeftPos.current = tagsScrollRef.current?.scrollLeft || 0;
  };
  const handleMouseLeaveOrUp = () => {
    isDraggingTags.current = false;
  };
  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingTags.current || !tagsScrollRef.current) return;
    e.preventDefault();
    const x = e.pageX - (tagsScrollRef.current?.offsetLeft || 0);
    const walk = (x - startX.current) * 1.5;
    tagsScrollRef.current.scrollLeft = scrollLeftPos.current - walk;
  };

  const effectiveFileType: AudioFormat = file.fileType || (fileTypeOption === 'ask' ? 'm4b' : fileTypeOption);
  // Vozes do idioma narrado (o do livro, ou o da voz padrão se o livro for traduzido); idioma desconhecido: todas
  const voiceOptions = voicesFor(narrationLang(file, selectedVoice));
  const currentVoiceCode = effectiveVoice(file, selectedVoice);
  const currentVoiceObj = availableVoices.find(v => v.code === currentVoiceCode);

  // Estados de seleção das tags (por padrão ou pelo usuário)
  const isVoiceSelected = true;
  const isFileTypeSelected = true;
  // Com o pop-up de gênero ou subgênero aberto, o card mostra o valor de antes: as tags só se reorganizam ao fechar
  const generoAberto = activeSettingSelector?.id === `genre-${file.id}`;
  const subgeneroAberto = activeSettingSelector?.id === `subgenre-${file.id}`;
  const [generoVisivel, setGeneroVisivel] = useState(file.genre);
  const [subgeneroVisivel, setSubgeneroVisivel] = useState(file.subgenre);
  useEffect(() => { if (!generoAberto) setGeneroVisivel(file.genre); }, [generoAberto, file.genre]);
  useEffect(() => { if (!subgeneroAberto) setSubgeneroVisivel(file.subgenre); }, [subgeneroAberto, file.subgenre]);
  const isGenreSelected = Boolean(generoVisivel && generoVisivel.trim());
  const isSubgenreSelected = Boolean(subgeneroVisivel && subgeneroVisivel.trim());
  const isLanguageSelected = Boolean(file.language && file.language.trim());
  const isNarratorSelected = Boolean(file.narrator && file.narrator.trim());
  const isSyncTextSelected = true;
  const isYearSelected = Boolean(file.year && file.year.trim());

  // Ícones das tags: branco se selecionado; cinza se não selecionado
  const getTagIconClass = (isSelected: boolean) => {
    if (!isSelected) {
      return 'text-neutral-400 dark:text-neutral-500';
    }
    return 'text-[var(--text-main)]';
  };

  // Texto das tags: normal se selecionado; cinza se não selecionado
  const getTagTextClass = (isSelected: boolean) => {
    if (!isSelected) {
      return 'text-neutral-400 dark:text-neutral-500 transition-colors';
    }
    return 'text-[var(--text-main)] transition-colors';
  };

  // Estimativas do pop-up de informações: calculadas pelo tamanho do texto, formato e qualidade escolhidos
  const { audioQuality, interfaceLang, trEngine, trProvider, trModel, trTarget, defaultVoice } = useApp();
  // Tradução: ao abrir as informações, calcula o tempo e o custo (lê o e-book e conta o que falta traduzir)
  useEffect(() => {
    if (!expectationsAnchor || actionOf(file) !== 'translate' || file.studio?.estimate) return;
    const o = file.studio || {};
    const engine = o.engine || trEngine;
    let vivo = true;
    estimateTranslation(file, { tipo: engine, provedor: o.provider || trProvider, modelo: o.model || trModel }, o.targetLang || trTarget)
      .then(r => { if (vivo && r) onUpdateFile({ diskPath: r.diskPath, studio: { ...(file.studio || {}), estimate: r.estimate } }); })
      .catch(() => undefined);
    return () => { vivo = false; };
  }, [expectationsAnchor]); // eslint-disable-line react-hooks/exhaustive-deps
  const estimate = estimateConversion(file.charCount || 0, effectiveFileType, audioQuality, Boolean(file.requiresTranslation));
  const carregando = file.metadataStatus === 'loading';
  const semDados = !file.charCount;
  const estimatedProcTime = carregando ? 'Calculando…' : semDados ? '—' : estimate.timeLabel;
  const estimatedAudioDuration = carregando ? 'Calculando…' : semDados ? '—' : estimate.durationLabel;
  const estimatedFileSize = carregando ? 'Calculando…' : semDados ? '—' : estimate.sizeLabel;

  return (
    <motion.div 
      ref={cardRef}
      layout="position"
      layoutId={ebookLayoutId(file.id)}
      initial={entrada.initial}
      animate={entrada.animate}
      exit={CARD_EXIT}
      transition={entrada.transition}
      style={{ borderColor: ambientStyle.borderColor }}
      data-studio-card className={`p-4 sm:p-5 rounded-3xl ${isError ? 'border border-red-500/50' : ''} relative isolate overflow-hidden group transition-[border-color,box-shadow,background-color] w-full`}
    >
      {/* Fundo animado com os tons da capa (efeito do player em tela cheia) */}
      <CoverAmbientBackground color={accentColor} cover={coverUrl} isDark={resolvedTheme === 'dark'} />

      {/* POP-UP MORPHING: INFORMAÇÕES DE CONVERSÃO */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {expectationsAnchor && (
            <>
              <div 
                className="fixed inset-0 z-[9990] cursor-default" 
                onClick={() => {
                  clearButtonCoverAnchorCache(expectationsAnchor);
                  setExpectationsAnchor(null);
                }} 
              />
              <motion.div
                key={`expectations-${file.id}`}
                initial={{ opacity: 0, scale: 0.22 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.22, transition: { duration: 0.12, ease: [0.32, 0, 0.67, 0] } }}
                transition={{
                  opacity: { duration: 0.12, ease: "easeOut" },
                  scale: { type: "spring", stiffness: 540, damping: 36, mass: 0.55 },
                }}
                style={getButtonCoverPopupStyle(expectationsAnchor, 320, 205, 'right')}
                onClick={(e) => e.stopPropagation()}
                className="w-80 bg-card/95 backdrop-blur-3xl rounded-[24px] shadow-2xl p-2 z-[9999] flex flex-col text-left overflow-hidden text-[var(--text-main)] select-none"
              >
                {/* Título: mesmo estilo de Ordenar por (maiúsculas e minúsculas, sem linhas divisórias, sem botão de X) */}
                <div className="px-3 pt-2 pb-1.5">
                  <h3 className="text-sm font-bold text-[var(--text-main)]">Informações de conversão</h3>
                </div>

                <div className="space-y-0.5">
                  {(actionOf(file) !== 'audiobook'
                    ? studioEstimateRows(file, trEngine).map(([label, value]) => ({ icon: <Info size={14} />, label, value }))
                    : [
                    { icon: <Clock size={14} />, label: 'Tempo estimado', value: estimatedProcTime },
                    { icon: <Headphones size={14} />, label: 'Duração', value: estimatedAudioDuration },
                    { icon: <HardDrive size={14} />, label: 'Tamanho do arquivo', value: estimatedFileSize },
                    { icon: audioFormatIcon(effectiveFileType, 14), label: 'Formato do áudio', value: audioFormatInfo(effectiveFileType).label },
                  ]).map(row => (
                    <div key={row.label} className="w-full flex items-center justify-between gap-3 px-3 py-2 text-xs font-semibold rounded-2xl">
                      <span className="flex items-center gap-2.5 text-[var(--text-muted)] min-w-0">
                        <span className="shrink-0 flex text-[var(--text-muted)] [&_svg]:text-inherit">{row.icon}</span>
                        <span className="truncate">{row.label}</span>
                      </span>
                      <span className="font-bold text-[var(--text-main)] text-right truncate">{row.value}</span>
                    </div>
                  ))}
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Conteúdo Principal do Card */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5 w-full">
        {/* Capa */}
        <div className="relative w-44 aspect-video rounded-2xl overflow-hidden shrink-0 shadow-lg group/cover bg-black/10 dark:bg-white/10">
          {/* VideoStudio: a prévia toca aqui mesmo, no espaço da capa */}
          {file.media && playing && (playSrc.kind === 'youtube'
            ? <iframe src={playSrc.src} title={file.title} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen={false} className="absolute inset-0 w-full h-full z-20 rounded-2xl" />
            : <video src={playSrc.src} autoPlay controls onEnded={() => setPlaying(false)} className="absolute inset-0 w-full h-full z-20 rounded-2xl object-contain bg-black" />)}
          {file.media && !playing && playSrc.src && !lendoDados && (
            <button type="button" onClick={() => setPlaying(true)} aria-label="Tocar a prévia" title="Tocar a prévia"
              className="absolute inset-0 z-10 flex items-center justify-center cursor-pointer group/play">
              <span className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md text-white flex items-center justify-center shadow-lg transition-transform duration-300 group-hover/play:scale-110">
                <Play size={16} className="ml-0.5" fill="currentColor" />
              </span>
            </button>
          )}
          {file.media && playing && (
            <button type="button" onClick={() => setPlaying(false)} aria-label="Fechar a prévia" title="Fechar a prévia"
              className="absolute top-2 right-2 z-30 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer">
              <X size={14} />
            </button>
          )}
          {capaQuadrada && <img src={coverUrl} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover scale-125 blur-2xl opacity-70 pointer-events-none" />}
          <motion.img
            key={capaQuadrada ? 'quadrada' : 'deitada'}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.18 }}
            src={coverUrl} 
            alt={file.title} 
            className={`relative ${capaQuadrada ? 'h-full aspect-square mx-auto object-cover' : 'w-full h-full'} ${file.media && !capaQuadrada ? 'object-cover' : 'object-cover'} rounded-2xl transition-transform duration-300 ${lendoDados ? "" : "group-hover/cover:scale-105"}`} 
          />
          {/* Tipo do arquivo, como o selo "Ouvindo"/"Concluído" das capas do Audiobook Player */}
          {(() => { const tp = file.media?.tipo || 'video'; const rot = tp === 'audio' ? 'Áudio' : tp === 'imagem' ? 'Imagem' : tp === 'legenda' ? 'Legenda' : 'Vídeo'; return (
          <div aria-label={rot} className="absolute top-2 left-2 z-10 h-5 px-2 rounded-full bg-black/60 backdrop-blur-md flex items-center justify-center gap-1 shadow-lg text-white pointer-events-none text-[10px] font-bold">
            {tp === 'audio' ? <Headphones size={11} className="shrink-0" /> : tp === 'imagem' ? <Camera size={11} className="shrink-0" /> : tp === 'legenda' ? <FileText size={11} className="shrink-0" /> : <Play size={11} className="shrink-0" />}
            <span>{rot}</span>
          </div>); })()}
          <div className={`absolute inset-0 rounded-2xl bg-black/60 opacity-0 group-hover/cover:opacity-100 transition-opacity hidden flex-col items-center justify-center gap-1.5 p-1 text-center backdrop-blur-xs`}>
            <button
              type="button"
              onClick={onEditCover}
              className="px-2.5 py-1 rounded-full bg-white/20 hover:bg-white/35 backdrop-blur-md text-white text-[10px] font-bold flex items-center gap-1 shadow-md transition-all cursor-pointer"
              title="Trocar Capa"
            >
              <Camera size={11} />
              <span>Alterar</span>
            </button>
            {(file.customCover || file.cover) && (
              <button
                type="button"
                onClick={() => {
                  onUpdateFile({ customCover: undefined, cover: undefined });
                  showToast("Capa alterada para genérica.");
                }}
                className="px-2 py-0.5 rounded-full bg-black/40 hover:bg-black/60 text-white/90 text-[9px] font-medium transition-all cursor-pointer inline-flex items-center gap-1.5"
                title="Usar Capa Genérica"
              >
                <RotateCcw size={13} className="shrink-0" />
                <span>Genérica</span>
              </button>
            )}
          </div>
        </div>

        {/* Coluna Central: Título, Autor e Outros. Ao trocar a ação, o conteúdo reaparece já transformado, dentro do
            mesmo card */}
        <motion.div
          key={file.media ? `acao-${file.media.acao}` : 'card'}
          initial={{ opacity: 0.3 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.18 }}
          className="relative w-full flex-1 min-w-0 sm:min-h-[99px] flex flex-col justify-center gap-2.5"
        >
          {/* Cabeçalho do card: ações (informações, editar e excluir) */}
          <div className="absolute top-0 right-0 flex items-center justify-end gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <motion.button data-popup-trigger
                type="button"
                animate={expectationsAnchor ? { scale: 1.22, opacity: 0, pointerEvents: 'none' } : { scale: 1, opacity: lendoDados ? 0.4 : 1, pointerEvents: 'auto' }}
                transition={{ type: "spring", stiffness: 500, damping: 30 }}
                disabled={lendoDados}
                onClick={(e) => {
                  e.stopPropagation();
                  setExpectationsAnchor(e.currentTarget);
                }}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-card/75 text-[var(--text-main)] hover:bg-[var(--hover-fill)] transition-[background-color,border-color,box-shadow] cursor-pointer shadow-sm [&_svg]:text-inherit disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-card/75"
                title="Informações de conversão"
                aria-label="Informações de conversão"
              >
                <Info size={14} />
              </motion.button>
              <motion.button
                type="button"
                disabled={lendoDados}
                onClick={onOpenMetadataModal}
                animate={actionOf(file) === 'metadata' && !lendoDados ? { scale: [1, 1.18, 1] } : { scale: 1 }}
                transition={actionOf(file) === 'metadata' ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.2 }}
                className={`w-8 h-8 rounded-full flex items-center justify-center ${actionOf(file) === 'metadata' ? 'bg-winblue/20 text-winblue hover:bg-winblue/30' : 'bg-card/75 text-[var(--text-main)] hover:bg-[var(--hover-fill)]'} transition-[background-color,border-color,box-shadow] cursor-pointer shadow-sm [&_svg]:text-inherit disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-card/75`}
                title="Editar todos os metadados"
                aria-label="Editar todos os metadados"
              >
                <Edit3 size={14} />
              </motion.button>
              <motion.button
                type="button"
                onClick={onRemoveFile}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-card/75 text-red-500 hover:bg-red-500/20 transition-[background-color,border-color,box-shadow] cursor-pointer shadow-sm [&_svg]:text-inherit"
                title="Excluir da lista"
                aria-label="Excluir da lista"
              >
                <Trash2 size={14} />
              </motion.button>
            </div>
          </div>

          {/* Enquanto o leitor não devolve título e autor, o card mostra só o aviso (sem campos nem tags) */}
          {lendoDados ? (
            <div role="status" className={`w-full flex-1 flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-[var(--text-muted)]`}>
              <Loader2 size={15} className="animate-spin shrink-0" />
              <span>Carregando os dados…</span>
            </div>
          ) : (<>
          {file.media || !isTitleMissing ? (
            <div className="px-1 pr-32 min-w-0">
              <h3 className="text-base sm:text-lg font-semibold tracking-tight text-[var(--text-main)] truncate" title={file.title}>{file.title}</h3>
              {(file.author || file.media?.duracao) && <p className="text-[13px] text-[var(--text-muted)] mt-0.5 truncate">{[file.author, file.media?.duracao ? fmtDuracao(file.media.duracao) : ''].filter(Boolean).join(' · ')}</p>}
            </div>
          ) : (<>
          {/* Título */}
          <div>
            <div className="flex items-center gap-1.5 mb-1 px-1">
              <span className="text-xs font-semibold text-[var(--text-muted)]">Título</span>
              {isTitleMissing && (
                <motion.span 
                  animate={{ scale: [1, 1.15, 1], opacity: [0.8, 1, 0.8] }}
                  transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
                  className="text-[10px] font-bold text-red-500 inline-block"
                >
                  * Obrigatório
                </motion.span>
              )}
            </div>
            <motion.div 
              animate={isTitleMissing ? { 
                scale: [1, 1.02, 1], 
                borderColor: ['rgba(239, 68, 68, 0.45)', 'rgba(239, 68, 68, 0.95)', 'rgba(239, 68, 68, 0.45)'],
                boxShadow: ['0 0 0px rgba(239, 68, 68, 0)', '0 0 16px rgba(239, 68, 68, 0.35)', '0 0 0px rgba(239, 68, 68, 0)']
              } : { scale: 1 }}
              transition={isTitleMissing ? { repeat: Infinity, duration: 1.5, ease: "easeInOut" } : { duration: 0.2 }}
              className={`w-full rounded-full px-4 py-2 bg-black/5 dark:bg-white/10 ${isTitleMissing ? 'border border-red-500/80 bg-red-500/5' : ' focus-within:bg-winblue/15'} transition-all flex items-center`}
            >
              <input 
                type="text" 
                value={file.title} 
                placeholder="Título da Obra (Obrigatório)"
                onChange={(e) => onUpdateFile({ title: e.target.value })}
                className="w-full bg-transparent outline-none text-xs sm:text-sm font-bold text-[var(--text-main)] placeholder:text-[var(--text-muted)]/50"
              />
            </motion.div>
          </div>

          {/* Autor */}
          <div>
            <div className="flex items-center gap-1.5 mb-1 px-1">
              <span className="text-xs font-semibold text-[var(--text-muted)]">Canal</span>
              {isAuthorMissing && (
                <motion.span 
                  animate={{ scale: [1, 1.15, 1], opacity: [0.8, 1, 0.8] }}
                  transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
                  className="text-[10px] font-bold text-red-500 inline-block"
                >
                  * Obrigatório
                </motion.span>
              )}
            </div>
            <motion.div 
              animate={isAuthorMissing ? { 
                scale: [1, 1.02, 1], 
                borderColor: ['rgba(239, 68, 68, 0.45)', 'rgba(239, 68, 68, 0.95)', 'rgba(239, 68, 68, 0.45)'],
                boxShadow: ['0 0 0px rgba(239, 68, 68, 0)', '0 0 16px rgba(239, 68, 68, 0.35)', '0 0 0px rgba(239, 68, 68, 0)']
              } : { scale: 1 }}
              transition={isAuthorMissing ? { repeat: Infinity, duration: 1.5, ease: "easeInOut" } : { duration: 0.2 }}
              className={`w-full rounded-full px-4 py-2 bg-black/5 dark:bg-white/10 ${isAuthorMissing ? 'border border-red-500/80 bg-red-500/5' : ' focus-within:bg-winblue/15'} transition-all flex items-center`}
            >
              <input 
                type="text" 
                value={file.author} 
                placeholder="Nome do canal ou do artista"
                onChange={(e) => onUpdateFile({ author: e.target.value })}
                className="w-full bg-transparent outline-none text-xs sm:text-sm font-semibold text-[var(--text-main)] placeholder:text-[var(--text-muted)]/50"
              />
            </motion.div>
          </div>


          </>)}
          {/* Outros */}
          <div className="w-full min-w-0">
            <span className="block px-1 mb-1.5 text-xs font-semibold text-[var(--text-muted)]">O que fazer</span>
            <div className="flex items-center w-full min-w-0">
              <div 
                ref={tagsScrollRef}
                onMouseDown={handleMouseDown}
                onMouseLeave={handleMouseLeaveOrUp}
                onMouseUp={handleMouseLeaveOrUp}
                onMouseMove={handleMouseMove}
                className="flex items-center gap-2 overflow-x-auto py-1.5 px-0.5 no-scrollbar w-full min-w-0 scroll-smooth cursor-grab active:cursor-grabbing select-none"
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              >
                {/* BookStudio: a primeira tag é o que fazer; as outras mudam com a ação */}
                <StudioTags file={file} onUpdateFile={onUpdateFile} activeSettingSelector={activeSettingSelector} setActiveSettingSelector={setActiveSettingSelector} />
                {actionOf(file) === 'audiobook' && (<>
                {/* Tag Voz */}
                <motion.button data-popup-trigger
                  type="button"
                  animate={activeSettingSelector?.id === `voice-${file.id}` ? { scale: 1.22, opacity: 0, pointerEvents: 'none' } : { scale: 1, opacity: 1, pointerEvents: 'auto' }}
                  transition={{ type: "spring", stiffness: 500, damping: 30 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveSettingSelector({
                      id: `voice-${file.id}`,
                      triggerEl: e.currentTarget,
                      title: 'Voz da Narração',
                      currentValue: currentVoiceCode,
                      options: buildVoiceOptions(voiceOptions, appLangCode(interfaceLang)),
                      onSelect: (val) => {
                        onUpdateFile({ voice: val });
                        showToast("Voz definida para este livro.");
                      }
                    });
                  }}
                  className="group/tag h-8 px-3.5 rounded-full bg-black/5 dark:bg-white/10 hover:bg-neutral-200/80 dark:hover:bg-[var(--hover-fill)] text-[11px] font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
                  title="Selecionar voz neural"
                >
                  <Headphones size={12} className={`${getTagIconClass(isVoiceSelected)} shrink-0 transition-colors`} />
                  <span className={getTagTextClass(isVoiceSelected && !(defaultVoice === 'ask' && !file.voice))}>{defaultVoice === 'ask' && !file.voice ? 'Escolher voz' : currentVoiceObj ? `${currentVoiceObj.flag} Voz: ${currentVoiceObj.label.split(' - ')[1]?.split(' ')[0] || currentVoiceObj.label}` : 'Voz Neural'}</span>
                </motion.button>

                {/* Tag Divisão de Arquivo (ao lado da voz) */}
                <motion.button data-popup-trigger
                  type="button"
                  animate={activeSettingSelector?.id === `filetype-${file.id}` ? { scale: 1.22, opacity: 0, pointerEvents: 'none' } : { scale: 1, opacity: 1, pointerEvents: 'auto' }}
                  transition={{ type: "spring", stiffness: 500, damping: 30 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveSettingSelector({
                      id: `filetype-${file.id}`,
                      triggerEl: e.currentTarget,
                      title: 'Formato do Arquivo',
                      currentValue: effectiveFileType,
                      options: AUDIO_FORMATS.map(f => ({ value: f.value, label: f.label, description: f.description, icon: audioFormatIcon(f.value) })),
                      onSelect: (val) => {
                        onUpdateFile({ fileType: val });
                        showToast("Formato do arquivo atualizado!");
                      }
                    });
                  }}
                  className="group/tag h-8 px-3.5 rounded-full bg-black/5 dark:bg-white/10 hover:bg-neutral-200/80 dark:hover:bg-[var(--hover-fill)] text-[11px] font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
                  title="Escolher o formato do arquivo"
                >
                  <span className={`${getTagIconClass(isFileTypeSelected)} shrink-0 transition-colors flex`}>{audioFormatIcon(effectiveFileType, 12)}</span>
                  <span className={getTagTextClass(isFileTypeSelected && !(fileTypeOption === 'ask' && !file.fileType))}>{fileTypeOption === 'ask' && !file.fileType ? 'Escolher formato' : audioFormatInfo(effectiveFileType).short}</span>
                </motion.button>

                {/* Tag Gênero */}
                <motion.button data-popup-trigger
                  type="button"
                  animate={activeSettingSelector?.id === `genre-${file.id}` ? { scale: 1.22, opacity: 0, pointerEvents: 'none' } : { scale: 1, opacity: 1, pointerEvents: 'auto' }}
                  transition={{ type: "spring", stiffness: 500, damping: 30 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveSettingSelector({
                      id: `genre-${file.id}`,
                      triggerEl: e.currentTarget,
                      title: 'Gêneros',
                      currentValue: file.genre,
                      multi: true,
                      inputPlaceholder: 'Digite um ou mais, separados por vírgula...',
                      options: genreSelectorOptions(GENRES, 'Digitar outros gêneros...', <Edit3 size={13} />),
                      onSelect: (val) => onUpdateFile({ genre: joinGenres(splitGenres(val)) })
                    });
                  }}
                  className="group/tag h-8 px-3.5 rounded-full bg-black/5 dark:bg-white/10 hover:bg-neutral-200/80 dark:hover:bg-[var(--hover-fill)] text-[11px] font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
                  title="Definir gênero"
                >
                  <Tag size={12} className={`${getTagIconClass(isGenreSelected)} shrink-0 transition-colors`} />
                  <span className={`${getTagTextClass(isGenreSelected)} max-w-[220px] truncate`} title={generoVisivel}>{isGenreSelected ? generoVisivel : '+ Gênero'}</span>
                </motion.button>

                {/* Tag Subgênero */}
                <motion.button data-popup-trigger
                  type="button"
                  animate={activeSettingSelector?.id === `subgenre-${file.id}` ? { scale: 1.22, opacity: 0, pointerEvents: 'none' } : { scale: 1, opacity: 1, pointerEvents: 'auto' }}
                  transition={{ type: "spring", stiffness: 500, damping: 30 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveSettingSelector({
                      id: `subgenre-${file.id}`,
                      triggerEl: e.currentTarget,
                      title: 'Subgêneros',
                      currentValue: file.subgenre,
                      multi: true,
                      inputPlaceholder: 'Digite um ou mais, separados por vírgula...',
                      options: genreSelectorOptions(SUBGENRES, 'Digitar outros subgêneros...', <Edit3 size={13} />),
                      onSelect: (val) => onUpdateFile({ subgenre: joinGenres(splitGenres(val)) })
                    });
                  }}
                  className="group/tag h-8 px-3.5 rounded-full bg-black/5 dark:bg-white/10 hover:bg-neutral-200/80 dark:hover:bg-[var(--hover-fill)] text-[11px] font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
                  title="Definir subgênero"
                >
                  <Layers size={12} className={`${getTagIconClass(isSubgenreSelected)} shrink-0 transition-colors`} />
                  <span className={`${getTagTextClass(isSubgenreSelected)} max-w-[220px] truncate`} title={subgeneroVisivel}>{isSubgenreSelected ? subgeneroVisivel : '+ Subgênero'}</span>
                </motion.button>

                {/* Tag Idioma */}
                <motion.button data-popup-trigger
                  data-lang-tag={file.id}
                  type="button"
                  animate={activeSettingSelector?.id === `lang-${file.id}` ? { scale: 1.22, opacity: 0, pointerEvents: 'none' } : { scale: 1, opacity: 1, pointerEvents: 'auto' }}
                  transition={{ type: "spring", stiffness: 500, damping: 30 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    const currentLang = normalizeLanguageName(file.language);
                    const bookCode = languageCode(currentLang);
                    const detected = languageByName(currentLang);
                    const flag = (f?: string) => <span className="text-sm leading-none w-4 text-center">{f || '🌐'}</span>;
                    const targets = translationTargets(bookCode, interfaceLang);
                    const translating = Boolean(file.requiresTranslation && file.translateTo && file.translateTo !== bookCode);
                    setActiveSettingSelector({
                      id: `lang-${file.id}`,
                      triggerEl: e.currentTarget,
                      title: 'Idioma',
                      hideTitle: true,
                      currentValue: translating ? '__translate__' : currentLang,
                      options: [
                        // O idioma reconhecido: escolher volta a narrar no idioma original (sem traduzir)
                        { value: currentLang, label: currentLang, icon: flag(detected?.flag), hint: 'Original' },
                        {
                          value: '__fix__', label: 'Corrigir idioma', icon: <Edit3 size={13} />, selected: false,
                          subpage: {
                            title: 'Corrigir idioma',
                            currentValue: null,
                            inputPlaceholder: 'Digite o idioma (ex: Grego, Sueco)...',
                            options: [
                              ...LANGUAGES.filter(l => l.name !== currentLang).map(l => ({ value: l.name, label: l.name, icon: flag(l.flag), hint: l.native !== l.name ? l.native : undefined })),
                              { value: '__custom__', label: 'Digitar outro idioma...', icon: <Edit3 size={13} />, isCustomInput: true },
                            ],
                            onSelect: (val) => {
                              const name = normalizeLanguageName(val);
                              const code = languageCode(name);
                              // A tradução para o mesmo idioma do livro deixa de fazer sentido
                              const keepTranslation = file.requiresTranslation && file.translateTo && file.translateTo !== code;
                              onUpdateFile({ language: name, isLanguageSelected: true, ...(keepTranslation ? {} : { requiresTranslation: false, translateTo: undefined }) });
                            },
                          },
                        },
                        {
                          value: '__translate__', label: 'Traduzir para', icon: <RiTranslateAi2 size={14} />,
                          hint: translating ? targetLanguageName(file.translateTo) : undefined,
                          subpage: {
                            title: 'Traduzir para',
                            currentValue: translating ? file.translateTo : null,
                            options: targets.map(l => ({
                              value: l.code,
                              label: targetLanguageName(l.code),
                              icon: flag(l.flag),
                              hint: l.code === appLangCode(interfaceLang) ? 'Em uso' : l.native,
                            })),
                            onSelect: (code) => onUpdateFile({ requiresTranslation: true, translateTo: code }),
                          },
                        },
                      ],
                      onSelect: () => onUpdateFile({ requiresTranslation: false, translateTo: undefined, isLanguageSelected: true }),
                    });
                  }}
                  className="group/tag h-8 px-3.5 rounded-full bg-black/5 dark:bg-white/10 hover:bg-neutral-200/80 dark:hover:bg-[var(--hover-fill)] text-[11px] font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
                  title="Idioma do livro e tradução"
                >
                  {file.requiresTranslation && file.translateTo && file.translateTo !== languageCode(normalizeLanguageName(file.language)) ? (
                    <>
                      <RiTranslateAi2 size={13} className={`${getTagIconClass(true)} shrink-0 transition-colors`} />
                      <span className={getTagTextClass(true)}>{normalizeLanguageName(file.language)} → {targetLanguageName(file.translateTo)}</span>
                    </>
                  ) : (
                    <>
                      <Globe size={12} className={`${getTagIconClass(isLanguageSelected)} shrink-0 transition-colors`} />
                      <span className={getTagTextClass(isLanguageSelected)}>Idioma: {normalizeLanguageName(file.language)}</span>
                    </>
                  )}
                </motion.button>

                {/* Tag Narrador */}
                <motion.button data-popup-trigger
                  type="button"
                  animate={activeSettingSelector?.id === `narrator-${file.id}` ? { scale: 1.22, opacity: 0, pointerEvents: 'none' } : { scale: 1, opacity: 1, pointerEvents: 'auto' }}
                  transition={{ type: "spring", stiffness: 500, damping: 30 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    const voiceDisplayName = currentVoiceObj 
                      ? (currentVoiceObj.label?.split(' - ')[1]?.split(' (')[0] ? `${currentVoiceObj.label.split(' - ')[1].split(' (')[0]} Neural` : currentVoiceObj.label)
                      : 'Francisca Neural';
                    setActiveSettingSelector({
                      id: `narrator-${file.id}`,
                      triggerEl: e.currentTarget,
                      title: 'Narrador do Audiobook',
                      currentValue: file.narrator,
                      inputPlaceholder: 'Digite o nome do narrador...',
                      options: [
                        { value: voiceDisplayName, label: `${voiceDisplayName} (Voz Selecionada)`, icon: <Mic size={13} /> },
                        { value: 'Voz Neural Padrão', label: 'Voz Neural Padrão', icon: <Headphones size={13} /> },
                        { value: file.author ? `${file.author} (Autor)` : 'Autor', label: 'O próprio Autor', icon: <User size={13} /> },
                        { value: 'Inteligência Artificial', label: 'Inteligência Artificial', icon: <Sparkles size={13} /> },
                        { value: '__custom__', label: 'Digitar nome do narrador...', icon: <Edit3 size={13} />, isCustomInput: true },
                      ],
                      onSelect: (val) => onUpdateFile({ narrator: val })
                    });
                  }}
                  className="group/tag h-8 px-3.5 rounded-full bg-black/5 dark:bg-white/10 hover:bg-neutral-200/80 dark:hover:bg-[var(--hover-fill)] text-[11px] font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
                  title="Definir narrador"
                >
                  <Mic size={12} className={`${getTagIconClass(isNarratorSelected)} shrink-0 transition-colors`} />
                  <span className={getTagTextClass(isNarratorSelected)}>{isNarratorSelected ? `Narrador: ${file.narrator}` : '+ Narrador'}</span>
                </motion.button>

                {/* Tag Texto Sincronizado */}
                <motion.button data-popup-trigger
                  type="button"
                  animate={activeSettingSelector?.id === `synctext-${file.id}` ? { scale: 1.22, opacity: 0, pointerEvents: 'none' } : { scale: 1, opacity: 1, pointerEvents: 'auto' }}
                  transition={{ type: "spring", stiffness: 500, damping: 30 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveSettingSelector({
                      id: `synctext-${file.id}`,
                      triggerEl: e.currentTarget,
                      title: 'Texto Sincronizado',
                      currentValue: file.generateSyncText !== false,
                      options: [
                        { 
                          value: true, 
                          label: 'Sim (Gerar texto sincronizado)', 
                          icon: <FileText size={14} className="shrink-0" />
                        },
                        { 
                          value: false, 
                          label: 'Não (Apenas áudio)', 
                          icon: <FileX size={14} className="shrink-0" />
                        },
                      ],
                      onSelect: (val) => onUpdateFile({ generateSyncText: val, isSyncTextSelected: true })
                    });
                  }}
                  className="group/tag h-8 px-3.5 rounded-full bg-black/5 dark:bg-white/10 hover:bg-neutral-200/80 dark:hover:bg-[var(--hover-fill)] text-[11px] font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
                  title="Alternar geração de texto sincronizado"
                >
                  {file.generateSyncText !== false
                    ? <FileText size={12} className={`${getTagIconClass(isSyncTextSelected)} shrink-0 transition-colors`} />
                    : <FileX size={12} className={`${getTagIconClass(isSyncTextSelected)} shrink-0 transition-colors`} />}
                  <span className={getTagTextClass(isSyncTextSelected)}>{file.generateSyncText !== false ? 'Texto Sinc: Sim' : 'Texto Sinc: Não'}</span>
                </motion.button>

                {/* Tag Ano */}
                <motion.button data-popup-trigger
                  type="button"
                  animate={activeSettingSelector?.id === `year-${file.id}` ? { scale: 1.22, opacity: 0, pointerEvents: 'none' } : { scale: 1, opacity: 1, pointerEvents: 'auto' }}
                  transition={{ type: "spring", stiffness: 500, damping: 30 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    const curY = new Date().getFullYear();
                    const yList = [curY.toString(), (curY - 1).toString(), (curY - 2).toString(), '2020', '2015', '2010', '2000', 'Clássico'];
                    setActiveSettingSelector({
                      id: `year-${file.id}`,
                      triggerEl: e.currentTarget,
                      title: 'Ano de Publicação',
                      currentValue: file.year,
                      inputPlaceholder: 'Digite o ano (ex: 2026, 1984)...',
                      options: [
                        ...yList.map(y => ({ 
                          value: y, 
                          label: y, 
                          icon: <Calendar size={13} /> 
                        })),
                        { 
                          value: '__custom__', 
                          label: 'Digitar outro ano...', 
                          icon: <Edit3 size={13} />, 
                          isCustomInput: true 
                        }
                      ],
                      onSelect: (val) => onUpdateFile({ year: val })
                    });
                  }}
                  className="group/tag h-8 px-3.5 rounded-full bg-black/5 dark:bg-white/10 hover:bg-neutral-200/80 dark:hover:bg-[var(--hover-fill)] text-[11px] font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
                  title="Definir ano de publicação"
                >
                  <Calendar size={12} className={`${getTagIconClass(isYearSelected)} shrink-0 transition-colors`} />
                  <span className={getTagTextClass(isYearSelected)}>{isYearSelected ? `Ano: ${file.year}` : '+ Ano'}</span>
                </motion.button>
                </>)}
              </div>
            </div>
          </div>
          </>)}
        </motion.div>
      </div>
    </motion.div>
  );
};

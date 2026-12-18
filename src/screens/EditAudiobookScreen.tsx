import { useEffect } from 'react';
// ===== Tela: edit-audiobook =====
import React from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { AUDIO_FORMATS } from '../app/audioFormats';
import { audioFormatIcon } from '../app/audioFormatIcons';
import { Upload, Plus, FileText, Trash2, Check, Play, Pause, Scissors, X } from 'lucide-react';
import { LuFileAudio, LuFolderDown } from 'react-icons/lu';
import { RiTranslateAi2 } from 'react-icons/ri';
import { transicaoConteudo } from '../navigation/transitions';
import { getButtonCoverPopupStyle, clearButtonCoverAnchorCache } from '../components/Popovers';
import { COVER_COLOR_PICKER, getGenericBookCover } from '../lib/covers';
import { SettingToggle } from '../components/cards/SettingToggle';
import { GENRES, SUBGENRES, toggleGenre, splitGenres } from '../data/genres';
import { VoiceSampleButton } from '../lib/voiceSample';
import { useApp } from '../app/AppContext';
import { CoverPageTint, useCoverColor } from '../components/CoverPageTint';
import { StudioTags } from '../studio/StudioTags';
import { actionOf } from '../studio/studio';
import { AnchoredPopup } from '../components/AnchoredPopup';
import { ConfirmPanel } from '../components/ConfirmPanel';
import { voicesFor, languageCode, voiceLang, hasSample } from '../data/voices';

export function EditAudiobookScreen() {
  const { showToast, playingVoiceCode, toggleVoiceSample, editingBook, editBookTitle, setEditBookTitle, editBookAuthor, setEditBookAuthor, editBookCategory, setEditBookCategory, editBookSubgenre, setEditBookSubgenre, editBookNarrator, setEditBookNarrator, editBookLanguage, setEditBookLanguage, editBookYear, setEditBookYear, editBookVoice, setEditBookVoice, editBookFileType, setEditBookFileType, editBookGenerateSyncText, setEditBookGenerateSyncText, editBookRequiresTranslation, setEditBookRequiresTranslation, editBookCover, setEditBookCover, editCoverColor, setEditCoverColor, editBookDescription, setEditBookDescription, editBookChapters, setEditBookChapters, editBookPronunciationMap, setEditBookPronunciationMap, pronOrigInput, setPronOrigInput, pronRepInput, setPronRepInput, previewChapter, setPreviewChapter, previewChapterAnchor, setPreviewChapterAnchor, editBookHasTranscript, setEditBookHasTranscript, editBookTranscriptFileName, setEditBookTranscriptFileName, editBookCoverInputRef, editBookTranscriptInputRef, pronTagsScrollRef, handlePronMouseDown, handlePronMouseLeaveOrUp, handlePronMouseMove, handleSplitLongChapter, availableVoices, editingFileId, defaultVoice, files, updateFile, activeSettingSelector, setActiveSettingSelector, playingSnippet, toggleSnippet } = useApp();
  const [todosGeneros, setTodosGeneros] = React.useState(false);
  const [todosSubgeneros, setTodosSubgeneros] = React.useState(false);
  // Editando um e-book da lista do Conversor (ainda não convertido) ou um audiobook pronto do Histórico
  const isPendingConversion = Boolean(editingFileId);
  // BookStudio: a tela mostra só o que vale para o arquivo e a ação escolhida (voz, formato, pronúncia e capítulos
  // são da narração; as outras ações têm as suas opções e, nos e-books, os metadados extras)
  const editFile = editingFileId ? files.find(f => f.id === editingFileId) : undefined;
  const acaoEdit = editFile ? actionOf(editFile) : 'audiobook';
  const narrar = isPendingConversion && acaoEdit === 'audiobook';
  // Audiobook no Estúdio com capítulos lidos do arquivo: os títulos podem ser editados (vão para o arquivo convertido)
  const editandoAudio = editBookChapters.length > 0 && editBookChapters.every(c => typeof c.start === 'number' && typeof c.end === 'number')
    && ((isPendingConversion && editFile?.kind === 'audio') || (!isPendingConversion && (!editingBook?.kind || editingBook.kind === 'audiobook')));
  // O arquivo de áudio cujos trechos são ouvidos
  const audioDaEdicao = isPendingConversion ? (editFile?.diskPath || '') : (editingBook?.path || '');
  const tempo = (s?: number | string) => { const n = Math.round(Number(s) || 0); const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), x = n % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
  const extras = editFile?.studio || {};
  const setExtra = (campo: 'series' | 'seriesIndex' | 'publisher' | 'isbn', v: string) => editFile && updateFile(editFile.id, { studio: { ...extras, [campo]: v } });
  const [confirmRemoveChapter, setConfirmRemoveChapter] = React.useState<{ index: number; anchor: HTMLElement } | null>(null);
  // Excluir uma marcação de capítulo: o texto dela passa para o capítulo anterior (ou o seguinte, se for o primeiro)
  const removerMarcacao = (i: number) => {
    if (editBookChapters.length <= 1) {
      showToast("É preciso ter ao menos um capítulo.");
      return;
    }
    if (editandoAudio) {
      // Audiobook: o áudio do capítulo passa para o anterior (ou para o seguinte, se for o primeiro); nada é cortado
      setEditBookChapters(prev => {
        if (prev.length <= 1) return prev;
        const next = [...prev];
        if (i > 0) {
          const end = next[i].end ?? next[i - 1].end;
          next[i - 1] = { ...next[i - 1], end, duration: Math.max(0, (end || 0) - (next[i - 1].start || 0)) };
        } else {
          const start = next[0].start ?? 0;
          next[1] = { ...next[1], start, duration: Math.max(0, (next[1].end || 0) - start) };
        }
        next.splice(i, 1);
        return next;
      });
      showToast(i > 0 ? 'Capítulo excluído: o áudio dele agora faz parte do capítulo anterior.' : 'Capítulo excluído: o áudio dele agora faz parte do capítulo seguinte.');
      return;
    }
    setEditBookChapters(prev => {
      if (prev.length <= 1) return prev;
      const next = [...prev];
      if (i > 0) {
        const prevCap = next[i - 1];
        const appendedContent = (next[i].content || next[i].snippet || '').trim();
        const mergedContent = prevCap.content 
          ? `${prevCap.content}\n\n${appendedContent}` 
          : appendedContent;
        const mergedSnippet = prevCap.snippet || mergedContent.slice(0, 500);
        next[i - 1] = {
          ...prevCap,
          content: mergedContent,
          snippet: mergedSnippet
        };
        next.splice(i, 1);
      } else {
        const nextCap = next[1];
        const prependedContent = (next[0].content || next[0].snippet || '').trim();
        const mergedContent = nextCap.content 
          ? `${prependedContent}\n\n${nextCap.content}` 
          : prependedContent;
        const mergedSnippet = next[0].snippet || mergedContent.slice(0, 500);
        next[1] = {
          ...nextCap,
          content: mergedContent,
          snippet: mergedSnippet
        };
        next.splice(0, 1);
      }
      return next;
    });
    showToast("Marcação excluída. Conteúdo integrado ao capítulo anterior.");
  };
  // Como no Player: a página de edição fica na cor da capa, e muda junto quando a capa ou a cor escolhida muda
  const corCapa = useCoverColor(editBookCover || undefined, editBookTitle || editingBook?.title, editBookAuthor || editingBook?.author, editBookCover ? undefined : editCoverColor || undefined);
  return (() => {
    const getLangFamily = (langStr: string) => {
      const s = (langStr || '').toLowerCase().trim();
      if (s.includes('portug') || s.startsWith('pt')) return 'pt';
      if (s.includes('ingl') || s.includes('engl') || s.startsWith('en')) return 'en';
      if (s.includes('espan') || s.includes('españ') || s.includes('span') || s.startsWith('es')) return 'es';
      if (s.includes('franc') || s.startsWith('fr')) return 'fr';
      if (s.includes('alem') || s.includes('deu') || s.startsWith('de')) return 'de';
      if (s.includes('ital') || s.startsWith('it')) return 'it';
      if (s.includes('arab') || s.startsWith('ar')) return 'ar';
      return s;
    };

    // Tradução faz sentido quando o livro não está no idioma da voz padrão; com ela, as vozes são as do idioma da voz padrão
    const bookLang = languageCode(editBookLanguage);
    const canTranslate = bookLang !== voiceLang(defaultVoice);
    const narrLang = editBookRequiresTranslation && canTranslate ? voiceLang(defaultVoice) : bookLang;
    const voiceOptions = voicesFor(narrLang);
    // Se a voz escolhida não é do idioma narrado (mudou o idioma ou a tradução), passa para uma voz desse idioma
    useEffect(() => {
      if (!voiceOptions.some(v => v.code === editBookVoice)) {
        setEditBookVoice(voiceOptions.some(v => v.code === defaultVoice) ? defaultVoice : voiceOptions[0].code);
      }
    }, [narrLang]);

    const selectedVoiceObj = availableVoices.find(v => v.code === editBookVoice);
    const selectedVoiceName = selectedVoiceObj
      ? (selectedVoiceObj.label.split(' - ')[1]?.split(' (')[0] ? `${selectedVoiceObj.label.split(' - ')[1].split(' (')[0]} Neural` : selectedVoiceObj.label)
      : 'Francisca Neural';

    return (
    <CoverPageTint color={corCapa}>
    <motion.div
      key="screen-edit-audiobook"
      variants={transicaoConteudo}
      initial="escondido"
      animate="visivel"
      exit="saindo"
      className="w-full flex flex-col gap-8 pb-24 pt-2"
    >
      <div className="flex flex-col md:flex-row items-center md:items-start gap-8 w-full">
        {/* Coluna Esquerda: Capa & Paleta de Cores Genéricas */}
        <div className="flex flex-col items-center shrink-0">
          <div className="relative shrink-0 rounded-3xl overflow-hidden shadow-2xl w-[175px] h-[280px] aspect-[1/1.6] group">
            <img 
              src={editBookCover || getGenericBookCover(editBookTitle || editingBook?.title || 'Desconhecido', editBookAuthor || editingBook?.author || 'Desconhecido', editCoverColor)} 
              onError={(e) => {
                const fallback = getGenericBookCover(editBookTitle || editingBook?.title || 'Desconhecido', editBookAuthor || editingBook?.author || 'Desconhecido', editCoverColor);
                if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
              }}
              alt={editBookTitle || editingBook?.title || 'Desconhecido'} 
              className="w-full h-full object-cover rounded-3xl transition-all aspect-[1/1.6]"
            />
            <div className="absolute inset-0 rounded-[inherit] bg-black/55 opacity-100 transition-opacity flex flex-col items-center justify-center gap-2.5 p-4 text-center backdrop-blur-xs">
              {Boolean(editBookCover) && (
                <motion.button 
                  type="button"
                  onClick={() => setEditBookCover(undefined)}
                  className="px-4 py-2 rounded-full bg-card/85 backdrop-blur-3xl text-red-400 shadow-xl flex items-center gap-2 text-xs font-semibold hover:bg-red-500/20 hover:text-red-300 transition-all cursor-pointer"
                >
                  <Trash2 size={14} />
                  <span>Remover capa</span>
                </motion.button>
              )}
              <motion.label
                className="px-4 py-2 rounded-full bg-card/85 backdrop-blur-3xl shadow-xl flex items-center gap-2 text-xs font-semibold text-white hover:bg-[var(--hover-fill)] transition-all cursor-pointer"
                title="Escolher capa do computador"
              >
                <Upload size={14} />
                <span>Alterar capa</span>
                <input 
                  ref={editBookCoverInputRef}
                  type="file" 
                  accept="image/*" 
                  className="hidden" 
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = (event) => {
                        if (typeof event.target?.result === 'string') {
                          setEditBookCover(event.target.result);
                        }
                      };
                      reader.readAsDataURL(file);
                    }
                    e.target.value = '';
                  }}
                />
              </motion.label>
            </div>
          </div>

          {/* Seletor de cores da capa genérica (quando não há imagem customizada) */}
          {!editBookCover && (
            <div className="mt-3.5 flex flex-col items-center gap-2 w-[175px]">
              <span className="text-xs font-semibold text-[var(--text-muted)]">
                Cor da capa
              </span>
              <div className="grid grid-cols-6 gap-x-3 gap-y-3.5 justify-items-center px-2.5 py-3 rounded-2xl bg-[var(--ios-fill)] backdrop-blur-md shadow-sm w-full">
                {COVER_COLOR_PICKER.map(c => {
                  const isSelected = editCoverColor.toLowerCase() === c.hex.toLowerCase();
                  return (
                    <button
                      key={c.id}
                      type="button"
                      title={c.name}
                      onClick={() => setEditCoverColor(c.hex)}
                      style={{ backgroundColor: c.hex }}
                      className={`w-3.5 h-3.5 rounded-full flex items-center justify-center transition-all duration-150 cursor-pointer ${
                                isSelected 
                                  ? 'ring-2 ring-winblue ring-offset-[1.5px] ring-offset-black/50' 
                                  : 'opacity-85 hover:opacity-100'
                              }`}
                    >
                      {isSelected && (
                        <Check size={9} strokeWidth={3.5} className="text-winblue drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] shrink-0 pointer-events-none" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Coluna Direita: Inputs dos Metadados Principais */}
        <div className="flex flex-col space-y-4 flex-1 w-full">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-[var(--text-muted)] flex items-center gap-1.5">
                <span>Título</span>
                {!editBookTitle.trim() && (
                  <motion.span 
                    animate={{ scale: [1, 1.15, 1], opacity: [0.8, 1, 0.8] }}
                    transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
                    className="text-[10px] text-red-500 font-bold inline-block"
                  >
                    * Obrigatório
                  </motion.span>
                )}
              </label>
            </div>
            <motion.div
              animate={!editBookTitle.trim() ? { 
                scale: [1, 1.02, 1], 
                borderColor: ['rgba(239, 68, 68, 0.45)', 'rgba(239, 68, 68, 0.95)', 'rgba(239, 68, 68, 0.45)'],
                boxShadow: ['0 0 0px rgba(239, 68, 68, 0)', '0 0 16px rgba(239, 68, 68, 0.35)', '0 0 0px rgba(239, 68, 68, 0)']
              } : { scale: 1 }}
              transition={!editBookTitle.trim() ? { repeat: Infinity, duration: 1.5, ease: "easeInOut" } : { duration: 0.2 }}
              className={`w-full rounded-full transition-all ${!editBookTitle.trim() ? 'border border-red-500/80 bg-red-500/5' : ' bg-[var(--ios-fill)]'}`}
            >
              <input 
                type="text"
                value={editBookTitle}
                onChange={(e) => setEditBookTitle(e.target.value)}
                className="w-full h-11 px-5 rounded-full bg-transparent text-[var(--text-main)] text-sm font-semibold shadow-sm backdrop-blur-3xl focus:outline-none focus:bg-winblue/15 transition-all"
                placeholder="Título (Obrigatório)"
              />
            </motion.div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-[var(--text-muted)] flex items-center gap-1.5">
                <span>Canal</span>
                {!editBookAuthor.trim() && (
                  <motion.span 
                    animate={{ scale: [1, 1.15, 1], opacity: [0.8, 1, 0.8] }}
                    transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
                    className="text-[10px] text-red-500 font-bold inline-block"
                  >
                    * Obrigatório
                  </motion.span>
                )}
              </label>
            </div>
            <motion.div
              animate={!editBookAuthor.trim() ? { 
                scale: [1, 1.02, 1], 
                borderColor: ['rgba(239, 68, 68, 0.45)', 'rgba(239, 68, 68, 0.95)', 'rgba(239, 68, 68, 0.45)'],
                boxShadow: ['0 0 0px rgba(239, 68, 68, 0)', '0 0 16px rgba(239, 68, 68, 0.35)', '0 0 0px rgba(239, 68, 68, 0)']
              } : { scale: 1 }}
              transition={!editBookAuthor.trim() ? { repeat: Infinity, duration: 1.5, ease: "easeInOut" } : { duration: 0.2 }}
              className={`w-full rounded-full transition-all ${!editBookAuthor.trim() ? 'border border-red-500/80 bg-red-500/5' : ' bg-[var(--ios-fill)]'}`}
            >
              <input 
                type="text"
                value={editBookAuthor}
                onChange={(e) => setEditBookAuthor(e.target.value)}
                className="w-full h-11 px-5 rounded-full bg-transparent text-[var(--text-main)] text-sm font-semibold shadow-sm backdrop-blur-3xl focus:outline-none focus:bg-winblue/15 transition-all"
                placeholder="Nome do canal ou do artista"
              />
            </motion.div>
          </div>

          <div>
            <label className="text-xs font-semibold text-[var(--text-muted)] block mb-1.5">
              Gênero / Categoria
            </label>
            <input 
              type="text"
              value={editBookCategory}
              onChange={(e) => setEditBookCategory(e.target.value)}
              className="w-full h-11 px-5 rounded-full bg-[var(--ios-fill)] text-[var(--text-main)] text-sm font-semibold shadow-sm backdrop-blur-3xl focus:outline-none focus:bg-winblue/15 transition-all"
              placeholder="Gêneros, separados por vírgula (ex: Música, Tutorial)"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {(todosGeneros ? GENRES : GENRES.slice(0, 10)).map(o => o.value).map(g => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setEditBookCategory(toggleGenre(editBookCategory, g))}
                  className={`text-[10px] font-medium px-2.5 py-1 rounded-full transition-all cursor-pointer ${splitGenres(editBookCategory).some(x => x.toLowerCase() === g.toLowerCase()) ? 'bg-winblue/15 text-winblue' : 'bg-[var(--ios-fill)] text-[var(--text-muted)] hover:bg-[var(--hover-fill)] hover:text-white'}`}
                >
                  {g}
                </button>
              ))}
              <button type="button" onClick={() => setTodosGeneros(v => !v)} className="text-[10px] font-medium px-2.5 py-1 rounded-full bg-[var(--ios-fill)] hover:bg-[var(--hover-fill)] text-winblue transition-all cursor-pointer">
                {todosGeneros ? 'Ver menos' : `Ver todos (${GENRES.length})`}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-[var(--text-muted)] block mb-1.5">
                Subgênero
              </label>
              <input 
                type="text"
                value={editBookSubgenre}
                onChange={(e) => setEditBookSubgenre(e.target.value)}
                className="w-full h-11 px-5 rounded-full bg-[var(--ios-fill)] text-[var(--text-main)] text-sm font-semibold shadow-sm backdrop-blur-3xl focus:outline-none focus:bg-winblue/15 transition-all"
                placeholder="Subgêneros, separados por vírgula (ex: Lo-fi, Culinária)"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {(todosSubgeneros ? SUBGENRES : SUBGENRES.slice(0, 10)).map(o => o.value).map(sg => (
                  <button
                    key={sg}
                    type="button"
                    onClick={() => setEditBookSubgenre(toggleGenre(editBookSubgenre, sg))}
                    className={`text-[10px] font-medium px-2.5 py-1 rounded-full transition-all cursor-pointer ${splitGenres(editBookSubgenre).some(x => x.toLowerCase() === sg.toLowerCase()) ? 'bg-winblue/15 text-winblue' : 'bg-[var(--ios-fill)] text-[var(--text-muted)] hover:bg-[var(--hover-fill)] hover:text-white'}`}
                  >
                    {sg}
                  </button>
                ))}
                <button type="button" onClick={() => setTodosSubgeneros(v => !v)} className="text-[10px] font-medium px-2.5 py-1 rounded-full bg-[var(--ios-fill)] hover:bg-[var(--hover-fill)] text-winblue transition-all cursor-pointer">
                  {todosSubgeneros ? 'Ver menos' : `Ver todos (${SUBGENRES.length})`}
                </button>
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-[var(--text-muted)] block mb-1.5">
                Ano de Publicação
              </label>
              <input 
                type="text"
                value={editBookYear}
                onChange={(e) => setEditBookYear(e.target.value)}
                className="w-full h-11 px-5 rounded-full bg-[var(--ios-fill)] text-[var(--text-main)] text-sm font-semibold shadow-sm backdrop-blur-3xl focus:outline-none focus:bg-winblue/15 transition-all"
                placeholder="Ano (ex: 2024)"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {['2026', '2025', '2024', '2023', '2020', '2010', '2000', '2020s', 'Clipe'].map(yr => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setEditBookYear(yr)}
                    className="text-[10px] font-medium px-2.5 py-1 rounded-full bg-[var(--ios-fill)] hover:bg-[var(--hover-fill)] hover:text-white text-[var(--text-muted)] transition-all cursor-pointer"
                  >
                    {yr}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-[var(--text-muted)] block mb-1.5">
                Artista
              </label>
              <input 
                type="text"
                value={editBookNarrator}
                onChange={(e) => setEditBookNarrator(e.target.value)}
                className="w-full h-11 px-5 rounded-full bg-[var(--ios-fill)] text-[var(--text-main)] text-sm font-semibold shadow-sm backdrop-blur-3xl focus:outline-none focus:bg-winblue/15 transition-all"
                placeholder="Nome do artista (para músicas)"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[

                  ...(editBookAuthor?.trim() ? [editBookAuthor.trim()] : []),

                ].map(nr => (
                  <button
                    key={nr}
                    type="button"
                    onClick={() => setEditBookNarrator(nr)}
                    className="text-[10px] font-medium px-2.5 py-1 rounded-full bg-[var(--ios-fill)] hover:bg-[var(--hover-fill)] hover:text-white text-[var(--text-muted)] transition-all cursor-pointer"
                  >
                    {nr}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-[var(--text-muted)] block mb-1.5">
                Idioma
              </label>
              <input 
                type="text"
                value={editBookLanguage}
                onChange={(e) => setEditBookLanguage(e.target.value)}
                className="w-full h-11 px-5 rounded-full bg-[var(--ios-fill)] text-[var(--text-main)] text-sm font-semibold shadow-sm backdrop-blur-3xl focus:outline-none focus:bg-winblue/15 transition-all"
                placeholder="Idioma"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[
                  { val: 'Português (Brasil)', label: '🇧🇷 Brasil' },
                  { val: 'Português (Portugal)', label: '🇵🇹 Portugal' },
                  { val: 'Inglês', label: '🇺🇸 Inglês' },
                  { val: 'Espanhol', label: '🇪🇸 Espanhol' },
                  { val: 'Francês', label: '🇫🇷 Francês' },
                  { val: 'Alemão', label: '🇩🇪 Alemão' },
                  { val: 'Italiano', label: '🇮🇹 Italiano' },
                  { val: 'Russo', label: '🇷🇺 Russo' },
                  { val: 'Árabe', label: '🇸🇦 Árabe' }
                ].map(l => (
                  <button
                    key={l.val}
                    type="button"
                    onClick={() => setEditBookLanguage(l.val)}
                    className="text-[10px] font-medium px-2.5 py-1 rounded-full bg-[var(--ios-fill)] hover:bg-[var(--hover-fill)] hover:text-white text-[var(--text-muted)] transition-all cursor-pointer"
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* O que fazer (ações do BookStudio): as mesmas tags do card, e os metadados extras dos e-books */}
      {isPendingConversion && !narrar && editFile && (
        <div className="w-full flex flex-col gap-4 pt-2">
          <h2 className="text-xl font-bold text-[var(--text-main)]">O que fazer</h2>
          <div className="flex items-center gap-2 flex-wrap">
            <StudioTags file={editFile} onUpdateFile={(patch) => updateFile(editFile.id, patch)} activeSettingSelector={activeSettingSelector} setActiveSettingSelector={setActiveSettingSelector} />
          </div>
          {editFile.kind !== 'audio' && (acaoEdit === 'metadata' || acaoEdit === 'translate' || acaoEdit === 'convert-ebook') && (
            <div className="grid grid-cols-2 gap-4">
              {([['series', 'Série', 'Nome da série'], ['seriesIndex', 'Número na série', 'Ex.: 2'], ['publisher', 'Editora', 'Editora'], ['isbn', 'ISBN', '978...']] as const).map(([campo, rotulo, ph]) => (
                <div key={campo}>
                  <label className="text-xs font-semibold text-[var(--text-muted)] block mb-1.5">{rotulo}</label>
                  <input type="text" value={(extras as any)[campo] || ''} placeholder={ph} onChange={(e) => setExtra(campo, e.target.value)}
                    className="w-full h-11 px-5 rounded-full bg-[var(--ios-fill)] text-[var(--text-main)] text-sm font-semibold shadow-sm backdrop-blur-3xl focus:outline-none focus:bg-winblue/15 transition-all" />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Opções de conversão: só para e-books que ainda vão ser narrados (não para audiobooks prontos) */}
      {narrar && (<>
      {/* OPÇÕES COMPLETAS DE SÍNTESE, VOZ & FORMATO */}
      <div className="w-full flex flex-col gap-5 pt-2">
        <h2 className="text-xl font-bold text-[var(--text-main)]">
          Opções de Síntese e Formato
        </h2>

        {/* Seletor de Voz Neural */}
        <div className="w-full">
          <div className="mb-2">
            <label className="text-xs font-semibold text-[var(--text-muted)] block">
              Voz neural para narração
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {voiceOptions.map((v) => {
              const isSelected = editBookVoice === v.code;
              return (
                <div
                  key={v.code}
                  onClick={() => setEditBookVoice(v.code)}
                  className={`p-3 px-4 rounded-3xl transition-all flex items-center justify-between cursor-pointer select-none ${
                            isSelected
                              ? 'bg-winblue/15 text-winblue'
                              : 'bg-[var(--ios-fill)] text-[var(--text-main)] hover:bg-[var(--hover-fill)]'
                          }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 pr-2">
                    {isSelected && (
                      <Check size={14} strokeWidth={3} className="text-winblue shrink-0" />
                    )}
                    <span className="text-lg shrink-0">{v.flag}</span>
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-bold truncate">{v.label.split(' - ')[1] || v.label}</span>
                      <span className="text-[10px] text-[var(--text-muted)] truncate">{v.label.split(' - ')[0] || ''}</span>
                    </div>
                  </div>
                  {hasSample(v.code) && <VoiceSampleButton code={v.code} size="md" alwaysVisible />}
                </div>
              );
            })}
          </div>
        </div>

        {/* Estrutura dos Arquivos Gerados */}
        <div className="w-full">
          <label className="text-xs font-semibold text-[var(--text-muted)] block mb-2">
            Formato e estrutura dos arquivos de saída
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {AUDIO_FORMATS.map(f => {
              const selected = editBookFileType === f.value;
              return (
                <div
                  key={f.value}
                  onClick={() => setEditBookFileType(f.value)}
                  className={`p-4 rounded-3xl transition-all cursor-pointer flex items-start gap-3.5 ${
                    selected
                      ? 'bg-winblue/15 text-winblue'
                      : 'bg-[var(--ios-fill)] text-[var(--text-main)] hover:bg-[var(--hover-fill)]'
                  }`}
                >
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${selected ? 'bg-winblue/15 text-winblue' : 'bg-black/5 dark:bg-white/10 text-[var(--text-main)]'}`}>
                    {audioFormatIcon(f.value, 18)}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold">{f.label}</span>
                      {selected && <Check size={16} className="text-winblue" />}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] mt-1">{f.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Switches: Texto Sincronizado e Tradução com Design de Ajustes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div 
            onClick={() => setEditBookGenerateSyncText(prev => !prev)}
            className="p-4 sm:p-5 rounded-3xl bg-[var(--ios-fill)] flex items-center justify-between cursor-pointer transition-all"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-winblue/10 text-winblue flex items-center justify-center shrink-0">
                <FileText size={18} />
              </div>
              <div>
                <span className="text-xs font-bold text-[var(--text-main)] block">Gerar texto sincronizado</span>
                <span className="text-[11px] text-[var(--text-muted)]">Destaca o texto enquanto o livro é narrado</span>
              </div>
            </div>
            <SettingToggle
              checked={editBookGenerateSyncText}
              onChange={(val) => setEditBookGenerateSyncText(val)}
              enabledLabel="Ativado"
              disabledLabel="Desativado"
            />
          </div>

          <div 
            onClick={() => {
              if (canTranslate) {
                setEditBookRequiresTranslation(prev => !prev);
              }
            }}
            className={`p-4 sm:p-5 rounded-3xl bg-[var(--ios-fill)] flex items-center justify-between transition-all ${
                      canTranslate 
                        ? ' cursor-pointer' 
                        : 'opacity-50 cursor-not-allowed select-none'
                    }`}
          >
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${canTranslate ? 'bg-amber-500/10 text-amber-500' : 'bg-black/5 dark:bg-white/10 text-[var(--text-muted)]'}`}>
                <RiTranslateAi2 size={18} />
              </div>
              <div>
                <span className="text-xs font-bold text-[var(--text-main)] block">Traduzir obra com IA</span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {canTranslate 
                    ? 'Traduz automaticamente antes de gerar áudio' 
                    : 'Desativado: o idioma da obra já corresponde ao da voz'}
                </span>
              </div>
            </div>
            <SettingToggle
              checked={canTranslate && editBookRequiresTranslation}
              onChange={(val) => {
                if (canTranslate) setEditBookRequiresTranslation(val);
              }}
              disabled={!canTranslate}
              enabledLabel="Ativado"
              disabledLabel="Desativado"
            />
          </div>
        </div>
      </div>
      </>)}

      {/* Texto do Audiobook / Arquivo (também editável em audiobooks já gerados) */}
      {((!isPendingConversion && editingBook?.kind !== 'ebook') || narrar) && (
      <div className="w-full pt-2">
        <label className="text-xl font-bold text-[var(--text-main)] block mb-3">
          Texto da Obra / Transcrição
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <div 
            title={editBookHasTranscript ? (editBookTranscriptFileName || 'Texto nos metadados') : 'Texto não anexado'}
            className="h-9 px-4 rounded-full bg-[var(--ios-fill)] backdrop-blur-3xl shadow-sm text-xs font-medium text-winblue flex items-center max-w-[280px] md:max-w-md truncate select-all"
          >
            <span className="truncate">
              {editBookHasTranscript ? (editBookTranscriptFileName || 'Texto nos metadados') : 'Nenhum texto anexado'}
            </span>
          </div>

          <input
            ref={editBookTranscriptInputRef}
            type="file"
            accept=".epub,.json,.xml,.smil,.smi,.ts,.vtt,.srt,.lrc,.txt"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                setEditBookHasTranscript(true);
                setEditBookTranscriptFileName(file.name);
                showToast(`Texto anexado: ${file.name}`);
              }
              e.target.value = '';
            }}
          />

          {editBookHasTranscript ? (
            <>
              <motion.button
                type="button"
                onClick={() => {
                  setEditBookHasTranscript(false);
                  setEditBookTranscriptFileName(undefined);
                  showToast("Texto removido");
                }}
                data-hover-grow className="h-9 px-4 rounded-full bg-[var(--ios-fill)] shadow-sm hover:bg-red-500/20 text-red-500 font-semibold text-xs transition-all shrink-0 flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 size={14} />
                <span>Remover texto</span>
              </motion.button>

              <motion.button
                type="button"
                onClick={() => editBookTranscriptInputRef.current?.click()}
                data-hover-grow className="h-9 px-4 rounded-full bg-[var(--ios-fill)] backdrop-blur-3xl shadow-sm text-[var(--text-main)] hover:bg-[var(--hover-fill)] font-semibold text-xs transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Upload size={14} />
                <span>Alterar texto</span>
              </motion.button>
            </>
          ) : (
            <motion.button
              type="button"
              onClick={() => editBookTranscriptInputRef.current?.click()}
              data-hover-grow className="h-9 px-4 rounded-full bg-[var(--ios-fill)] backdrop-blur-3xl shadow-sm text-[var(--text-main)] hover:bg-[var(--hover-fill)] font-semibold text-xs transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Upload size={14} />
              <span>Carregar texto</span>
            </motion.button>
          )}
        </div>
      </div>

      )}

      {/* Sinopse do Audiobook */}
      <div className="w-full pt-2">
        <label className="text-xl font-bold text-[var(--text-main)] block mb-4">
          Sinopse
        </label>
        <div className="relative w-full">
          <textarea 
            value={editBookDescription}
            onChange={(e) => setEditBookDescription(e.target.value.slice(0, 2000))}
            maxLength={2000}
            rows={8}
            className="w-full h-[232px] p-5 pb-7 rounded-3xl bg-[var(--ios-fill)] text-[var(--text-main)] text-sm leading-relaxed shadow-sm backdrop-blur-3xl focus:outline-none focus:bg-winblue/15 transition-all resize-none custom-scrollbar"
            placeholder="Sinopse da obra"
          />
          <span className="absolute bottom-2.5 right-3.5 text-[10px] text-[var(--text-muted)] pointer-events-none select-none">
            {editBookDescription.length}/2000
          </span>
        </div>
      </div>

      {narrar && (<>
      {/* Dicionário de Pronúncia Personalizada (Pronunciation Map) */}
      <div className="w-full pt-2">
        <div className="mb-4">
          <h2 className="text-xl font-bold text-[var(--text-main)]">
            Dicionário de Pronúncia Personalizada
          </h2>
        </div>

        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <input
              type="text"
              value={pronOrigInput}
              onChange={(e) => setPronOrigInput(e.target.value)}
              placeholder="Palavra ou termo no texto (ex: Nietzsche)"
              className="flex-1 w-full h-10 px-4 rounded-full bg-[var(--ios-fill)] text-[var(--text-main)] text-sm font-medium shadow-sm backdrop-blur-3xl focus:outline-none focus:bg-winblue/15 transition-all placeholder:text-[var(--text-muted)]/70"
            />
            <input
              type="text"
              value={pronRepInput}
              onChange={(e) => setPronRepInput(e.target.value)}
              placeholder="Pronúncia fonética para a IA (ex: Nitche)"
              className="flex-1 w-full h-10 px-4 rounded-full bg-[var(--ios-fill)] text-[var(--text-main)] text-sm font-medium shadow-sm backdrop-blur-3xl focus:outline-none focus:bg-winblue/15 transition-all placeholder:text-[var(--text-muted)]/70"
            />
            <motion.button
              type="button"
              onClick={() => {
                const orig = pronOrigInput.trim();
                const rep = pronRepInput.trim();
                if (!orig || !rep) {
                  showToast("Digite o termo original e a pronúncia desejada.");
                  return;
                }
                setEditBookPronunciationMap(prev => {
                  const filtered = prev.filter(p => p.original.toLowerCase() !== orig.toLowerCase());
                  return [...filtered, { original: orig, replacement: rep }];
                });
                setPronOrigInput('');
                setPronRepInput('');
                showToast(`Regra adicionada: "${orig}" → "${rep}"`);
              }}
              data-hover-grow className="w-full sm:w-auto h-10 px-5 rounded-full bg-[var(--ios-fill)] backdrop-blur-3xl hover:bg-[var(--hover-fill)] text-[var(--text-main)] shadow-md flex items-center justify-center gap-1.5 text-xs font-bold transition-all shrink-0 cursor-pointer"
            >
              <Plus size={14} />
              <span>Adicionar regra</span>
            </motion.button>
          </div>

          {editBookPronunciationMap.length > 0 && (
            <div className="pt-2">
              <div className="mb-2.5">
                <h3 className="text-sm font-bold text-[var(--text-main)]">
                  Pronúncias adicionadas
                </h3>
              </div>

              <div 
                ref={pronTagsScrollRef}
                onMouseDown={handlePronMouseDown}
                onMouseLeave={handlePronMouseLeaveOrUp}
                onMouseUp={handlePronMouseLeaveOrUp}
                onMouseMove={handlePronMouseMove}
                className="flex items-center gap-2 overflow-x-auto py-1 px-0.5 no-scrollbar w-full min-w-0 scroll-smooth cursor-grab active:cursor-grabbing select-none"
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              >
                {editBookPronunciationMap.map((item, idx) => (
                  <div
                    key={`${item.original}-${idx}`}
                    className="h-8 pl-3.5 pr-2 rounded-full bg-[var(--ios-fill)] flex items-center gap-2 text-xs font-semibold text-[var(--text-main)] shrink-0 shadow-xs"
                  >
                    <span>{item.original}</span>
                    <span className="text-[var(--text-muted)] font-normal">→</span>
                    <span className="text-winblue font-bold">{item.replacement}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditBookPronunciationMap(prev => prev.filter((_, i) => i !== idx));
                        showToast(`Regra removida: "${item.original}"`);
                      }}
                      className="w-5 h-5 rounded-full hover:bg-black/10 dark:hover:bg-[var(--hover-fill)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 transition-colors ml-0.5 cursor-pointer"
                      title="Remover regra"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      </>)}

      {(narrar || editandoAudio) && (<>
      {/* Editar capítulos */}
      <div className="w-full pt-2">
        <div className="mb-4">
          <h2 className="text-xl font-bold text-[var(--text-main)]">
            Editar capítulos
          </h2>
        </div>
        <div className="flex flex-col space-y-1">
          {editBookChapters.map((cap, i) => {
            const capContent = (cap.content || cap.snippet || '').trim();
            const wordCount = capContent ? capContent.split(/\s+/).length : 0;
            const isLongChapter = !editandoAudio && (wordCount > 6000 || capContent.length > 35000);

            return (
              <React.Fragment key={cap.id || `cap-${i}`}>
                <div 
                  className="flex items-center justify-between py-2 px-4 sm:px-5 rounded-full bg-card/40 mb-1.5 transition-all"
                >
                  <div className="flex items-center gap-3.5 flex-1 w-full">
                    <span className="w-6 text-center text-xs text-[var(--text-muted)] shrink-0 font-medium">
                      {i + 1}
                    </span>
                    <input 
                      type="text"
                      value={cap.title}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditBookChapters(prev => {
                          const next = [...prev];
                          if (next[i]) next[i] = { ...next[i], title: val };
                          return next;
                        });
                      }}
                      className="h-10 px-4 rounded-full bg-[var(--ios-fill)] text-[var(--text-main)] text-sm font-medium shadow-sm backdrop-blur-3xl focus:outline-none focus:bg-winblue/15 transition-all flex-1"
                      placeholder={`Capítulo ${i + 1}`}
                    />
                  </div>
                  <div className="flex items-center gap-2.5 ml-3 shrink-0">
                    {/* Audiobook: duração e ouvir o começo do capítulo */}
                    {editandoAudio && (<>
                      <span className="text-xs text-[var(--text-muted)] tabular-nums">{tempo(cap.duration)}</span>
                      {audioDaEdicao && (() => {
                        const tocando = playingSnippet?.path === audioDaEdicao && (playingSnippet?.start || 0) === (cap.start || 0);
                        return (
                          <motion.button type="button" data-hover-grow onClick={(e) => { e.stopPropagation(); void toggleSnippet(audioDaEdicao, cap.start || 0); }}
                            className="w-7 h-7 rounded-full bg-[var(--ios-fill)] text-[var(--text-main)] hover:bg-[var(--hover-fill)] transition-all cursor-pointer shadow-sm flex items-center justify-center shrink-0 [&_svg]:text-inherit"
                            title={tocando ? 'Parar o trecho' : 'Ouvir o começo do capítulo'}>
                            {tocando ? <Pause size={12} /> : <Play size={12} className="translate-x-[1px]" />}
                          </motion.button>
                        );
                      })()}
                    </>)}
                    {/* Ícone de texto para pré-visualização de trecho do capítulo */}
                    {!editandoAudio && (
                    <motion.button data-popup-trigger
                      type="button"
                      animate={previewChapterAnchor && (previewChapter?.id ? previewChapter.id === cap.id : previewChapter?.title === cap.title) ? { scale: 1.22, opacity: 0, pointerEvents: 'none' } : { scale: 1, opacity: 1, pointerEvents: 'auto' }}
                      transition={{ type: "spring", stiffness: 500, damping: 30 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreviewChapterAnchor(e.currentTarget);
                        setPreviewChapter(cap);
                      }}
                      className="w-7 h-7 rounded-full bg-[var(--ios-fill)] text-[var(--text-main)] hover:text-white hover:bg-[var(--hover-fill)] transition-all cursor-pointer shadow-sm flex items-center justify-center shrink-0 [&_svg]:text-inherit"
                      title="Ler trecho do capítulo"
                    >
                      <FileText size={13} />
                    </motion.button>
                    )}

                    {/* Excluir marcação de capítulo (une conteúdo ao capítulo anterior) - Oculto se for o único capítulo */}
                    {editBookChapters.length > 1 && (
                      <motion.button data-popup-trigger
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmRemoveChapter({ index: i, anchor: e.currentTarget });
                        }}
                        className="w-7 h-7 rounded-full bg-[var(--ios-fill)] shadow-sm flex items-center justify-center text-red-500 hover:bg-red-500/15 transition-all cursor-pointer shrink-0"
                        title="Excluir marcação de capítulo (unir ao anterior)"
                      >
                        <Trash2 size={13} />
                      </motion.button>
                    )}
                  </div>
                </div>

                {/* Banner inteligente para divisão de capítulos longos (> 6.000 palavras / 45 min) */}
                {isLongChapter && (
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 pl-5 pr-2 py-1.5 mb-2 ml-4 sm:ml-9 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">Capítulo extenso (~{wordCount.toLocaleString()} palavras / ~45+ min).</span>
                      <span className="text-[var(--text-muted)] hidden md:inline">Dividir em partes menores garante síntese 100% estável.</span>
                    </div>
                    <motion.button
                      type="button"
                      onClick={() => handleSplitLongChapter(i)}
                      className="h-7 px-3.5 rounded-full bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-200 font-bold text-[11px] flex items-center gap-1.5 transition-all shrink-0 cursor-pointer shadow-sm"
                    >
                      <Scissors size={12} />
                      <span>Dividir automaticamente</span>
                    </motion.button>
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* CONFIRMAR EXCLUSÃO DE MARCAÇÃO: nasce da lixeira do capítulo */}
        <AnimatePresence>
          {confirmRemoveChapter && editBookChapters[confirmRemoveChapter.index] && (() => {
            const { index, anchor } = confirmRemoveChapter;
            const cap = editBookChapters[index];
            const close = () => setConfirmRemoveChapter(null);
            return (
              <AnchoredPopup key="confirm-remove-chapter" anchor={anchor} width={300} estimatedHeight={170} onClose={close}>
                <ConfirmPanel
                  title={editandoAudio ? 'Excluir o capítulo?' : 'Excluir a marcação?'}
                  description={editandoAudio
                    ? (index > 0 ? `O áudio de "${cap.title}" passa a fazer parte do capítulo anterior. Nada do áudio é apagado.` : `O áudio de "${cap.title}" passa a fazer parte do capítulo seguinte. Nada do áudio é apagado.`)
                    : index > 0
                    ? `O texto de "${cap.title}" passa a fazer parte do capítulo anterior. Nada do livro é apagado.`
                    : `O texto de "${cap.title}" passa a fazer parte do capítulo seguinte. Nada do livro é apagado.`}
                  confirmLabel={editandoAudio ? 'Excluir capítulo' : 'Excluir marcação'}
                  onConfirm={() => { close(); removerMarcacao(index); }}
                  onCancel={close}
                />
              </AnchoredPopup>
            );
          })()}
        </AnimatePresence>

        {/* POP-UP MORPHING: PRÉ-VISUALIZAÇÃO DE TRECHO DO CAPÍTULO */}
        {typeof document !== 'undefined' && createPortal(
          <AnimatePresence>
            {previewChapter && previewChapterAnchor && (
              <>
                <div 
                  className="fixed inset-0 z-[9990] cursor-default" 
                  onClick={() => {
                    clearButtonCoverAnchorCache(previewChapterAnchor);
                    setPreviewChapterAnchor(null);
                    setPreviewChapter(null);
                  }} 
                />
                <motion.div
                  key={`chapter-preview-${previewChapter.id || previewChapter.title}`}
                  initial={{ opacity: 0, scale: 0.25 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.25, transition: { duration: 0.12 } }}
                  transition={{
                    opacity: { duration: 0.12, ease: "easeOut" },
                    scale: { type: "spring", stiffness: 540, damping: 36, mass: 0.55 },
                  }}
                  style={getButtonCoverPopupStyle(previewChapterAnchor, 380, 260, 'right')}
                  onClick={(e) => e.stopPropagation()}
                  className="bg-card/95 backdrop-blur-3xl rounded-[24px] shadow-2xl p-4 z-[9999] flex flex-col text-left overflow-hidden text-[var(--text-main)] space-y-3"
                >
                  <div className="flex items-center justify-between pb-0.5">
                    <div className="min-w-0 pr-2">
                      <h4 className="text-sm font-bold text-[var(--text-main)] truncate">{previewChapter.title}</h4>
                    </div>
                  </div>

                  <div className="max-h-56 overflow-y-auto custom-scrollbar p-3 rounded-2xl bg-black/5 dark:bg-white/10 text-xs text-[var(--text-main)]/90 leading-relaxed whitespace-pre-line select-text font-serif">
                    {previewChapter.snippet || previewChapter.content?.slice(0, 1000) || "Nenhum trecho de texto detectado para este capítulo."}
                  </div>

                </motion.div>
              </>
            )}
          </AnimatePresence>,
          document.body
        )}
      </div>
      </>)}
    </motion.div>
    </CoverPageTint>
    );
  })();
}

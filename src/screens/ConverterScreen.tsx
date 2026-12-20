import React, { useEffect, useRef, useState } from 'react';
// ===== Tela: converter =====
import { motion, AnimatePresence, LayoutGroup } from 'motion/react';
import { CheckCircle2, FolderOpen, Headphones, Trash2, Play, Pause, RotateCcw, X } from 'lucide-react';
import { LuUpload } from 'react-icons/lu';
import { ClipboardPaste, Link2 } from 'lucide-react';
import { transicaoConteudo } from '../navigation/transitions';
import { getGenericBookCover, getGenericCoverColor } from '../lib/covers';
import { EbookCardItem } from '../components/cards/EbookCardItem';
import { ConvertingEbookCardItem } from '../components/cards/ConvertingEbookCardItem';
import { actionOf, ACCEPT_ATTR } from '../studio/studio';
import { useApp } from '../app/AppContext';
import { StudioGlow } from '../components/StudioGlow';

// Fundo da área de arrastar: vai do topo da tela até a base, com 16 px de margem nos quatro lados
// (o mesmo recuo do menu lateral). O título e o conteúdo da área ficam por cima.
// A tela começa em (topo do cabeçalho + 60 px) e o conteúdo tem 32 px de margem lateral, daí os recuos.
const DROPZONE_BG_BOX: React.CSSProperties = {
  top: 'calc(16px - var(--app-header-top) - 60px)',
  left: -28,
  right: -28,
};
// Com cards: o brilho sobe e fica no topo, atrás do título e dos botões do cabeçalho, até um pouco abaixo da faixa
// do link e dos arquivos
const BAND_EXTRA = 120;

/** Campo de colar link: colar ou Enter já cria o card. Ao passar o mouse ou clicar, aparece o botão "Colar" */
function LinkField({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const { addLinks, showToast } = useApp();
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const lado = compact ? 36 : 48; // o botão de apagar tem a altura da barra
  const send = (text: string) => { if (!text.trim()) return; addLinks(text); setValue(''); };
  const pasteFromClipboard = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try { const text = await navigator.clipboard.readText(); if (text.trim()) send(text); else showToast('A área de transferência está vazia.'); }
    catch { showToast('Não foi possível ler a área de transferência. Use Ctrl+V no campo.'); }
  };
  return (
    <div className={`flex items-center ${className}`} onClick={(e) => e.stopPropagation()}>
    <div className={`group/link relative flex-1 min-w-0 ${compact ? 'h-9 pl-4 pr-1 gap-2' : 'h-12 pl-5 pr-2 gap-2.5'} flex items-center rounded-full bg-card/75 hover:bg-[var(--hover-fill)] focus-within:bg-winblue/15 text-[var(--text-main)] transition-all backdrop-blur-3xl`}>
      <Link2 size={17} className="text-[var(--text-muted)] group-focus-within/link:text-winblue transition-colors shrink-0" />
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onPaste={(e) => { const text = e.clipboardData.getData('text'); if (/https?:\/\/|www\./i.test(text)) { e.preventDefault(); send(text); } }}
        onKeyDown={(e) => { if (e.key === 'Enter') send(value); else if (e.key === 'Escape') setValue(''); }}
        placeholder="Cole aqui o link do vídeo, da playlist ou do canal"
        className={`flex-1 min-w-0 h-full bg-transparent outline-none ${compact ? 'text-sm' : 'text-[15px]'} text-[var(--text-main)] placeholder:text-[var(--text-muted)]`}
      />
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={pasteFromClipboard}
        title="Colar"
        aria-label="Colar"
        className={`${compact ? 'w-7 h-7' : 'w-8 h-8'} rounded-full bg-card/75 backdrop-blur-3xl shadow-sm text-[var(--text-main)] hover:bg-[var(--hover-fill)] flex items-center justify-center shrink-0 cursor-pointer opacity-0 scale-90 pointer-events-none transition-all duration-200 group-hover/link:opacity-100 group-hover/link:scale-100 group-hover/link:pointer-events-auto group-focus-within/link:opacity-100 group-focus-within/link:scale-100 group-focus-within/link:pointer-events-auto`}
      >
        <ClipboardPaste size={compact ? 14 : 15} />
      </button>
    </div>
      {/* Igual ao da barra de pesquisa: o X surge à direita, fora da barra, e ela encolhe para dar lugar */}
      <AnimatePresence initial={false}>
        {value && (
          <motion.div
            key="apagar-link"
            initial={{ width: 0 }}
            animate={{ width: lado + 10 }}
            exit={{ width: 0 }}
            transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.6 }}
            className="shrink-0 flex justify-end"
          >
            <motion.button
              type="button"
              initial={{ opacity: 0, scale: 0.55, x: -18 }}
              animate={{ opacity: 1, scale: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.55, x: -18 }}
              transition={{ type: 'spring', stiffness: 480, damping: 34, mass: 0.55 }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { setValue(''); inputRef.current?.focus(); }}
              title="Apagar"
              aria-label="Apagar"
              style={{ width: lado, height: lado }}
              className="flex items-center justify-center rounded-full bg-card/75 shadow-xl hover:bg-[var(--hover-fill)] text-[var(--text-main)] transition-colors backdrop-blur-3xl shrink-0 cursor-pointer"
            >
              <X size={compact ? 16 : 18} />
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}


export function ConverterScreen() {
  const { accentColor, resolvedTheme, t, showToast, playingSnippet, toggleSnippet, phase, setPhase, files, setFiles, fileInputRef, coverColorsMap, outputFolder, fileTypeOption, selectedVoice, setSelectedVoice, setShowCancelModal, cancelModalAnchor, setCancelModalAnchor, setEditingCoverFileId, coverFileInputRef, handleOpenMetadataModal, activeSettingSelector, setActiveSettingSelector, handleFileUpload, handleRetryFile, handleContinueWithoutTranslation, handleContinueWithoutText, handleRetryAllFailed, availableVoices, pauseStudio } = useApp();
  // Sem e-books: a área de arrastar ocupa todo o conteúdo, alinhando a base com a do menu lateral (16 px da borda)
  const showDropzone = phase === 0 || (phase === 1 && files.length === 0);
  const [dropHover, setDropHover] = useState(false);
  // Enquanto a luz "cospe" cards na lista, a faixa de adicionar some rapidinho (cardMotion.ts)
  const [cuspindo, setCuspindo] = useState(false);
  useEffect(() => {
    const fn = (e: Event) => setCuspindo(Boolean((e as CustomEvent<boolean>).detail));
    window.addEventListener('cuspindo', fn);
    return () => window.removeEventListener('cuspindo', fn);
  }, []);
  const dropBgRef = useRef<HTMLDivElement>(null);
  // Altura do brilho: a tela toda sem cards; com cards, só a faixa do topo (até a linha do link e dos arquivos)
  const bandRowRef = useRef<HTMLDivElement>(null);
  const [glowH, setGlowH] = useState({ full: typeof window !== 'undefined' ? window.innerHeight - 32 : 800, band: 340 });
  useEffect(() => {
    const measure = () => {
      const bg = dropBgRef.current, row = bandRowRef.current;
      const full = window.innerHeight - 32;
      const band = bg && row ? Math.round(row.getBoundingClientRect().bottom - bg.getBoundingClientRect().top + BAND_EXTRA) : 340;
      setGlowH(g => (g.full === full && (row ? g.band === band : true)) ? g : { full, band: row ? band : g.band });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [showDropzone, files.length > 0]);
  return (
    <motion.div
      key="screen-converter"
      variants={transicaoConteudo}
      initial="escondido"
      animate="visivel"
      exit="saindo"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          const evt = { target: { files: e.dataTransfer.files } } as any;
          handleFileUpload(evt);
        }
      }}
      className={`w-full flex flex-col relative isolate ${showDropzone ? 'min-h-[calc(100dvh-var(--app-header-top)-76px)] -mb-8' : ''}`}
    >
      {/* Fundo das cores do ícone em movimento, atrás do título e da área de arrastar. Ao chegar o primeiro card,
          sobe como fumaça e fica preso no topo, atrás do cabeçalho */}
      <div aria-hidden="true" ref={dropBgRef} className="absolute -z-10 pointer-events-none" style={DROPZONE_BG_BOX}>
        <StudioGlow altura={showDropzone ? glowH.full : glowH.band} alturaCheia={glowH.full} tema={`${resolvedTheme}-${accentColor}`}
          className={`block w-full transition-opacity duration-300 ${dropHover ? 'opacity-100' : 'opacity-85'}`} />
      </div>
      {/* Título Principal */}
      <div className="mb-12 max-md:mb-6">
        <h1 className="text-4xl md:text-5xl font-semibold tracking-tight text-[var(--text-main)]">
          {t.converter}
        </h1>
      </div>

      {/* FASE 0: DROPZONE INICIAL VAZIA */}
      {showDropzone && (
        <motion.div
          key="dropzone-empty"
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -12 }}
          transition={{ type: "spring", stiffness: 500, damping: 35, mass: 0.55 }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files) {
              const evt = { target: { files: e.dataTransfer.files } } as any;
              handleFileUpload(evt);
            }
          }}
          className="relative flex-1 min-h-[280px] p-12 md:p-16 flex flex-col items-center justify-center text-center cursor-pointer group"
          onClick={() => fileInputRef.current?.click()}
          onMouseEnter={() => setDropHover(true)}
          onMouseLeave={() => setDropHover(false)}
        >
          {/* A área não cresce: o ícone e o texto é que dão zoom ao passar o mouse (como nos cards da Ajuda) */}
          <div className="flex flex-col items-center transition-transform duration-500 ease-out group-hover:scale-[1.06]">
            <div className="text-winblue flex items-center justify-center mb-5 transition-transform duration-500 ease-out group-hover:scale-[1.15]">
              <LuUpload size={48} />
            </div>
            <h3 className="text-xl md:text-2xl font-bold text-[var(--text-main)] mb-2.5">
              {t.dragDropText}
            </h3>
            <p className="text-sm text-[var(--text-main)]/75 max-w-md leading-relaxed mb-4">
              {t.dropzoneHint}
            </p>
            <span className="text-xs font-semibold tracking-wide text-winblue">
              {t.dropzoneFormats}
            </span>
            <LinkField className="mt-8 w-[min(36rem,80vw)]" />
          </div>
        </motion.div>
      )}

      {/* Com cards: o link e os arquivos ficam dentro do brilho do topo */}
      {!showDropzone && (
        <motion.div
          ref={bandRowRef}
          data-glow-origin
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 520, damping: 38, delay: 0.04 }}
          className="relative z-10 mt-6 mb-20 max-md:mb-10"
        >
          <div className={`flex items-center justify-center gap-3 ${cuspindo ? 'opacity-0 blur-[4px] scale-[0.94] transition-[opacity,filter,transform] duration-[120ms] ease-in' : 'transition-[opacity,filter,transform] duration-[160ms] ease-out'}`}>
          <LinkField compact className="w-[min(520px,100%)] min-w-0" />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-9 px-4 rounded-full bg-card/75 backdrop-blur-3xl text-[var(--text-main)] hover:bg-[var(--hover-fill)] flex items-center gap-2 text-xs font-semibold transition-all duration-300 shrink-0 cursor-pointer"
          >
            <span className="max-sm:hidden">Arraste ou escolha arquivos</span>
            <LuUpload size={15} />
          </button>
          </div>
        </motion.div>
      )}

      <LayoutGroup id="converter-cards">
      {/* FASE 1: LISTA DE LIVROS CARREGADOS & METADADOS */}
      {phase === 1 && files.length > 0 && (
        <div className="space-y-6">
          <div className="flex flex-col gap-4 w-full">
            <AnimatePresence mode="popLayout">
              {files.map((file, index) => {
                const coverUrl = file.customCover || file.cover || getGenericBookCover(file.title || 'Desconhecido', file.author || 'Desconhecido', file.coverColor);
                const accentColor = file.coverColor || coverColorsMap[file.id] || getGenericCoverColor(undefined, file.filename || file.title || 'Desconhecido');

                return (
                  <EbookCardItem
                    key={file.id}
                    file={file}
                    accentColor={accentColor}
                    resolvedTheme={resolvedTheme}
                    fileTypeOption={fileTypeOption}
                    availableVoices={availableVoices}
                    selectedVoice={selectedVoice}
                    setSelectedVoice={setSelectedVoice}
                    onUpdateFile={(updated) => {
                      setFiles(prev => prev.map(f => f.id === file.id ? { ...f, ...updated } : f));
                    }}
                    onRemoveFile={() => {
                      setFiles(prev => {
                        const next = prev.filter(f => f.id !== file.id);
                        if (next.length === 0) {
                          setTimeout(() => setPhase(0), 130);
                        }
                        return next;
                      });
                    }}
                    onOpenMetadataModal={() => handleOpenMetadataModal(file)}
                    onEditCover={() => {
                      setEditingCoverFileId(file.id);
                      coverFileInputRef.current?.click();
                    }}
                    activeSettingSelector={activeSettingSelector}
                    setActiveSettingSelector={setActiveSettingSelector}
                    showToast={showToast}
                    enterDelay={Math.min(index, 6) * 0.035}
                  />
                );
              })}
            </AnimatePresence>
          </div>
        </div>
      )}

      {/* FASE 2: PROCESSAMENTO E BARRAS DE PROGRESSO (MANTENDO O DESTAQUE INDIVIDUAL REDUZIDO) */}
      {phase === 2 && (() => {
        const convertingFiles = files.filter(f => f.status !== 'idle');
        const pendingFiles = files.filter(f => f.status === 'idle');

        return (
          <div className="space-y-10 w-full">
            {/* Seção 1: Na fila (aparece acima de Processando) */}
            {pendingFiles.length > 0 && (
              <section className="w-full">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xl font-bold text-[var(--text-main)]">
                    Na fila
                  </h3>
                </div>

                <div className="grid grid-cols-1 gap-4 w-full">
                  <AnimatePresence mode="popLayout">
                    {pendingFiles.map((file, index) => {
                      const coverUrl = file.customCover || file.cover || getGenericBookCover(file.title || 'Desconhecido', file.author || 'Desconhecido', file.coverColor);
                      const accentColor = file.coverColor || coverColorsMap[file.id] || getGenericCoverColor(undefined, file.filename || file.title || 'Desconhecido');

                      return (
                        <EbookCardItem
                          key={file.id}
                          file={file}
                          accentColor={accentColor}
                          resolvedTheme={resolvedTheme}
                          fileTypeOption={fileTypeOption}
                          availableVoices={availableVoices}
                          selectedVoice={selectedVoice}
                          setSelectedVoice={setSelectedVoice}
                          onUpdateFile={(updated) => {
                            setFiles(prev => prev.map(f => f.id === file.id ? { ...f, ...updated } : f));
                          }}
                          onRemoveFile={() => {
                            setFiles(prev => {
                              const next = prev.filter(f => f.id !== file.id);
                              if (next.length === 0 && convertingFiles.length === 0) {
                                setTimeout(() => setPhase(0), 130);
                              }
                              return next;
                            });
                          }}
                          onOpenMetadataModal={() => handleOpenMetadataModal(file)}
                          onEditCover={() => {
                            setEditingCoverFileId(file.id);
                            coverFileInputRef.current?.click();
                          }}
                          activeSettingSelector={activeSettingSelector}
                          setActiveSettingSelector={setActiveSettingSelector}
                          showToast={showToast}
                          enterDelay={Math.min(index, 6) * 0.035}
                        />
                      );
                    })}
                  </AnimatePresence>
                </div>
              </section>
            )}

            {/* Seção 2: Processando */}
            {convertingFiles.length > 0 && (
              <section className="w-full">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xl font-bold text-[var(--text-main)]">
                    Processando
                  </h3>

                  <div className="flex items-center gap-2">
                  {/* Algum livro falhou: tentar todos de novo (mesmo visual do "Tentar novamente" do card) */}
                  <AnimatePresence initial={false}>
                    {convertingFiles.some(f => f.status === 'error') && (
                      <motion.button
                        key="retry-all"
                        type="button"
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.85 }}
                        onClick={(e) => { e.stopPropagation(); handleRetryAllFailed(); }}
                        className="h-8 px-3.5 rounded-full bg-card/75 backdrop-blur-3xl text-[var(--text-main)] hover:text-white hover:bg-[var(--hover-fill)] flex items-center gap-1.5 text-xs font-semibold transition-all cursor-pointer shadow-sm [&_svg]:text-inherit"
                        title="Tentar de novo todos os que falharam"
                      >
                        <RotateCcw size={13} />
                        <span>Tentar todos novamente</span>
                      </motion.button>
                    )}
                  </AnimatePresence>
                  <motion.button data-popup-trigger
                    animate={cancelModalAnchor ? { scale: 1.22, opacity: 0, pointerEvents: 'none' } : { scale: 1, opacity: 1, pointerEvents: 'auto' }}
                    transition={{ type: "spring", stiffness: 500, damping: 30 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setCancelModalAnchor(e.currentTarget);
                      setShowCancelModal(true);
                    }}
                    className="h-8 pl-3.5 pr-3 rounded-full bg-card/75 backdrop-blur-3xl shadow-sm hover:bg-red-500/20 text-red-500 text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 [&_svg]:text-inherit"
                    title="Cancelar todas as conversões"
                  >
                    <span>Cancelar todos</span>
                    <X size={13} />
                  </motion.button>
                  </div>
                </div>

                <div className="space-y-4 w-full">
                  <AnimatePresence mode="popLayout" initial={false}>
                    {convertingFiles.map((file) => {
                      const coverUrl = file.customCover || file.cover || getGenericBookCover(file.title || 'Desconhecido', file.author || 'Desconhecido', file.coverColor);
                      const accentColor = file.coverColor || coverColorsMap[file.id] || getGenericCoverColor(undefined, file.filename || file.title || 'Desconhecido');

                      return (
                        <ConvertingEbookCardItem
                          key={file.id}
                          file={file}
                          accentColor={accentColor}
                          resolvedTheme={resolvedTheme}
                          onRetry={handleRetryFile}
                          onSkipTranslation={handleContinueWithoutTranslation}
                          onSkipText={handleContinueWithoutText}
                          onCancel={(triggerEl) => {
                            if (file.status === 'error') {
                              setFiles(prev => prev.filter(f => f.id !== file.id));
                              showToast(`"${file.title}" removido.`);
                            } else if (actionOf(file) !== 'audiobook') {
                              // Ações do BookStudio: pausa só este card (o que já foi feito fica guardado)
                              pauseStudio(file.id);
                            } else {
                              setCancelModalAnchor(triggerEl);
                              setShowCancelModal(true);
                            }
                          }}
                        />
                      );
                    })}
                  </AnimatePresence>
                </div>
              </section>
            )}
          </div>
        );
      })()}

      </LayoutGroup>

      {/* FASE 3: CONCLUSÃO E RESULTADOS */}
      {phase === 3 && (
        <div className="p-8 rounded-3xl bg-card/75 backdrop-blur-3xl shadow-2xl w-full space-y-6 text-center">
          <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-500 mx-auto flex items-center justify-center shadow-lg">
            <CheckCircle2 size={36} />
          </div>
          <div>
            <h3 className="text-2xl font-bold text-[var(--text-main)]">{t.completedSuccess}</h3>
            <p className="text-xs text-[var(--text-muted)] mt-1">Os arquivos gerados já foram salvos na sua pasta de destino configurada.</p>
          </div>

          <div className="space-y-3 text-left">
            {files.map((file) => (
              <div key={file.id} className="p-4 rounded-2xl bg-black/5 dark:bg-white/10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-winblue/15 text-winblue flex items-center justify-center shrink-0">
                    <Headphones size={20} />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-[var(--text-main)] truncate">{file.title}</h4>
                    <p className="text-xs text-[var(--text-muted)] truncate">{file.durationEst} • {file.audioSizeEst}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {file.generatedPaths && file.generatedPaths.length > 0 && (
                    <button data-hover-grow
                      onClick={() => toggleSnippet(file.generatedPaths![0])}
                      className="h-8 px-3.5 rounded-full bg-card/75 backdrop-blur-3xl shadow-sm text-xs font-semibold text-[var(--text-main)] hover:bg-[var(--hover-fill)] flex items-center gap-1.5 transition-all cursor-pointer"
                    >
                      {playingSnippet?.path === file.generatedPaths[0] ? (
                        <>
                          <Pause size={13} className="text-winblue" />
                          <span>{t.stopSnippet}</span>
                        </>
                      ) : (
                        <>
                          <Play size={13} className="text-winblue" />
                          <span>{t.playSnippet}</span>
                        </>
                      )}
                    </button>
                  )}
                  <button data-hover-grow
                    onClick={() => {
                      const target = file.generatedPaths && file.generatedPaths.length > 0 ? file.generatedPaths[0] : outputFolder;
                      fetch('/api/open-folder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: target, isFile: true }) });
                    }}
                    className="h-8 px-3.5 rounded-full bg-card/75 text-winblue text-xs font-semibold hover:bg-winblue/15 shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <FolderOpen size={13} />
                    <span>{t.openFolder}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-4 flex justify-center gap-3">
            <button
              onClick={() => {
                setFiles([]);
                setPhase(0);
              }}
              className="h-11 px-7 rounded-full bg-winblue/20 shadow-xl backdrop-blur-3xl hover:bg-winblue/30 text-winblue text-xs font-bold transition-all cursor-pointer flex items-center gap-2"
            >
              <RotateCcw size={15} />
              <span>{t.newConversion}</span>
            </button>
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPT_ATTR}
        className="hidden"
        onChange={handleFileUpload}
      />
    </motion.div>
  );
}

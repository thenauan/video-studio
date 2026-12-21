// ===== Estado e lógica do app =====
// Tudo o que as telas usam: navegação, preferências, conversão, histórico, gerador de texto e pop-ups.
// As telas leem este objeto com useApp() (app/AppContext.tsx).
import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Wand2, Play, Edit3, FolderOpen, ExternalLink, Download, Feather, Search, Settings as SettingsIcon, Upload, FileText, X, CheckCircle2, Clock, BookOpen, AlertTriangle, RefreshCw, AlertCircle, Trash2, Check, Sparkles, ArrowUpDown, RotateCcw, RotateCw, Code2, Power, Bell, LayoutList } from 'lucide-react';
import { openUpdatePopup, useUpdatePopupAnchor } from './updatePopup';
import { AiStarsIcon } from '../components/AppGlyph';
import { ConfirmItemList, type ConfirmItem } from '../components/ConfirmItemList';
import { RiVoiceAiLine, RiAiGenerateText } from 'react-icons/ri';
import { Howl } from 'howler';
import { useAppNavigation, useBackLayer, getScreenKey } from '../navigation/useAppNavigation';
import { isNavBarFrozen } from '../navigation/transitions';
import { tabBarStore, type NavTab } from '../components/Navigation';
import type { HeaderAction } from '../components/HeaderActionButtons';
import { useIsMobile } from '../components/MobileContextMenu';
import { installTouchMenus } from '../components/touchMenu';
import { installScrollFades } from '../components/scrollFade';
import { setUiLanguage } from '../i18n';
import { applyInterfaceLanguage, AVISO_TRADUCAO_AUTOMATICA } from '../lib/autoTranslate';
import { ACCENT_COLORS, DEFAULT_ACCENT, accentValida } from '../lib/accentColors';
import { HELP_TOPICS } from '../data/helpTopics';
import { isAudioFormat, audioFormatFromPath, type AudioFormat, type AudioQuality } from './audioFormats';
import { clearButtonCoverAnchorCache } from '../components/Popovers';
import { ROOT_SCREENS } from './screens';
import { ActiveSettingSelector, AppFile, SyncTextDestination, SyncTextGranularity, ChapterItem, GeneratedTextItem, HistoryItem, NavGroupItem, Phase, ScreenId, SortOption } from './types';
import { getGenericBookCover, getGenericMediaCover, getGenericCoverColor, getGenericTextCover, normalizeLanguageName } from '../lib/covers';
import { DEFAULT_AUDIOBOOKS, DEFAULT_RECENT_SEARCHES } from '../data/defaults';
import { compareGroupKeys, compareTitles, getAlphabetGroupKey } from '../lib/grouping';
import { translations } from '../translations';
import { extractCoverColor } from '../lib/coverColor';
import { setLiteMode } from '../lib/motionPrefs';
import { useUpdater } from './useUpdater';
import { getSystemInfo, simularComputadorFraco, type SystemInfo } from '../lib/systemInfo';
import { toggleVoiceSample as toggleVoiceSampleLib } from '../lib/voiceSample';
import { loadJSON, saveJSON, removeKey, isArray } from '../lib/storage';
import { estimateConversion } from './estimates';
import { ACCEPTED_EXT, NARRATABLE_EXT, kindOf, defaultAction, actionOf, AUDIO_EXT, TRANSCRIPTION_WARNING, studioTool, startJob, followJob } from '../studio/studio';
import { LibraryFilterBar } from '../components/LibraryFilterBar';
import { synopsisStore } from '../components/SynopsisSection';
import { runStudioFile, pauseStudioFile, loadStudioInfo, isStudioRunning, type RunnerDeps } from '../studio/runner';
import { engine, msg, thumbUrl, fmtDuracao, openFile } from '../studio/vengine';
import { acaoPadrao, opcoesPadrao, verboPrincipal, type StudioPrefs } from '../studio/vstudio';
import type { MediaItem } from './types';
import { VOICES, languageCode, voiceLang, effectiveVoice, voiceName } from '../data/voices';

// Leitura/gravação de preferências sem risco: armazenamento cheio ou bloqueado não derruba o app
// Nomes dos metadados conferidos no arquivo pronto (aviso quando algo não pôde ser gravado)
const METADATA_LABELS: Record<string, string> = {
  title: 'título', author: 'autor', narrator: 'narrador', genre: 'gênero', year: 'ano', cover: 'capa', chapters: 'capítulos',
};

const safeGet = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
const safeSet = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* cheio ou bloqueado */ } };


export function useAppState() {
  // Navegação (pilha de telas do esqueleto: voltar do sistema, gesto da borda e transições do iOS)
  const mainScrollRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const { activeScreen, historyStack: navStack, navigateTo: navTo, goBack } = useAppNavigation({
    initialScreen: { id: 'converter' },
    rootIds: ROOT_SCREENS,
    mainScrollRef,
  });
  const currentScreen = activeScreen.id as ScreenId;
  const historyStack = navStack.map(s => s.id as ScreenId);
  const activeScreenKey = getScreenKey(activeScreen);
  const activeScreenKeyRef = useRef(activeScreenKey);
  activeScreenKeyRef.current = activeScreenKey;
  // Aba/menu selecionado: a tela raiz de onde a pilha começou
  const currentRoot = (navStack[0]?.id ?? activeScreen.id) as ScreenId;

  // Menus principais zeram a pilha; submenus empilham a tela atual.
  // opts.push abre uma tela principal como subtela (ex.: Ajustes a partir de "Mais" no celular)
  const navigateTo = (newScreen: ScreenId, opts?: { push?: boolean }) => {
    if (newScreen === currentScreen) return;
    navTo(newScreen, undefined, opts);
  };

  const navigateBack = goBack;

  // Tópico aberto na Ajuda (tela help-topic)
  const [helpTopicId, setHelpTopicId] = useState<string | null>(null);
  const openHelpTopic = (id: string) => {
    setHelpTopicId(id);
    navigateTo('help-topic');
  };


  // Cores de Acento do Fluent Design
  const accentPalette = ACCENT_COLORS;

  const [accentColor, setAccentColor] = useState<string>(() => {
    if (typeof window === 'undefined') return DEFAULT_ACCENT;
    return accentValida(safeGet('videostudio_accent_color'));
  });

  // Tema Claro / Escuro / Sistema
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'system'>(() => {
    if (typeof window === 'undefined') return 'system';
    return (safeGet('app_theme_mode') as any) || 'system';
  });

  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('dark');

  // Cor de destaque no tom do tema (e a versão de "Aumentar contraste" do sistema), como no Audiobook Player
  const [moreContrast, setMoreContrast] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-contrast: more)').matches);
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-contrast: more)');
    if (!query) return;
    const update = () => setMoreContrast(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    safeSet('videostudio_accent_color', accentColor);
    const cor = ACCENT_COLORS[accentColor] || ACCENT_COLORS[DEFAULT_ACCENT];
    const escuro = resolvedTheme === 'dark';
    const hex = moreContrast ? (escuro ? cor.soberDark : cor.soberLight) : (escuro ? cor.dark : cor.hex);
    const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ');
    const raiz = document.documentElement.style;
    for (const nome of ['--app-winblue', '--winblue', '--color-winblue']) raiz.setProperty(nome, hex);
    raiz.setProperty('--app-winblue-rgb', rgb);
    raiz.setProperty('--winblue-rgb', rgb);
  }, [accentColor, resolvedTheme, moreContrast]);

  useEffect(() => {
    safeSet('app_theme_mode', themeMode);
    if (themeMode === 'system') {
      const match = window.matchMedia('(prefers-color-scheme: dark)');
      setResolvedTheme(match.matches ? 'dark' : 'light');
      const listener = (e: MediaQueryListEvent) => setResolvedTheme(e.matches ? 'dark' : 'light');
      match.addEventListener('change', listener);
      return () => match.removeEventListener('change', listener);
    } else {
      setResolvedTheme(themeMode);
    }
  }, [themeMode]);

  useEffect(() => {
    if (resolvedTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [resolvedTheme]);

  // Tamanho da fonte (conforme index.css)

  // Modo leve: sem desfoque e com fundos parados, para computadores mais fracos
  const [liteMode, setLiteModeState] = useState<boolean>(() => safeGet('lite_mode') === 'true');
  useEffect(() => {
    setLiteMode(liteMode);
    safeSet('lite_mode', liteMode ? 'true' : 'false');
  }, [liteMode]);
  // O modo turbo saiu (a conversão adaptável, padrão, já vai além dele): apaga o ajuste antigo
  useEffect(() => { try { localStorage.removeItem('turbo_mode'); } catch { /* bloqueado */ } }, []);

  // Janela em primeiro plano: a conversão tem prioridade; minimizada ou atrás de outras janelas, fica mais
  // leve para o computador continuar livre. O servidor repassa o estado às conversões em andamento.
  useEffect(() => {
    let ultimo: boolean | null = null;
    const avisar = () => {
      const frente = document.visibilityState === 'visible' && document.hasFocus();
      if (frente === ultimo) return;
      ultimo = frente;
      fetch('/api/foreground', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ foreground: frente }) })
        .catch(() => { ultimo = null; /* servidor fora do ar: tenta de novo na próxima mudança */ });
    };
    avisar();
    window.addEventListener('focus', avisar);
    window.addEventListener('blur', avisar);
    document.addEventListener('visibilitychange', avisar);
    return () => {
      window.removeEventListener('focus', avisar);
      window.removeEventListener('blur', avisar);
      document.removeEventListener('visibilitychange', avisar);
    };
  }, []);

  const [uiFontSize, setUiFontSize] = useState<'standard' | 'small' | 'large'>(() => {
    if (typeof window === 'undefined') return 'standard';
    // Como no Audiobook Player: só Padrão e Grande ("Pequena" tinha o mesmo tamanho do Padrão)
    const salvo = safeGet('app_font_size');
    return salvo === 'large' ? 'large' : 'standard';
  });

  // A densidade da interface saiu dos Ajustes: limpa o que tiver ficado salvo
  useEffect(() => {
    document.documentElement.removeAttribute('data-density');
    try { removeKey('app_ui_density'); } catch {}
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-font-size', uiFontSize);
    safeSet('app_font_size', uiFontSize);
  }, [uiFontSize]);

  // Idioma da Aplicação
  const [interfaceLang, setInterfaceLang] = useState<string>(() => {
    if (typeof window === 'undefined') return 'pt-BR';
    return safeGet('app_interface_lang') || 'pt-BR';
  });

  useEffect(() => {
    safeSet('app_interface_lang', interfaceLang);
    const langConfig = (translations as any)[interfaceLang] || translations['pt-BR'];
    document.documentElement.setAttribute('dir', langConfig.dir || 'ltr');
    document.documentElement.setAttribute('lang', interfaceLang);
  }, [interfaceLang]);

  useEffect(() => { setUiLanguage(interfaceLang); applyInterfaceLanguage(interfaceLang); }, [interfaceLang]);

  const t = (translations as any)[interfaceLang] || translations['pt-BR'];

  // Notificações Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Aviso com ação (opcional): o aviso fica clicável (ex.: "Nova versão disponível" abre as atualizações)
  const [toastAction, setToastAction] = useState<(() => void) | null>(null);
  const showToast = (msg: string, opcoes?: { action?: () => void; duration?: number }) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMessage(msg);
    setToastAction(() => opcoes?.action || null);
    toastTimeoutRef.current = setTimeout(() => { setToastMessage(null); setToastAction(null); }, opcoes?.duration ?? 3500);
  };

  // Interface em tradução automática: avisa nas notificações do cabeçalho, uma vez por idioma
  useEffect(() => {
    const aviso = AVISO_TRADUCAO_AUTOMATICA[interfaceLang];
    const chave = `aviso_traducao_${interfaceLang}`;
    if (!aviso || safeGet(chave)) return;
    safeSet(chave, 'true');
    showToast(aviso, { duration: 8000 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interfaceLang]);

  // Comportamentos globais do esqueleto: pop-ups no toque (destaque + arrastar) e bordas de rolagem
  useEffect(() => installTouchMenus(), []);
  useEffect(() => installScrollFades(), []);

  // Cabeçalho: desfoque progressivo e título que reaparece ao rolar; a barra de abas recolhe ao rolar
  const headerBlurRef = useRef<HTMLDivElement>(null);
  const lastScrollTopRef = useRef(0);
  const [isTitleScrolledPast, setIsTitleScrolledPast] = useState(false);
  const setHeaderBlurProgress = (scrollTop: number) => {
    // A opacidade vai em cada camada (e não no contêiner): um "pai" com opacidade abaixo de 1 vira a
    // "raiz" do desfoque e as camadas deixam de desfocar o conteúdo atrás (Chrome/Safari)
    headerBlurRef.current?.style.setProperty('--header-blur', String(Math.max(0, Math.min(1, scrollTop / 28))));
    // Sem rolagem, as seis camadas de desfoque não aparecem: escondidas de vez, não pesam nas animações da tela
    if (headerBlurRef.current) headerBlurRef.current.style.visibility = scrollTop > 0 ? 'visible' : 'hidden';
  };
  useEffect(() => {
    setHeaderBlurProgress(0);
    setIsTitleScrolledPast(false);
    lastScrollTopRef.current = mainScrollRef.current?.scrollTop || 0;
    const container = mainScrollRef.current;
    if (!container) return;
    const handleScroll = () => {
      const st = container.scrollTop;
      const lastSt = lastScrollTopRef.current;
      lastScrollTopRef.current = st;
      // Só a rolagem do usuário mexe na barra (não as do app durante a troca de telas, nem saltos)
      const frozen = isNavBarFrozen() || Math.abs(st - lastSt) > 240;
      if (!frozen) {
        if (st < 24) tabBarStore.set(false);
        else if (st > lastSt + 6) tabBarStore.set(true);
        else if (st < lastSt - 10) tabBarStore.set(false);
      }
      setHeaderBlurProgress(st);
      if (st <= 6) { setIsTitleScrolledPast(false); return; }
      const headerBottomY = container.getBoundingClientRect().top + 68;
      const titleEl = Array.from(container.querySelectorAll<HTMLElement>('h1, [data-screen-title="true"]'))
        .find(el => el.getClientRects().length > 0) || null;
      setIsTitleScrolledPast(titleEl ? titleEl.getBoundingClientRect().bottom <= headerBottomY : st > 65);
    };
    const raf = requestAnimationFrame(handleScroll);
    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      container.removeEventListener('scroll', handleScroll);
    };
  }, [activeScreenKey]);

  // Reprodução de Áudio de Prévia com Howler
  const [playingSnippet, setPlayingSnippet] = useState<{ path: string; tempUrl: string; start?: number } | null>(null);
  const snippetHowlRef = useRef<Howl | null>(null);

  // Trecho de um audiobook: um só tocando por vez. O trecho é recortado pelo servidor (leva alguns segundos):
  // durante essa espera o botão já vira "pausar", um segundo clique cancela, e uma resposta que chega atrasada
  // (de um clique antigo) é descartada — antes isso fazia tocar duplicado ou não deixava pausar.
  const snippetTokenRef = useRef(0);
  const snippetCurrentRef = useRef<{ path: string; tempUrl?: string } | null>(null);
  const deleteSnippetFile = (tempUrl?: string) => {
    if (tempUrl) fetch('/api/delete-snippet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tempUrl }) }).catch(() => {});
  };
  const stopSnippet = () => {
    snippetTokenRef.current += 1; // invalida qualquer pedido em andamento
    try { snippetHowlRef.current?.unload(); } catch { /* já parado */ }
    snippetHowlRef.current = null;
    deleteSnippetFile(snippetCurrentRef.current?.tempUrl);
    snippetCurrentRef.current = null;
    setPlayingSnippet(null);
  };
  const toggleSnippet = async (path: string, start?: number) => {
    const atual = snippetCurrentRef.current as { path: string; start?: number } | null;
    stopSnippet();
    if (atual && atual.path === path && (atual.start || 0) === (start || 0)) return; // era este trecho (tocando ou carregando): só para
    const token = snippetTokenRef.current;
    snippetCurrentRef.current = { path, start } as any;
    setPlayingSnippet({ path, tempUrl: '', start });
    try {
      const res = await fetch('/api/snippet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path, start }) });
      const data = await res.json().catch(() => ({}));
      if (token !== snippetTokenRef.current) { deleteSnippetFile(data.url); return; } // cancelado enquanto carregava
      if (!res.ok || !data.url) throw new Error(data.error || 'trecho indisponível');
      snippetCurrentRef.current = { path, tempUrl: data.url, start } as any;
      setPlayingSnippet({ path, tempUrl: data.url, start });
      const sound = new Howl({
        src: [data.url],
        html5: true,
        // A URL (/api/media?path=...) não termina em extensão: o Howler precisa do formato explícito
        format: [((path.match(/\.([a-z0-9]+)$/i)?.[1] || 'mp4').toLowerCase().replace(/^(mkv|mka)$/, 'webm').replace(/^(m4v|mov|m4b)$/, 'mp4'))],
        onend: () => { if (token === snippetTokenRef.current) stopSnippet(); },
        onloaderror: () => { if (token === snippetTokenRef.current) { stopSnippet(); showToast('Não foi possível tocar este arquivo.'); } },
        onplayerror: () => { if (token === snippetTokenRef.current) { stopSnippet(); showToast('Não foi possível tocar este arquivo.'); } },
      });
      snippetHowlRef.current = sound;
      sound.play();
    } catch (e) {
      if (token === snippetTokenRef.current) {
        stopSnippet();
        showToast(`Não foi possível tocar o trecho: ${e instanceof Error ? e.message : e}`);
      }
    }
  };

  // Teste de Vozes (Amostras /samples/{code}.mp3)
  // Amostras de voz: estado próprio em lib/voiceSample (tocar não redesenha o app inteiro)
  const playingVoiceCode = null;
  const toggleVoiceSample = toggleVoiceSampleLib;

  // Estados de Conversão e Arquivos
  const [phase, setPhase] = useState<Phase>(0);
  const [files, setFiles] = useState<AppFile[]>([]);
  // Livros cuja conclusão já foi registrada em Convertidos (evita registrar o mesmo livro duas vezes)
  const completedFileIdsRef = useRef<Set<string>>(new Set());

  // Computador fraco com o modo leve desligado: sugere uma vez, nas notificações do cabeçalho (quem ainda
  // está na configuração inicial vê a sugestão lá)
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const navigateToRef = useRef(navigateTo);
  navigateToRef.current = navigateTo;
  const sugerirModoLeve = useCallback((info: SystemInfo | null, forcar = false) => {
    if (!info?.weak) return;
    if (!forcar) {
      if (safeGet('lite_mode') === 'true' || safeGet('lite_suggested_v1') || safeGet('has_seen_initial_config_v3') !== 'true') return;
      safeSet('lite_suggested_v1', 'true');
    }
    showToastRef.current(`Este computador é mais simples (${info.reasons.join(', ')}): ative o modo leve`, {
      action: () => navigateToRef.current('settings-about'), duration: 10000,
    });
  }, []);
  useEffect(() => {
    const t = setTimeout(() => getSystemInfo().then(info => sugerirModoLeve(info)), 9000);
    return () => clearTimeout(t);
  }, [sugerirModoLeve]);

  // Atualizações (GitHub Releases): botão com brilho no cabeçalho; clicar nos avisos abre a tela da atualização
  const updater = useUpdater(
    showToast,
    () => navigateTo('updates'),
    files.some(f => f.status === 'processing' || f.status === 'translating' || f.status === 'editing' || f.status === 'syncing'),
  );

  // Cor de cada livro a partir da própria capa (fundo, destaques e barra dos cards seguem a capa). Lida de novo
  // só quando a capa muda; uma cor escolhida pelo usuário na edição é mantida.
  useEffect(() => {
    const chave = (src: string) => `${src.length}:${src.slice(-64)}`;
    for (const f of files) {
      const src = f.customCover || f.cover;
      if (!src || src.startsWith('data:image/svg') || f.coverColorUser || f.coverColorFrom === chave(src)) continue;
      extractCoverColor(src).then(cor => {
        setFiles(prev => prev.map(x => x.id !== f.id || (x.customCover || x.cover) !== src || x.coverColorUser ? x
          : { ...x, coverColor: cor || x.coverColor, coverColorFrom: chave(src) }));
      });
    }
  }, [files]);

  // Lista vazia (último livro removido, com ou sem erro, convertendo ou não): volta a área de arrastar
  useEffect(() => {
    if (files.length > 0 || (phase !== 1 && phase !== 2)) return;
    const timer = setTimeout(() => setPhase(0), 220);
    return () => clearTimeout(timer);
  }, [files.length, phase]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [coverColorsMap, setCoverColorsMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (files.length === 0 && phase === 1) {
      setPhase(0);
    }
  }, [files.length, phase]);

  // Pasta de Salvamento e Preferências
  const [outputFolder, setOutputFolder] = useState(() => {
    if (typeof window === 'undefined') return '';
    return safeGet('output_folder') || '';
  });

  // Pasta de salvamento garantida: se o usuário não escolheu uma, o app cria Documentos/Audiobook Generator
  const ensureOutputFolder = async (): Promise<string> => {
    const atual = safeGet('output_folder') || outputFolder;
    if (atual) return atual;
    try {
      const res = await fetch('/api/default-folder', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.path) {
        setOutputFolder(data.path);
        safeSet('output_folder', data.path);
        return data.path;
      }
    } catch { /* servidor indisponível */ }
    return '';
  };

  // Abre a pasta de salvamento no explorador de arquivos do sistema
  const openOutputFolder = async () => {
    const folder = await ensureOutputFolder();
    if (!folder) { showToast('Não foi possível encontrar a pasta de salvamento.'); return; }
    try {
      const res = await fetch('/api/open-folder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: folder }) });
      if (!res.ok) throw new Error();
    } catch {
      showToast('Não foi possível abrir a pasta. Ela pode ter sido movida ou apagada.');
    }
  };

  useEffect(() => {
    safeSet('output_folder', outputFolder);
  }, [outputFolder]);


  const applyOutputFolder = (folder: string) => {
    setOutputFolder(folder);
    safeSet('output_folder', folder);
    showToast(`Pasta selecionada: ${folder}`);
  };

  const handleSelectOutputFolder = async () => {
    // 1) App instalado: seletor nativo do sistema (preload.cjs)
    const bridge = (window as any).electron;
    if (bridge?.selectFolder) {
      try {
        const folder = await bridge.selectFolder();
        if (folder) applyOutputFolder(folder);
        return;
      } catch { /* tenta pelo servidor */ }
    }
    // 2) No navegador: o servidor local abre o seletor do sistema
    try {
      const res = await fetch('/api/select-folder', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.path) { applyOutputFolder(data.path); return; }
      if (res.ok && data.cancelled) return;
    } catch { /* servidor indisponível */ }
    showToast('Não foi possível abrir o seletor de pastas. Verifique se o app está aberto pelo atalho do VideoStudio.');
  };

  const handleClearCache = async () => {
    try {
      const res = await fetch('/api/clean-cache', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ outputFolder })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) throw new Error(data.error || 'falha');
      showToast(data.deleted > 0 ? `Cache limpo: ${data.deleted} ${data.deleted === 1 ? 'item removido' : 'itens removidos'}.` : 'O cache já estava vazio.');
    } catch {
      showToast('Não foi possível limpar o cache agora. Tente de novo com nenhuma conversão em andamento.');
    }
  };

  const [defaultVoice, setDefaultVoice] = useState(() => {
    // "Perguntar sempre" (ask): cada card começa sem voz e o Estúdio pede a escolha antes de começar
    const saved = safeGet('app_default_voice');
    return saved || 'pt-BR-AntonioNeural';
  });

  useEffect(() => {
    safeSet('app_default_voice', defaultVoice);
  }, [defaultVoice]);

  const [fileTypeOption, setFileTypeOption] = useState<'ask' | AudioFormat>(() => {
    // O formato é escolhido em cada e-book; o padrão é M4B ("perguntar", de versões antigas, também vira M4B).
    // O MP3 era o padrão antes: quem nunca trocou passa para M4B uma vez.
    let saved = safeGet('file_type_option');
    if (!safeGet('default_format_m4b_v1')) {
      if (saved === 'single') saved = 'm4b';
      safeSet('default_format_m4b_v1', 'true');
    }
    return saved === 'ask' ? 'ask' : isAudioFormat(saved) ? saved : 'm4b';
  });

  // Qualidade do áudio gerado (taxa de bits dos formatos com compressão)
  const [audioQuality, setAudioQuality] = useState<AudioQuality>(() => {
    // "Voz" é o padrão: o mesmo som em arquivos menores. "Alta" era o padrão antes: quem nunca trocou passa
    // para "Voz" uma vez.
    let saved = safeGet('audio_quality');
    if (!safeGet('default_quality_voice_v1')) {
      if (saved === 'high') saved = 'voice';
      safeSet('default_quality_voice_v1', 'true');
    }
    return saved === 'voice' || saved === 'standard' || saved === 'high' || saved === 'max' ? saved : 'voice';
  });

  useEffect(() => {
    safeSet('audio_quality', audioQuality);
  }, [audioQuality]);

  useEffect(() => {
    safeSet('file_type_option', fileTypeOption);
  }, [fileTypeOption]);

  // Histórico de Audiobooks e Textos Gerados
  const [history, setHistory] = useState<HistoryItem[]>(() => {
    if (typeof window === 'undefined') return [];
    const items = loadJSON<HistoryItem[]>('audiobook_history', [], isArray);
    // O histórico mostra só audiobooks convertidos com sucesso (e ignora entradas corrompidas).
    // Versões anteriores podiam registrar o mesmo audiobook duas vezes: o mesmo arquivo de áudio vira um item só.
    const seen = new Set<string>();
    return items.filter(h => {
      if (!h || typeof h !== 'object' || !h.id || h.status === 'error') return false;
      const key = h.path ? `path:${h.path}` : `id:${h.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });

  useEffect(() => {
    if (history.some(h => h.status === 'error')) {
      setHistory(prev => prev.filter(h => h.status !== 'error'));
      return;
    }
    saveJSON('audiobook_history', history, () => showToast('O armazenamento do app está cheio: capas antigas da Biblioteca foram trocadas pela capa genérica.'));
  }, [history]);

  const [generatedTexts, setGeneratedTexts] = useState<GeneratedTextItem[]>(() => {
    if (typeof window === 'undefined') return [];
    return loadJSON<GeneratedTextItem[]>('audiobook_generated_texts', [], isArray).filter(tx => tx && typeof tx === 'object' && tx.id);
  });

  useEffect(() => {
    saveJSON('audiobook_generated_texts', generatedTexts);
  }, [generatedTexts]);

  // ===== Convertidos em disco (igual para qualquer janela/porta) e recuperado da pasta de salvamento =====
  const libraryReadyRef = useRef(false);
  useEffect(() => {
    let cancelado = false;
    const exemplo = (id: string) => /^(default-|mock-)/.test(id);
    const normal = (p?: string) => (p || '').replace(/\\/g, '/').toLowerCase();
    (async () => {
      let lib: { exists?: boolean; history?: HistoryItem[]; texts?: GeneratedTextItem[] } = {};
      try { lib = await (await fetch('/api/library')).json(); } catch { /* sem servidor: fica o que está na janela */ }
      if (cancelado) return;

      // Junta a lista da janela com a do disco (por id e pelo arquivo de áudio)
      const juntar = <T extends { id: string; path?: string }>(a: T[], b: T[]) => {
        const ids = new Set<string>(), caminhos = new Set<string>(), out: T[] = [];
        for (const item of [...a, ...b]) {
          if (!item || !item.id || ids.has(item.id) || (item.path && caminhos.has(normal(item.path)))) continue;
          ids.add(item.id);
          if (item.path) caminhos.add(normal(item.path));
          out.push(item);
        }
        return out;
      };
      let historico = juntar(lib.history || [], history);
      let textos = juntar((lib.texts || []) as any[], generatedTexts as any[]) as GeneratedTextItem[];

      // Audiobooks que estão na pasta de salvamento e faltam na lista (convertidos em outra janela)
      const pasta = safeGet('output_folder') || outputFolder;
      if (pasta) {
        try {
          const r = await (await fetch('/api/scan-library', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ folder: pasta }) })).json();
          // Cada audiobook já na lista, pelo arquivo de áudio ou pela pasta de capítulos
          const porCaminho = new Map<string, number>();
          historico.forEach((h, i) => {
            if (h.path) porCaminho.set(normal(h.path), i);
            (h.files || []).forEach(f => porCaminho.set(normal(f), i));
          });
          const generica = (c?: string) => !c || c.startsWith('data:image/svg');
          for (const it of (r.items || []) as any[]) {
            const pastaCaps = it.files?.[0];
            const h = Math.floor((it.duration || 0) / 3600), m = Math.round(((it.duration || 0) % 3600) / 60);
            const ext = String(it.path).split('.').pop()?.toUpperCase() || '';
            const capa: string | undefined = it.cover || undefined;
            const cor = capa ? await extractCoverColor(capa).catch(() => null) : null;
            if (cancelado) return;
            // Metadados lidos do próprio arquivo (capa embutida, narrador, capítulos, descrição...)
            const lidos: Partial<HistoryItem> = {
              title: it.title || 'Audiobook',
              author: it.author || 'Desconhecido',
              narrator: it.narrator || undefined,
              genre: it.genre || '',
              subgenre: it.subgenre || undefined,
              year: it.year || '',
              language: it.language || undefined,
              description: it.description || undefined,
              chapters: it.chapters?.length ? it.chapters : undefined,
              duration: it.duration ? (h ? `${h}h ${m}m` : `${m} min`) : '',
              size: it.size ? `${(it.size / 1048576).toFixed(1)} MB` : '',
              format: pastaCaps ? 'Pasta (um arquivo por capítulo)' : ext,
              hasTranscript: Boolean(it.lyrics),
            };
            const i = porCaminho.get(normal(it.path)) ?? (pastaCaps ? porCaminho.get(normal(pastaCaps)) : undefined);
            if (i !== undefined) {
              // Já recuperado antes (com a capa genérica): completa com a capa e os dados do arquivo, sem
              // apagar o que o usuário editou
              const atual = historico[i];
              if (!atual.id.startsWith('pasta-') && !generica(atual.cover)) continue;
              const completo: HistoryItem = { ...atual };
              for (const [k, v] of Object.entries(lidos)) {
                const antigo = (atual as any)[k];
                if (v !== undefined && v !== '' && (antigo === undefined || antigo === '' || antigo === 'Desconhecido')) (completo as any)[k] = v;
              }
              if (capa && generica(atual.cover)) { completo.cover = capa; if (cor && !atual.coverColor) completo.coverColor = cor; }
              historico[i] = completo;
              continue;
            }
            historico.push({
              ...lidos,
              id: `pasta-${normal(it.path).replace(/[^a-z0-9]/g, '').slice(-40)}`,
              title: it.title || 'Audiobook',
              author: it.author || 'Desconhecido',
              date: new Date((it.mtime || 0) * 1000).toLocaleDateString(interfaceLang),
              status: 'success',
              cover: capa || getGenericBookCover(it.title, it.author),
              coverColor: cor || undefined,
              path: it.path,
              files: it.files || [it.path],
            });
          }
        } catch { /* pasta indisponível */ }
      }
      if (cancelado) return;

      // Os livros de exemplo só aparecem quando não há nenhum de verdade
      if (historico.some(h => !exemplo(h.id))) historico = historico.filter(h => !exemplo(h.id));
      if (textos.some(t => !exemplo(t.id))) textos = textos.filter(t => !exemplo(t.id));
      setHistory(historico);
      setGeneratedTexts(textos);
      libraryReadyRef.current = true;
    })();
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Grava no disco a cada mudança (agrupado em ~1 s)
  useEffect(() => {
    if (!libraryReadyRef.current) return;
    const t = setTimeout(() => {
      fetch('/api/library', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ history, texts: generatedTexts }) }).catch(() => {});
    }, 800);
    return () => clearTimeout(t);
  }, [history, generatedTexts]);

  // Pesquisas Recentes
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    return loadJSON<string[]>('recent_searches', [], isArray).filter(x => typeof x === 'string');
  });

  const [showDeleteSearchHistoryConfirm, setShowDeleteSearchHistoryConfirm] = useState<boolean>(false);

  const addToSearchHistory = useCallback((term: string) => {
    const trimmed = term.trim();
    if (!trimmed || trimmed.toLowerCase() === '//dev') return;
    setRecentSearches(prev => {
      const filtered = prev.filter(t => t.toLowerCase() !== trimmed.toLowerCase());
      const updated = [trimmed, ...filtered].slice(0, 10);
      try {
        safeSet('recent_searches', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }, []);

  useEffect(() => {
    safeSet('recent_searches', JSON.stringify(recentSearches));
  }, [recentSearches]);

  // Modais de Diálogo e Confirmação
  const [showWelcomeModal, setShowWelcomeModal] = useState(() => {
    if (typeof window === 'undefined') return false;
    return safeGet('has_seen_welcome_v3') !== 'true';
  });

  const [showInitialConfigModal, setShowInitialConfigModal] = useState(() => {
    if (typeof window === 'undefined') return false;
    return safeGet('has_seen_welcome_v3') === 'true' && safeGet('has_seen_initial_config_v3') !== 'true';
  });

  useEffect(() => {
    if (!showWelcomeModal && !showInitialConfigModal && !outputFolder) ensureOutputFolder();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showWelcomeModal, showInitialConfigModal]);

  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [duplicateFileTitle, setDuplicateFileTitle] = useState('');
  const [showTranslationModal, setShowTranslationModal] = useState(false);
  const [foreignLangFile, setForeignLangFile] = useState<AppFile | null>(null);
  const [translationAnchor, setTranslationAnchor] = useState<HTMLElement | null>(null);
  const [selectedVoice, setSelectedVoice] = useState(() => defaultVoice);
  useEffect(() => { setSelectedVoice(defaultVoice); }, [defaultVoice]);
  const [conversionAnchor, setConversionAnchor] = useState<HTMLElement | null>(null);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelModalAnchor, setCancelModalAnchor] = useState<HTMLElement | null>(null);
  const [showClearHistoryModal, setShowClearHistoryModal] = useState(false);
  const [showResetSettingsConfirm, setShowResetSettingsConfirm] = useState(false);
  const [showCloseAppModal, setShowCloseAppModal] = useState(false);
  const [viewingTextModal, setViewingTextModal] = useState<GeneratedTextItem | null>(null);
  const [viewingTextAnchor, setViewingTextAnchor] = useState<HTMLElement | null>(null);

  // Notificação visual breve da capa do audiobook adicionado ao Histórico (menu lateral)
  const [historyNotificationBadge, setHistoryNotificationBadge] = useState<{
    coverUrl: string;
    title: string;
    id: string;
  } | null>(null);

  const triggerHistoryCoverBadge = (coverUrl?: string, title?: string) => {
    if (!coverUrl) return;
    const id = Math.random().toString();
    setHistoryNotificationBadge({
      coverUrl,
      title: title || 'Audiobook',
      id
    });
  };

  useEffect(() => {
    if (!historyNotificationBadge) return;
    const timer = setTimeout(() => {
      setHistoryNotificationBadge(null);
    }, 3200);
    return () => clearTimeout(timer);
  }, [historyNotificationBadge]);

  // Handlers para Edição de Obra e Capa
  const [editingCoverFileId, setEditingCoverFileId] = useState<string | null>(null);
  const coverFileInputRef = useRef<HTMLInputElement>(null);

  const handleOpenMetadataModal = (file: AppFile) => {
    handleStartEditFile(file);
  };

  const handleCoverUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const targetId = editingCoverFileId;
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      if (targetId) {
        setFiles(prev => prev.map(f => f.id === targetId ? { ...f, customCover: dataUrl } : f));
        showToast("Capa personalizada carregada!");
      }
      setEditingCoverFileId(null);
    };
    reader.readAsDataURL(file);
    if (coverFileInputRef.current) coverFileInputRef.current.value = '';
  };

  // Estado para Gerar Texto Sincronizado por Padrão na Conversão (Padrão: marcado que sim)
  const [generateSyncTextDefault, setGenerateSyncTextDefault] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = safeGet('generate_sync_text_default');
    return saved !== null ? saved === 'true' : true;
  });

  useEffect(() => {
    safeSet('generate_sync_text_default', String(generateSyncTextDefault));
  }, [generateSyncTextDefault]);

  // Onde guardar o texto sincronizado: metadados do audiobook, pasta da biblioteca ou ambos
  const [syncTextDestination, setSyncTextDestination] = useState<SyncTextDestination>(() => {
    if (typeof window === 'undefined') return 'both';
    const saved = safeGet('sync_text_destination');
    return saved === 'metadata' || saved === 'library' || saved === 'both' ? saved : 'both';
  });

  useEffect(() => {
    safeSet('sync_text_destination', syncTextDestination);
  }, [syncTextDestination]);

  // Separação do texto sincronizado (frases, palavras ou as duas)
  // Tradução de e-books (Ajustes › Tradução e IA): motor, provedor, modelo, limite de gasto e idioma de destino
  const [trEngine, setTrEngine] = useState<'google' | 'llm' | 'ask'>(() => { const v = safeGet('studio_tr_engine'); return v === 'llm' || v === 'ask' ? v : 'google'; });
  const [trProvider, setTrProvider] = useState<string>(() => safeGet('studio_tr_provider') || 'gemini');
  const [trModel, setTrModel] = useState<string>(() => safeGet('studio_tr_model') || 'gemini/gemini-3.8-flash');
  const [trMaxCost, setTrMaxCost] = useState<number>(() => Number(safeGet('studio_tr_max_cost') || 5));
  const [trTarget, setTrTarget] = useState<string>(() => safeGet('studio_tr_target') || 'pt-BR');
  useEffect(() => {
    safeSet('studio_tr_engine', trEngine); safeSet('studio_tr_provider', trProvider); safeSet('studio_tr_model', trModel);
    safeSet('studio_tr_max_cost', String(trMaxCost)); safeSet('studio_tr_target', trTarget);
  }, [trEngine, trProvider, trModel, trMaxCost, trTarget]);

  const [syncTextGranularity, setSyncTextGranularity] = useState<SyncTextGranularity>(() => {
    const saved = safeGet('sync_text_granularity');
    // "Frases" era gravado sozinho quando era o padrão: passa uma vez para o padrão novo (frases e palavras)
    if (saved === 'sentences' && !safeGet('sync_text_granularity_v2')) return 'both';
    return saved === 'sentences' || saved === 'words' || saved === 'both' ? saved : 'both';
  });
  useEffect(() => {
    safeSet('sync_text_granularity', syncTextGranularity);
    safeSet('sync_text_granularity_v2', 'true');
  }, [syncTextGranularity]);

  // Texto gerado e salvo na biblioteca: entra no histórico como os demais textos
  const addSyncTextToLibrary = (title: string, author: string, coverColor: string | undefined, content: string, wordCount?: number, files?: string[]) => {
    const color = coverColor || getGenericCoverColor(undefined, title, author);
    const newTextItem: GeneratedTextItem = {
      id: Math.random().toString(),
      title,
      author: author || 'Canal desconhecido',
      genre: 'Sincronizado',
      tone: '.lrc',
      content,
      date: new Date().toLocaleDateString(interfaceLang),
      wordCount: wordCount ?? content.split(/\s+/).length,
      coverColor: color,
      cover: getGenericTextCover(title, author, color),
      files: files && files.length > 0 ? files : undefined,
    };
    setGeneratedTexts(prev => [newTextItem, ...prev]);
  };

  // Texto sincronizado de um audiobook do histórico: "áudio + texto" (com o livro em texto) ou "só o áudio"
  const [syncingBookIds, setSyncingBookIds] = useState<string[]>([]);
  const syncTextInputRef = useRef<HTMLInputElement>(null);
  const pendingSyncBookRef = useRef<HistoryItem | null>(null);

  const handleGenerateBookText = async (book: HistoryItem, ebookFile?: File) => {
    if (!book.path || !/\.(mp3|m4b|m4a|aac|ogg|opus|wav|flac)$/i.test(book.path)) {
      showToast('Este item não tem um arquivo salvo neste computador.');
      return;
    }
    if (syncingBookIds.includes(book.id)) return;
    setSyncingBookIds(prev => [...prev, book.id]);
    showToast(ebookFile
      ? `Sincronizando "${book.title}" com o texto. Isso pode levar alguns minutos.`
      : `Transcrevendo "${book.title}". Isso pode levar alguns minutos.`);

    const formData = new FormData();
    formData.append('audioPath', book.path);
    formData.append('title', book.title);
    formData.append('author', book.author || '');
    formData.append('destination', syncTextDestination);
    formData.append('granularity', syncTextGranularity);
    if (outputFolder) formData.append('outputFolder', outputFolder);
    if (ebookFile) formData.append('ebook', ebookFile);

    try {
      const res = await fetch('/api/sync-text', { method: 'POST', body: formData });
      const data = await res.json();
      if (data.success) {
        if (data.savedToLibrary) addSyncTextToLibrary(book.title, book.author, book.coverColor, data.content, data.wordCount, data.files);
        showToast(data.fallbackToLibrary
          ? `Texto de "${book.title}" salvo na biblioteca (este formato não guarda texto nos metadados).`
          : data.savedToLibrary && data.embedded?.length
            ? `Texto de "${book.title}" gravado no audiobook e salvo na biblioteca!`
            : data.savedToLibrary
              ? `Texto de "${book.title}" salvo na biblioteca!`
              : `Texto gravado nos metadados de "${book.title}"!`);
      } else {
        showToast(data.error || 'Falha ao gerar o texto sincronizado.');
      }
    } catch (e) {
      showToast('Erro ao conectar com o motor de sincronização.');
    } finally {
      setSyncingBookIds(prev => prev.filter(id => id !== book.id));
    }
  };

  // "Áudio + texto": abre a escolha do arquivo de texto e, ao escolher, já gera
  const handlePickBookTextFile = (book: HistoryItem) => {
    pendingSyncBookRef.current = book;
    if (syncTextInputRef.current) {
      syncTextInputRef.current.value = '';
      syncTextInputRef.current.click();
    }
  };

  const handleSyncTextFileChosen = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const book = pendingSyncBookRef.current;
    pendingSyncBookRef.current = null;
    if (file && book) handleGenerateBookText(book, file);
  };

  // Pop-up Seletor de Ajustes Ativo
  const [activeSettingSelector, setActiveSettingSelector] = useState<ActiveSettingSelector | null>(null);
  const [selectorMode, setSelectorMode] = useState<string>('select');
  const [selectorDirection, setSelectorDirection] = useState<1 | -1>(1);
  const [selectorInputValue, setSelectorInputValue] = useState<string>('');

  useEffect(() => {
    if (activeSettingSelector) {
      setSelectorDirection(1);
      setSelectorMode(activeSettingSelector.mode || 'select');
      setSelectorInputValue(
        activeSettingSelector.initialInputValue || 
        (typeof activeSettingSelector.currentValue === 'string' && activeSettingSelector.currentValue !== '__custom__' 
          ? activeSettingSelector.currentValue 
          : '')
      );
    } else {
      setSelectorDirection(1);
      setSelectorMode('select');
      setSelectorInputValue('');
    }
  }, [activeSettingSelector]);

  // Scrubber Alfabético/Década/Duração e Scroll Spy em Meus Audiobooks e Meus Textos
  const [activeNavGroupId, setActiveNavGroupId] = useState<string>('');
  const isManualScrollingRef = useRef<boolean>(false);
  const [sortBy, setSortBy] = useState<SortOption>('name-asc');
  const sortMenuTimeoutRef = useRef<any>(null);

  const handleSelectSort = (id: SortOption) => {
    setSortBy(id);
    const labels: Record<SortOption, string> = {
      'name-asc': t.sortNameAsc || 'Título (A-Z)',
      'name-desc': t.sortNameDesc || 'Título (Z-A)',
      'year-desc': 'Publicação: mais recentes',
      'year-asc': 'Publicação: mais antigos',
      'duration-desc': t.sortDurationDesc || 'Maior duração',
      'duration-asc': t.sortDurationAsc || 'Menor duração',
      'added-desc': 'Convertidos por último',
      'added-asc': 'Convertidos primeiro',
      'size-desc': 'Maior arquivo',
      'size-asc': 'Menor arquivo',
    };
    showToast(`${t.sortBy || 'Ordenar por'}: ${labels[id]}`);
    if (sortMenuTimeoutRef.current) clearTimeout(sortMenuTimeoutRef.current);
    sortMenuTimeoutRef.current = setTimeout(() => {
      if (sortMenuAnchor) {
        clearButtonCoverAnchorCache(sortMenuAnchor);
      }
      setSortMenuAnchor(null);
    }, 250);
  };

  // Helpers para extração e ordenação por Duração e Ano
  function getHistoryItemDurationSeconds(item: HistoryItem): number {
    if (item.chapters && item.chapters.length > 0) {
      const sum = item.chapters.reduce((acc, c) => {
        if (typeof c.duration === 'number') return acc + c.duration;
        if (typeof c.duration === 'string') {
          const str = c.duration.trim();
          if (str.includes(':')) {
            const parts = str.split(':').map(p => parseInt(p, 10) || 0);
            if (parts.length === 3) return acc + parts[0] * 3600 + parts[1] * 60 + parts[2];
            if (parts.length === 2) return acc + parts[0] * 60 + parts[1];
          }
        }
        return acc;
      }, 0);
      if (sum > 0) return sum;
    }
    const str = (item.duration || item.durationEst || '').toLowerCase().trim();
    if (!str) return 0;
    if (str.includes(':')) {
      const parts = str.split(':').map(p => parseInt(p, 10) || 0);
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      if (parts.length === 2) return parts[0] * 60 + parts[1];
    }
    let totalSec = 0;
    const hMatch = str.match(/(\d+)\s*(?:h|hora|horas)/);
    const mMatch = str.match(/(\d+)\s*(?:m|min|minuto|minutos)/);
    const sMatch = str.match(/(\d+)\s*(?:s|seg|segundo|segundos)/);
    if (hMatch) totalSec += parseInt(hMatch[1], 10) * 3600;
    if (mMatch) totalSec += parseInt(mMatch[1], 10) * 60;
    if (sMatch) totalSec += parseInt(sMatch[1], 10);
    return totalSec;
  }

  function getHistoryItemYear(item: HistoryItem): number {
    const raw = (item.year || '').trim();
    const num = parseInt(raw, 10);
    if (!isNaN(num) && num > 0) return num;
    const dateMatch = (item.date || '').match(/\b(19\d\d|20\d\d)\b/);
    if (dateMatch) return parseInt(dateMatch[1], 10);
    return 0;
  }

  function getGeneratedTextYear(item: GeneratedTextItem): number {
    const dateMatch = (item.date || '').match(/\b(19\d\d|20\d\d)\b/);
    if (dateMatch) return parseInt(dateMatch[1], 10);
    return 0;
  }

  // Grupos Dinâmicos de Audiobooks (por Título, Ano ou Duração)
  // Biblioteca: a aba escolhida (Obras, Audiobooks, E-books, Textos) decide o que aparece, já organizado pelo
  // "Ordenar por" e com a barra lateral de letras, anos...
  const [libraryFilter, setLibraryFilterState] = useState<'works' | 'videos' | 'audiobooks' | 'images' | 'ebooks' | 'texts'>(() => (safeGet('library_filter') as any) || 'works');
  const setLibraryFilter = (f: 'works' | 'videos' | 'audiobooks' | 'images' | 'ebooks' | 'texts') => { setLibraryFilterState(f); safeSet('library_filter', f); };
  /** Mostra um item na Biblioteca: abre a aba dele, rola até o card e o destaca por um instante */
  const revealInLibrary = (cardId: string, aba: 'works' | 'videos' | 'audiobooks' | 'images' | 'ebooks' | 'texts') => {
    setLibraryFilter(aba);
    navigateTo('history');
    const ate = Date.now() + 3000;
    const procurar = () => {
      const el = document.querySelector(`[data-card-id="${CSS.escape(cardId)}"]`) as HTMLElement | null;
      if (!el) { if (Date.now() < ate) window.setTimeout(procurar, 80); return; }
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.removeAttribute('data-revealed');
      void el.offsetWidth;
      el.setAttribute('data-revealed', 'true');
      window.setTimeout(() => el.removeAttribute('data-revealed'), 2400);
    };
    window.setTimeout(procurar, 120);
  };
  /** Chave da obra: o mesmo título (sem o que vem entre parênteses no fim) e o mesmo autor */
  const chaveDaObra = (h: { title: string; author?: string }) => `${(h.title || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s*\([^)]*\)\s*$/, '').replace(/[^a-z0-9]+/g, ' ').trim()}|${(h.author || '').toLowerCase().trim()}`;
  const libraryWorks = useMemo(() => {
    const chave = chaveDaObra;
    const mapa = new Map<string, HistoryItem[]>();
    for (const h of history) { const k = chave(h); mapa.set(k, [...(mapa.get(k) || []), h]); }
    return [...mapa.entries()].map(([key, items]) => ({ key, items }));
  }, [history]);
  const libraryList = useMemo<HistoryItem[]>(() => {
    if (libraryFilter === 'videos') return history.filter(h => h.kind === 'video');
    if (libraryFilter === 'images') return history.filter(h => h.kind === 'image');
    if (libraryFilter === 'audiobooks') return history.filter(h => !h.kind || h.kind === 'audiobook' || h.kind === 'audio');
    if (libraryFilter === 'ebooks') return history.filter(h => h.kind === 'ebook');
    if (libraryFilter === 'texts') return [
      ...history.filter(h => h.kind === 'sync' || h.kind === 'text'),
      ...generatedTexts.map(tx => ({ id: `text:${tx.id}`, title: tx.title, author: tx.author || '', genre: tx.genre, date: tx.date, status: 'success' as const, cover: tx.cover, kind: 'sync' as const })),
    ];
    // Obras: um item por livro (o primeiro de cada obra), com as versões contadas
    return libraryWorks.map(w => ({ ...w.items[0], id: `work:${w.key}`, workKey: w.key, workCount: w.items.length, cover: w.items.find(i => i.customCover || i.cover)?.customCover || w.items.find(i => i.cover)?.cover }));
  }, [history, generatedTexts, libraryFilter, libraryWorks]);

  const audiobooksNavGroups = useMemo<NavGroupItem<HistoryItem>[]>(() => {
    const audioHist = libraryList;
    if (sortBy === 'name-asc' || sortBy === 'name-desc') {
      const groupMap = new Map<string, { id: string; key: string; items: HistoryItem[] }>();
      audioHist.forEach(book => {
        const { id, key } = getAlphabetGroupKey(book.title);
        if (!groupMap.has(key)) {
          groupMap.set(key, { id, key, items: [] });
        }
        groupMap.get(key)!.items.push(book);
      });

      const keys = Array.from(groupMap.keys()).sort((a, b) => {
        return sortBy === 'name-asc' ? compareGroupKeys(a, b) : compareGroupKeys(b, a);
      });

      return keys.map(key => {
        const entry = groupMap.get(key)!;
        const sortedItems = entry.items.slice().sort((a, b) => {
          return sortBy === 'name-asc'
            ? compareTitles(a.title, b.title)
            : compareTitles(b.title, a.title);
        });
        return {
          id: entry.id,
          title: entry.key,
          navLabel: entry.key,
          items: sortedItems
        };
      });
    }

    if (sortBy === 'year-desc' || sortBy === 'year-asc') {
      const map = new Map<string, { decadeNum: number; items: HistoryItem[] }>();
      const unspecKey = t.yearUnspecified || 'Ano não especificado';

      audioHist.forEach(book => {
        const num = getHistoryItemYear(book);
        let key: string;
        let decadeNum: number;

        if (num > 0) {
          decadeNum = Math.floor(num / 10) * 10;
          key = `${decadeNum}'s`;
        } else {
          decadeNum = -1;
          key = unspecKey;
        }

        if (!map.has(key)) map.set(key, { decadeNum, items: [] });
        map.get(key)!.items.push(book);
      });

      const keys = Array.from(map.keys()).sort((a, b) => {
        if (a === unspecKey) return 1;
        if (b === unspecKey) return -1;
        const numA = map.get(a)!.decadeNum;
        const numB = map.get(b)!.decadeNum;
        return sortBy === 'year-desc' ? numB - numA : numA - numB;
      });

      return keys.map(key => {
        const entry = map.get(key)!;
        const sortedItems = entry.items.slice().sort((a, b) => {
          const yearA = getHistoryItemYear(a);
          const yearB = getHistoryItemYear(b);
          if (yearA !== yearB) {
            return sortBy === 'year-desc' ? yearB - yearA : yearA - yearB;
          }
          return compareTitles(a.title, b.title);
        });
        return {
          id: `year-${key.replace(/[^a-zA-Z0-9]/g, '_')}`,
          title: key,
          navLabel: key === unspecKey ? '—' : key,
          items: sortedItems,
        };
      });
    }

    if (sortBy === 'duration-desc' || sortBy === 'duration-asc') {
      const categories = [
        { id: 'dur-under-1h', navLabel: '< 1h', min: 0, max: 3600 },
        { id: 'dur-1-3h', navLabel: '1-3h', min: 3600, max: 10800 },
        { id: 'dur-3-6h', navLabel: '3-6h', min: 10800, max: 21600 },
        { id: 'dur-6-10h', navLabel: '6-10h', min: 21600, max: 36000 },
        { id: 'dur-10-20h', navLabel: '10-20h', min: 36000, max: 72000 },
        { id: 'dur-over-20h', navLabel: '> 20h', min: 72000, max: Infinity },
      ];

      const orderedCategories = sortBy === 'duration-desc' ? [...categories].reverse() : categories;
      const groups: NavGroupItem<HistoryItem>[] = [];

      orderedCategories.forEach(cat => {
        const groupItems = audioHist.filter(b => {
          const d = getHistoryItemDurationSeconds(b);
          return d >= cat.min && d < cat.max;
        }).sort((a, b) => {
          const dA = getHistoryItemDurationSeconds(a);
          const dB = getHistoryItemDurationSeconds(b);
          return sortBy === 'duration-desc' ? dB - dA : dA - dB;
        });

        if (groupItems.length > 0) {
          groups.push({
            id: cat.id,
            title: cat.navLabel,
            navLabel: cat.navLabel,
            items: groupItems,
          });
        }
      });

      return groups;
    }

    // Data da conversão (com a hora, na ordem exata): grupos por mês
    if (sortBy === 'added-desc' || sortBy === 'added-asc') {
      const quando = (h: HistoryItem) => h.createdAt || Date.parse(h.date) || 0;
      const ordenados = [...audioHist].sort((a, b) => sortBy === 'added-desc' ? quando(b) - quando(a) : quando(a) - quando(b));
      const groups: NavGroupItem<HistoryItem>[] = [];
      for (const item of ordenados) {
        const t0 = quando(item);
        const d = t0 ? new Date(t0) : null;
        const id = d ? `added-${d.getFullYear()}-${d.getMonth()}` : 'added-none';
        const title = d ? d.toLocaleDateString(interfaceLang, { month: 'long', year: 'numeric' }) : 'Data desconhecida';
        const navLabel = d ? d.toLocaleDateString(interfaceLang, { month: 'short' }).replace('.', '') : '?';
        const g = groups.find(x => x.id === id);
        if (g) g.items.push(item); else groups.push({ id, title: title[0].toUpperCase() + title.slice(1), navLabel, items: [item] });
      }
      return groups;
    }

    // Tamanho do arquivo: grupos por faixa
    if (sortBy === 'size-desc' || sortBy === 'size-asc') {
      const mb = (h: HistoryItem) => {
        const m = String(h.size || h.sizeStr || '').replace(',', '.').match(/([\d.]+)\s*(KB|MB|GB)/i);
        if (!m) return -1;
        const v = parseFloat(m[1]);
        return m[2].toUpperCase() === 'GB' ? v * 1024 : m[2].toUpperCase() === 'KB' ? v / 1024 : v;
      };
      const faixas = [
        { id: 'size-small', navLabel: '< 50 MB', min: 0, max: 50 }, { id: 'size-mid', navLabel: '50-200', min: 50, max: 200 },
        { id: 'size-big', navLabel: '200-500', min: 200, max: 500 }, { id: 'size-huge', navLabel: '> 500 MB', min: 500, max: Infinity },
        { id: 'size-none', navLabel: '?', min: -Infinity, max: 0 },
      ];
      const ordem = sortBy === 'size-desc' ? [...faixas.slice(0, 4)].reverse().concat(faixas[4]) : faixas;
      return ordem.map(f => ({
        id: f.id, title: f.id === 'size-none' ? 'Tamanho desconhecido' : f.navLabel.includes('MB') ? f.navLabel : `${f.navLabel} MB`, navLabel: f.navLabel,
        items: audioHist.filter(h => { const v = mb(h); return v >= f.min && v < f.max; }).sort((a, b) => sortBy === 'size-desc' ? mb(b) - mb(a) : mb(a) - mb(b)),
      })).filter(g => g.items.length > 0);
    }

    return [];
  }, [libraryList, sortBy, t.yearUnspecified, interfaceLang]);

  // Grupos Dinâmicos de Textos Gerados (por Título, Ano ou Quantidade de Palavras)
  const textsNavGroups = useMemo<NavGroupItem<GeneratedTextItem>[]>(() => {
    if (sortBy === 'name-asc' || sortBy === 'name-desc') {
      const groupMap = new Map<string, { id: string; key: string; items: GeneratedTextItem[] }>();
      generatedTexts.forEach(text => {
        const { id, key } = getAlphabetGroupKey(text.title);
        if (!groupMap.has(key)) {
          groupMap.set(key, { id, key, items: [] });
        }
        groupMap.get(key)!.items.push(text);
      });

      const keys = Array.from(groupMap.keys()).sort((a, b) => {
        return sortBy === 'name-asc' ? compareGroupKeys(a, b) : compareGroupKeys(b, a);
      });

      return keys.map(key => {
        const entry = groupMap.get(key)!;
        const sortedItems = entry.items.slice().sort((a, b) => {
          return sortBy === 'name-asc'
            ? compareTitles(a.title, b.title)
            : compareTitles(b.title, a.title);
        });
        return {
          id: entry.id,
          title: entry.key,
          navLabel: entry.key,
          items: sortedItems
        };
      });
    }

    if (sortBy === 'year-desc' || sortBy === 'year-asc') {
      const map = new Map<string, { decadeNum: number; items: GeneratedTextItem[] }>();
      const unspecKey = t.yearUnspecified || 'Ano não especificado';

      generatedTexts.forEach(text => {
        const num = getGeneratedTextYear(text);
        let key: string;
        let decadeNum: number;

        if (num > 0) {
          decadeNum = Math.floor(num / 10) * 10;
          key = `${decadeNum}'s`;
        } else {
          decadeNum = -1;
          key = unspecKey;
        }

        if (!map.has(key)) map.set(key, { decadeNum, items: [] });
        map.get(key)!.items.push(text);
      });

      const keys = Array.from(map.keys()).sort((a, b) => {
        if (a === unspecKey) return 1;
        if (b === unspecKey) return -1;
        const numA = map.get(a)!.decadeNum;
        const numB = map.get(b)!.decadeNum;
        return sortBy === 'year-desc' ? numB - numA : numA - numB;
      });

      return keys.map(key => {
        const entry = map.get(key)!;
        const sortedItems = entry.items.slice().sort((a, b) => {
          const yearA = getGeneratedTextYear(a);
          const yearB = getGeneratedTextYear(b);
          if (yearA !== yearB) {
            return sortBy === 'year-desc' ? yearB - yearA : yearA - yearB;
          }
          return compareTitles(a.title, b.title);
        });
        return {
          id: `year-${key.replace(/[^a-zA-Z0-9]/g, '_')}`,
          title: key,
          navLabel: key === unspecKey ? '—' : key,
          items: sortedItems,
        };
      });
    }

    if (sortBy === 'duration-desc' || sortBy === 'duration-asc') {
      const categories = [
        { id: 'dur-under-500', navLabel: '< 500 pal.', min: 0, max: 500 },
        { id: 'dur-500-1k', navLabel: '500-1k pal.', min: 500, max: 1000 },
        { id: 'dur-1k-2k', navLabel: '1k-2k pal.', min: 1000, max: 2000 },
        { id: 'dur-over-2k', navLabel: '> 2k pal.', min: 2000, max: Infinity },
      ];

      const orderedCategories = sortBy === 'duration-desc' ? [...categories].reverse() : categories;
      const groups: NavGroupItem<GeneratedTextItem>[] = [];

      orderedCategories.forEach(cat => {
        const groupItems = generatedTexts.filter(tItem => {
          const w = tItem.wordCount || 0;
          return w >= cat.min && w < cat.max;
        }).sort((a, b) => {
          const wA = a.wordCount || 0;
          const wB = b.wordCount || 0;
          return sortBy === 'duration-desc' ? wB - wA : wA - wB;
        });

        if (groupItems.length > 0) {
          groups.push({
            id: cat.id,
            title: cat.navLabel,
            navLabel: cat.navLabel,
            items: groupItems,
          });
        }
      });

      return groups;
    }

    return [];
  }, [generatedTexts, sortBy, t.yearUnspecified]);

  // Sincroniza o primeiro grupo ativo quando a tela abre ou os grupos mudam
  useEffect(() => {
    if ((currentScreen === 'history-audiobooks' || currentScreen === 'history') && audiobooksNavGroups.length > 0) {
      if (!audiobooksNavGroups.some(g => g.id === activeNavGroupId)) {
        setActiveNavGroupId(audiobooksNavGroups[0].id);
      }
    } else if (currentScreen === 'history-texts' && textsNavGroups.length > 0) {
      if (!textsNavGroups.some(g => g.id === activeNavGroupId)) {
        setActiveNavGroupId(textsNavGroups[0].id);
      }
    }
  }, [currentScreen, audiobooksNavGroups, textsNavGroups, activeNavGroupId]);

  // Scroll Spy: detecta a seção ativa conforme a rolagem do container principal
  useEffect(() => {
    // A Biblioteca (todas as abas) usa a mesma lista agrupada de "Ver todos"
    if (currentScreen !== 'history-audiobooks' && currentScreen !== 'history-texts' && currentScreen !== 'history') return;
    const container = mainScrollRef.current;
    if (!container) return;

    const currentGroups = currentScreen === 'history-texts' ? textsNavGroups : audiobooksNavGroups;

    const handleScroll = () => {
      if (isManualScrollingRef.current) return;
      if (currentGroups.length === 0) return;

      const containerRect = container.getBoundingClientRect();
      const triggerY = containerRect.top + 160;

      if (container.scrollTop > 0 && container.scrollTop + container.clientHeight >= container.scrollHeight - 30) {
        setActiveNavGroupId(currentGroups[currentGroups.length - 1].id);
        return;
      }

      let currentGroup = currentGroups[0].id;
      for (let i = 0; i < currentGroups.length; i++) {
        const g = currentGroups[i];
        const el = document.getElementById(`group-section-${g.id}`);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= triggerY) {
            currentGroup = g.id;
          } else {
            break;
          }
        }
      }

      setActiveNavGroupId(prev => (prev !== currentGroup ? currentGroup : prev));
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    // Ao abrir a tela ou trocar de aba (sem rolagem): a letra em exibição, e não a da última vez
    const aoAbrir = window.setTimeout(handleScroll, 450);
    return () => { window.clearTimeout(aoAbrir); container.removeEventListener('scroll', handleScroll); };
  }, [currentScreen, audiobooksNavGroups, textsNavGroups]);

  // Scroll suave ao clicar em uma letra do Scrubber
  const handleScrollToGroup = (groupId: string) => {
    setActiveNavGroupId(groupId);
    const container = mainScrollRef.current;
    const target = document.getElementById(`group-section-${groupId}`);
    if (!container || !target) return;

    const containerRect = container.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();

    const targetScrollTop = container.scrollTop + (targetRect.top - containerRect.top) - 80;

    isManualScrollingRef.current = true;
    container.scrollTo({
      top: Math.max(0, targetScrollTop),
      behavior: 'smooth',
    });

    setTimeout(() => {
      isManualScrollingRef.current = false;
    }, 600);
  };

  // Garante que o item ativo da barra de navegação permaneça visível se houver overflow
  useEffect(() => {
    if (!activeNavGroupId) return;
    const activeEl = document.getElementById(`nav-item-${activeNavGroupId}`);
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [activeNavGroupId]);

  // Menus de Contexto Flutuantes (Opções de Audiobook e Texto) e Âncoras de Pop-ups Morphing
  const [activeBookMenu, setActiveBookMenu] = useState<{ item: HistoryItem; anchorEl: HTMLElement; mode?: 'options' | 'details' | 'generate-text' | 'confirm-delete'; direction?: 1 | -1 } | null>(null);
  const [activeTextMenu, setActiveTextMenu] = useState<{ item: GeneratedTextItem; anchorEl: HTMLElement; mode?: 'options' | 'details' | 'preview' | 'confirm-delete'; direction?: 1 | -1 } | null>(null);
  const [sortMenuAnchor, setSortMenuAnchor] = useState<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Estados e Referências para a Tela "Editar" (Screenshots 2, 3 e 4)
  const [editingBook, setEditingBook] = useState<HistoryItem | null>(null);
  /** "Editar dados": os outros arquivos da obra, que recebem os mesmos dados ao salvar */
  const [editingWorkIds, setEditingWorkIds] = useState<string[]>([]);
  const [editingFileId, setEditingFileId] = useState<string | null>(null);
  const [editBookTitle, setEditBookTitle] = useState('');
  const [editBookAuthor, setEditBookAuthor] = useState('');
  const [editBookCategory, setEditBookCategory] = useState('');
  const [editBookSubgenre, setEditBookSubgenre] = useState('');
  const [editBookNarrator, setEditBookNarrator] = useState('');
  const [editBookLanguage, setEditBookLanguage] = useState('');
  const [editBookYear, setEditBookYear] = useState('');
  const [editBookVoice, setEditBookVoice] = useState('');
  const [editBookFileType, setEditBookFileType] = useState<AudioFormat>('m4b');
  const [editBookGenerateSyncText, setEditBookGenerateSyncText] = useState(true);
  const [editBookRequiresTranslation, setEditBookRequiresTranslation] = useState(false);
  const [editBookCover, setEditBookCover] = useState<string | undefined>(undefined);
  const [editCoverColor, setEditCoverColor] = useState<string>('#64748B');
  const [editBookDescription, setEditBookDescription] = useState('');
  const [editBookChapters, setEditBookChapters] = useState<ChapterItem[]>([]);
  const [editBookPronunciationMap, setEditBookPronunciationMap] = useState<{ original: string; replacement: string }[]>([]);
  const [pronOrigInput, setPronOrigInput] = useState('');
  const [pronRepInput, setPronRepInput] = useState('');
  const [previewChapter, setPreviewChapter] = useState<ChapterItem | null>(null);
  const [previewChapterAnchor, setPreviewChapterAnchor] = useState<HTMLElement | null>(null);
  const [editBookHasTranscript, setEditBookHasTranscript] = useState(false);
  const [editBookTranscriptFileName, setEditBookTranscriptFileName] = useState<string | undefined>(undefined);
  const editBookCoverInputRef = useRef<HTMLInputElement>(null);
  const editBookTranscriptInputRef = useRef<HTMLInputElement>(null);

  const pronTagsScrollRef = useRef<HTMLDivElement>(null);
  const isDraggingPronTags = useRef(false);
  const pronStartX = useRef(0);
  const pronScrollLeftPos = useRef(0);

  useEffect(() => {
    const el = pronTagsScrollRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [editBookPronunciationMap.length]);

  const handlePronMouseDown = (e: React.MouseEvent) => {
    isDraggingPronTags.current = true;
    pronStartX.current = e.pageX - (pronTagsScrollRef.current?.offsetLeft || 0);
    pronScrollLeftPos.current = pronTagsScrollRef.current?.scrollLeft || 0;
  };
  const handlePronMouseLeaveOrUp = () => {
    isDraggingPronTags.current = false;
  };
  const handlePronMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingPronTags.current || !pronTagsScrollRef.current) return;
    e.preventDefault();
    const x = e.pageX - (pronTagsScrollRef.current?.offsetLeft || 0);
    const walk = (x - pronStartX.current) * 1.5;
    pronTagsScrollRef.current.scrollLeft = pronScrollLeftPos.current - walk;
  };

  const handleStartEditFile = (file: AppFile) => {
    setEditingFileId(file.id);
    setEditingBook(null);
    setEditBookTitle(file.title || 'Desconhecido');
    setEditBookAuthor(file.author || 'Desconhecido');
    setEditBookCategory(file.genre || '');
    setEditBookSubgenre(file.subgenre || '');
    setEditBookNarrator(file.narrator || '');
    setEditBookLanguage(normalizeLanguageName(file.language));
    setEditBookYear(file.year || '');
    setEditBookVoice(effectiveVoice(file, defaultVoice));
    setEditBookFileType(file.fileType || (fileTypeOption === 'ask' ? 'm4b' : fileTypeOption));
    setEditBookGenerateSyncText(file.generateSyncText !== undefined ? file.generateSyncText : true);
    setEditBookRequiresTranslation(Boolean(file.requiresTranslation));
    setEditBookCover(file.customCover || file.cover);
    setEditCoverColor(coverColorsMap[file.id] || file.coverColor || getGenericCoverColor(file.cover, file.title, file.author));
    setEditBookDescription(file.description || '');
    setEditBookChapters(
      file.chapters && file.chapters.length > 0
        ? file.chapters.map(c => ({ ...c }))
        : [
            { id: 'c-1', title: 'Capítulo 1 - Início', duration: file.durationEst || '0:00' }
          ]
    );
    setEditBookHasTranscript(Boolean(file.filename || file.name));
    setEditBookTranscriptFileName(file.filename || file.name);
    setEditBookPronunciationMap(file.pronunciationMap ? [...file.pronunciationMap] : []);
    setPronOrigInput('');
    setPronRepInput('');
    navigateTo('edit-audiobook');
  };

  const handleStartEditWork = (items: HistoryItem[]) => {
    const base = items.find(i => !i.kind || i.kind === 'audiobook') || items.find(i => i.kind === 'ebook') || items[0];
    if (!base) return;
    // O que falta no arquivo principal vem dos outros
    const de = <K extends keyof HistoryItem>(k: K) => base[k] || items.find(i => i[k])?.[k];
    handleStartEditBook({ ...base, genre: de('genre') as string, subgenre: de('subgenre'), year: de('year'), description: de('description'), cover: de('cover'), customCover: de('customCover') });
    setEditingWorkIds(items.filter(i => i.id !== base.id).map(i => i.id));
  };
  const handleStartEditBook = (book: HistoryItem) => {
    setEditingWorkIds([]);
    setEditingBook(book);
    setEditingFileId(null);
    setEditBookTitle(book.title || '');
    setEditBookAuthor(book.author || '');
    setEditBookCategory(book.genre || '');
    setEditBookSubgenre(book.subgenre || '');
    setEditBookNarrator(book.narrator || '');
    setEditBookLanguage(normalizeLanguageName(book.language));
    setEditBookYear(book.year || '');
    setEditBookVoice(book.narrator || selectedVoice);
    setEditBookFileType(book.format?.toLowerCase().includes('pasta') ? 'multiple' : audioFormatFromPath(book.path || book.format));
    setEditBookGenerateSyncText(Boolean(book.hasTranscript));
    setEditBookRequiresTranslation(false);
    setEditBookCover(book.customCover || book.cover);
    setEditCoverColor(book.coverColor || getGenericCoverColor(book.cover, book.title, book.author));
    setEditBookDescription(book.description || '');
    setEditBookChapters(
      book.chapters && book.chapters.length > 0
        ? book.chapters.map(c => ({ ...c }))
        : []
    );
    setEditBookHasTranscript(Boolean(book.hasTranscript));
    setEditBookTranscriptFileName(book.transcriptFileName || (book.hasTranscript ? `${book.title}.epub` : undefined));
    setEditBookPronunciationMap(book.pronunciationMap ? [...book.pronunciationMap] : []);
    setPronOrigInput('');
    setPronRepInput('');
    if (activeBookMenu?.anchorEl) {
      clearButtonCoverAnchorCache(activeBookMenu.anchorEl);
    }
    setActiveBookMenu(null);
    navigateTo('edit-audiobook');
    if (book.path && (!book.kind || book.kind === 'audiobook')) {
      studioTool<any>('audio_info', { audio: book.path }).then(r => {
        if (r?.ok && r.chapters?.length) setEditBookChapters((r.chapters || []).map((c: any, i: number) => ({ id: `cap-${i + 1}`, title: c.title || `Capítulo ${i + 1}`, start: Number(c.start) || 0, end: Number(c.end) || 0, duration: Math.max(0, (c.end || 0) - (c.start || 0)) })));
      }).catch(() => undefined);
    }
    // Confere no próprio arquivo se ele tem texto sincronizado (o registro pode estar desatualizado)
    if (book.path) {
      fetch('/api/sync-text-status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: book.path }) })
        .then(r => r.json())
        .then((st: { exists?: boolean; embedded?: boolean; files?: string[] }) => {
          if (!st?.exists) return;
          const lrc = (st.files || []).find(f => /\.lrc$/i.test(f));
          const has = Boolean(st.embedded || (st.files && st.files.length > 0));
          setEditBookHasTranscript(has);
          setEditBookTranscriptFileName(st.embedded ? undefined : lrc ? lrc.split(/[\\/]/).pop() : undefined);
          if (has) setEditBookGenerateSyncText(true);
          if (has !== Boolean(book.hasTranscript)) {
            setHistory(prev => prev.map(h => h.id === book.id ? { ...h, hasTranscript: has } : h));
          }
        })
        .catch(() => { /* sem servidor: fica o que estava registrado */ });
    }
  };

  const handleSaveBookEdits = async () => {
    const newTitle = editBookTitle.trim() || 'Desconhecido';
    const newAuthor = editBookAuthor.trim() || 'Desconhecido';
    const safeChapters = editBookChapters.length > 0 
      ? editBookChapters 
      : [{ id: 'c-1', title: 'Capítulo 1 - Início', duration: '0:00' }];

    if (editingFileId) {
      setFiles(prev => prev.map(f => {
        if (f.id === editingFileId) {
          return {
            ...f,
            title: newTitle,
            author: newAuthor,
            genre: editBookCategory.trim(),
            subgenre: editBookSubgenre.trim(),
            narrator: editBookNarrator.trim(),
            language: normalizeLanguageName(editBookLanguage),
            isLanguageSelected: true,
            year: editBookYear.trim(),
            voice: editBookVoice,
            fileType: editBookFileType,
            generateSyncText: editBookGenerateSyncText,
            isSyncTextSelected: true,
            requiresTranslation: editBookRequiresTranslation,
            customCover: editBookCover,
            cover: editBookCover || f.cover,
            coverColor: editCoverColor,
            coverColorUser: f.coverColorUser || editCoverColor !== f.coverColor,
            description: editBookDescription,
            chapters: safeChapters,
            pronunciationMap: editBookPronunciationMap,
            // VideoStudio: os dados editados vão para o arquivo baixado ou processado
            ...(f.media ? { media: { ...f.media, opcoes: { ...f.media.opcoes, metadados: {
              ...(f.media.opcoes?.metadados || {}), titulo: newTitle, artista: newAuthor, genero: editBookCategory.trim(),
              data: editBookYear.trim(), descricao: editBookDescription,
            } } } } : {}),
          };
        }
        return f;
      }));
      setCoverColorsMap(prev => ({ ...prev, [editingFileId]: editCoverColor }));
      setEditingFileId(null);
      showToast("Edição salva com sucesso!");
      navigateBack();
      return;
    }

    if (!editingBook) return;

    const outros = history.filter(h => editingWorkIds.includes(h.id));
    const capaNova = editBookCover || getGenericBookCover(newTitle, newAuthor, editCoverColor);
    const updatedBook: HistoryItem = {
      ...editingBook,
      title: newTitle,
      author: newAuthor,
      genre: editBookCategory.trim(),
      subgenre: editBookSubgenre.trim(),
      narrator: editBookNarrator.trim(),
      language: normalizeLanguageName(editBookLanguage),
      year: editBookYear.trim(),
      description: editBookDescription,
      cover: capaNova,
      customCover: editBookCover,
      coverColor: editCoverColor,
      chapters: editBookChapters,
      hasTranscript: editBookHasTranscript,
      transcriptFileName: editBookTranscriptFileName,
      pronunciationMap: editBookPronunciationMap,
    };
    // Os outros arquivos da obra: só os dados do livro (narrador, idioma, capítulos e texto são de cada arquivo). O que
    // vem entre parênteses no fim do título, como o idioma de uma tradução, fica
    const outrosNovos = outros.map((h): HistoryItem => ({
      ...h,
      title: newTitle + (/\s*\([^)]*\)\s*$/.exec(h.title || '')?.[0].trimEnd() || ''),
      author: newAuthor, genre: updatedBook.genre, subgenre: updatedBook.subgenre, year: updatedBook.year,
      description: updatedBook.description, cover: capaNova, customCover: editBookCover, coverColor: editCoverColor,
    }));

    // Grava no arquivo: e-book pelo motor de e-books (EPUB direto; PDF pelo PyMuPDF; os outros pelo Calibre), audiobook
    // pelas etiquetas do áudio. Devolve false quando não há o que gravar (texto ou item sem arquivo)
    const gravar = async (h: HistoryItem, capitulos: ChapterItem[]): Promise<boolean> => {
      if (!h.path || h.kind === 'sync') return false;
      if (['video', 'audio', 'image', 'text'].includes(h.kind as string)) {
        const r: any = await engine('gravar_metadados', { caminho: h.path, campos: { title: h.title, artist: h.author, genre: [h.genre, h.subgenre].filter(Boolean).join(', '), date: h.year || '', comment: h.description || '' }, capa: h.customCover || null });
        if (!r.ok) throw new Error(msg(r.code, r.args) || r.error || 'erro desconhecido');
        return true;
      }
      const r = await fetch('/api/save-audiobook-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filePath: h.path, title: h.title, author: h.author, genre: h.genre, subgenre: h.subgenre, narrator: h.narrator || '',
          language: h.language, year: h.year || '', description: h.description || '', cover: h.customCover, chapters: capitulos,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.success === false || d.fileUpdated === false) throw new Error(d.error || d.message || `HTTP ${r.status}`);
      return true;
    };

    let gravouNoArquivo = false;
    let falhouNoArquivo = false;
    if ([updatedBook, ...outrosNovos].some(h => h.path && h.kind !== 'sync')) showToast('Gravando os dados no arquivo...');
    for (const h of [updatedBook, ...outrosNovos]) {
      try {
        if (await gravar(h, h === updatedBook ? editBookChapters : [])) gravouNoArquivo = true;
      } catch (err) {
        showToast(`Não foi possível gravar no arquivo (${err instanceof Error ? err.message : err}). Os dados ficaram salvos só no app.`);
        falhouNoArquivo = true;
      }
    }

    const novos = new Map([updatedBook, ...outrosNovos].map(h => [h.id, h]));
    setHistory(prev => {
      const next = prev.map(item => novos.get(item.id) || item);
      try {
        safeSet('audiobook_history', JSON.stringify(next));
      } catch (e) {
        console.warn("Erro ao salvar histórico local:", e);
      }
      return next;
    });
    // A página da obra continua aberta nela, mesmo com outro título ou autor
    if (outros.length > 0) setOpenWorkKey(chaveDaObra(updatedBook));

    if (!falhouNoArquivo) showToast(gravouNoArquivo ? 'Dados gravados no arquivo e na Biblioteca.' : 'Dados salvos na Biblioteca (o arquivo não foi encontrado no computador).');
    navigateBack();
  };

  const handleCancelBookEdits = () => {
    setEditingBook(null);
    setEditingFileId(null);
    navigateBack();
  };

  const handleSplitLongChapter = (index: number) => {
    setEditBookChapters(prev => {
      if (!prev[index]) return prev;
      const target = prev[index];
      const content = (target.content || target.snippet || '').trim();
      const paragraphs = content.split('\n\n').filter(p => p.trim());

      let part1Content = '';
      let part2Content = '';

      if (paragraphs.length >= 2) {
        const mid = Math.ceil(paragraphs.length / 2);
        part1Content = paragraphs.slice(0, mid).join('\n\n');
        part2Content = paragraphs.slice(mid).join('\n\n');
      } else if (content.length > 0) {
        const sentences = content.split(/(?<=[.!?…])\s+/);
        const mid = Math.ceil(sentences.length / 2);
        part1Content = sentences.slice(0, mid).join(' ');
        part2Content = sentences.slice(mid).join(' ');
      }

      const baseTitle = target.title.replace(/\s*-\s*Parte\s*\d+$/i, '').trim() || 'Capítulo';
      const part1: ChapterItem = {
        ...target,
        id: `${target.id || 'cap'}-p1`,
        title: `${baseTitle} - Parte 1`,
        content: part1Content,
        snippet: part1Content.slice(0, 500)
      };
      const part2: ChapterItem = {
        id: `cap-${Date.now()}-p2`,
        title: `${baseTitle} - Parte 2`,
        content: part2Content,
        snippet: part2Content.slice(0, 500)
      };

      const next = [...prev];
      next.splice(index, 1, part1, part2);
      return next;
    });
    showToast("Capítulo dividido automaticamente em 2 partes menores!");
  };

  // Estados e Handlers para a Tela "Editar Texto"
  const [editingText, setEditingText] = useState<GeneratedTextItem | null>(null);
  const [editTextTitle, setEditTextTitle] = useState('');
  const [editTextAuthor, setEditTextAuthor] = useState('');
  const [editTextColor, setEditTextColor] = useState<string>('#F97316');
  const [editTextGenre, setEditTextGenre] = useState('');
  const [editTextTone, setEditTextTone] = useState('');
  const [editTextContent, setEditTextContent] = useState('');

  const handleStartEditText = (item: GeneratedTextItem) => {
    setEditingText(item);
    setEditTextTitle(item.title || '');
    setEditTextAuthor(item.author || '');
    setEditTextColor(item.coverColor || getGenericCoverColor(item.cover, item.title, item.author));
    setEditTextGenre(item.genre || '');
    setEditTextTone(item.tone || '');
    setEditTextContent(item.content || '');
    if (activeTextMenu?.anchorEl) {
      clearButtonCoverAnchorCache(activeTextMenu.anchorEl);
    }
    setActiveTextMenu(null);
    navigateTo('edit-text');
  };

  const handleSaveTextEdits = () => {
    if (!editingText) return;
    const words = editTextContent.trim().split(/\s+/).filter(Boolean).length;
    setGeneratedTexts(prev => {
      const updated = prev.map(t => {
        if (t.id === editingText.id) {
          const finalTitle = editTextTitle.trim() || t.title;
          const finalAuthor = editTextAuthor.trim() || t.author || 'Canal desconhecido';
          return {
            ...t,
            title: finalTitle,
            author: finalAuthor,
            genre: editTextGenre.trim() || t.genre,
            tone: editTextTone.trim() || t.tone,
            content: editTextContent,
            wordCount: words,
            coverColor: editTextColor,
            cover: getGenericTextCover(finalTitle, finalAuthor, editTextColor)
          };
        }
        return t;
      });
      try {

      } catch (e) {
        console.warn("Erro ao salvar textos locais:", e);
      }
      return updated;
    });
    showToast("Texto editado e salvo com sucesso!");
    navigateBack();
  };

  const handleCancelTextEdits = () => {
    setEditingText(null);
    navigateBack();
  };

  const closeAllPopups = useCallback(() => {
    if (sortMenuTimeoutRef.current) {
      clearTimeout(sortMenuTimeoutRef.current);
    }
    if (activeSettingSelector?.triggerEl) {
      clearButtonCoverAnchorCache(activeSettingSelector.triggerEl);
    }
    if (activeBookMenu?.anchorEl) {
      clearButtonCoverAnchorCache(activeBookMenu.anchorEl);
    }
    if (activeTextMenu?.anchorEl) {
      clearButtonCoverAnchorCache(activeTextMenu.anchorEl);
    }
    if (sortMenuAnchor) {
      clearButtonCoverAnchorCache(sortMenuAnchor);
    }
    if (previewChapterAnchor) {
      clearButtonCoverAnchorCache(previewChapterAnchor);
    }
    if (cancelModalAnchor) {
      clearButtonCoverAnchorCache(cancelModalAnchor);
    }
    if (conversionAnchor) {
      clearButtonCoverAnchorCache(conversionAnchor);
    }
    if (translationAnchor) {
      clearButtonCoverAnchorCache(translationAnchor);
    }
    if (viewingTextAnchor) {
      clearButtonCoverAnchorCache(viewingTextAnchor);
    }
    setActiveSettingSelector(null);
    setActiveBookMenu(null);
    setActiveTextMenu(null);
    setSortMenuAnchor(null);

    setPreviewChapterAnchor(null);
    setPreviewChapter(null);
    setCancelModalAnchor(null);
    setShowCancelModal(false);
    setConversionAnchor(null);
    setTranslationAnchor(null);
    setShowTranslationModal(false);
    setViewingTextAnchor(null);
    setViewingTextModal(null);
  }, [activeSettingSelector, activeBookMenu, activeTextMenu, sortMenuAnchor, previewChapterAnchor, cancelModalAnchor, conversionAnchor, translationAnchor, viewingTextAnchor]);

  // Folhas e confirmações abertas: o voltar do sistema (e o gesto da borda) as fecha antes de trocar de tela
  useBackLayer(showTranslationModal, () => setShowTranslationModal(false));
  useBackLayer(Boolean(viewingTextModal), () => setViewingTextModal(null));

  // A navegação e os componentes do esqueleto avisam com "close-all-popups": fecha também os pop-ups do app
  useEffect(() => {
    window.addEventListener('close-all-popups', closeAllPopups);
    return () => window.removeEventListener('close-all-popups', closeAllPopups);
  }, [closeAllPopups]);

  // Arquivos de um item no computador. Audiobooks antigos (sem a lista) usam o caminho do áudio; no formato
  // "um arquivo por capítulo", a pasta "(Audiobook)" onde os capítulos estão.
  const filesOfBook = (b: HistoryItem): string[] => {
    if (b.files && b.files.length > 0) {
      const pastas = new Set<string>();
      for (const f of b.files) {
        const pasta = f.replace(/[\\/][^\\/]+$/, '');
        if (/\(Audiobook\)( \(\d+\))?$/.test(pasta)) pastas.add(pasta);
      }
      return pastas.size > 0 ? [...pastas] : b.files;
    }
    if (!b.path) return [];
    const pasta = b.path.replace(/[\\/][^\\/]+$/, '');
    return /\(Audiobook\)( \(\d+\))?$/.test(pasta) ? [pasta] : [b.path];
  };
  const filesOfText = (tx: GeneratedTextItem): string[] => tx.files || [];

  // Exclui do computador (para a Lixeira) e avisa o resultado
  const deleteFromDisk = async (paths: string[], what: string) => {
    if (paths.length === 0) { showToast(`${what} excluído da Biblioteca.`); return; }
    try {
      const res = await fetch('/api/delete-files', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paths }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `código ${res.status}`);
      showToast(data.skipped?.length
        ? `${what} excluído. Alguns arquivos foram mantidos por não serem deste item.`
        : `${what} excluído e enviado para a Lixeira.`);
    } catch (e) {
      showToast(`${what} saiu da Biblioteca, mas os arquivos não foram excluídos: ${e instanceof Error ? e.message : e}`);
    }
  };

  // Vários itens de uma vez (ex.: todos os arquivos de uma obra)
  const handleDeleteHistoryItems = (ids: string[]) => {
    const set = new Set(ids);
    const itens = history.filter(h => set.has(h.id));
    setHistory(prev => prev.filter(h => !set.has(h.id)));
    deleteFromDisk(itens.flatMap(filesOfBook), itens.length === 1 ? '1 item' : `${itens.length} itens`);
  };
  // Página da obra (Biblioteca › Obras): qual obra está aberta
  const [openWorkKey, setOpenWorkKey] = useState<string>('');

  const handleDeleteHistoryItem = (id: string) => {
    const item = history.find(h => h.id === id);
    setHistory(prev => prev.filter(h => h.id !== id));
    deleteFromDisk(item ? filesOfBook(item) : [], 'Audiobook');
  };

  // Convertidos: modo de seleção para excluir vários itens de uma vez ('book:<id>' ou 'text:<id>')
  const [selectingConverted, setSelectingConverted] = useState(false);
  const [selectedConverted, setSelectedConverted] = useState<string[]>([]);
  const toggleConvertedSelection = (key: string) => {
    setSelectedConverted(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]);
  };
  const exitConvertedSelection = () => {
    setSelectingConverted(false);
    setSelectedConverted([]);
  };
  const deleteSelectedConverted = () => {
    const bookIds = new Set(selectedConverted.filter(k => k.startsWith('book:')).map(k => k.slice(5)));
    const textIds = new Set(selectedConverted.filter(k => k.startsWith('text:')).map(k => k.slice(5)));
    const count = bookIds.size + textIds.size;
    const paths = [
      ...history.filter(h => bookIds.has(h.id)).flatMap(filesOfBook),
      ...generatedTexts.filter(tx => textIds.has(tx.id)).flatMap(filesOfText),
    ];
    if (paths.length > 0) deleteFromDisk(paths, count === 1 ? '1 item' : `${count} itens`);
    if (bookIds.size > 0) {
      setHistory(prev => {
        const updated = prev.filter(h => !bookIds.has(h.id));

        return updated;
      });
    }
    if (textIds.size > 0) {
      setGeneratedTexts(prev => {
        const updated = prev.filter(tx => !textIds.has(tx.id));

        return updated;
      });
    }
    exitConvertedSelection();
    if (paths.length === 0) showToast(count === 1 ? '1 item excluído da Biblioteca.' : `${count} itens excluídos da Biblioteca.`);
  };
  // Sair de Convertidos encerra a seleção
  useEffect(() => {
    if (currentScreen !== 'history' && currentScreen !== 'history-audiobooks' && currentScreen !== 'history-texts') {
      setSelectingConverted(false);
      setSelectedConverted([]);
    }
  }, [currentScreen]);

  const handleDeleteGeneratedText = (id: string) => {
    const item = generatedTexts.find(tx => tx.id === id);
    setGeneratedTexts(prev => prev.filter(t => t.id !== id));
    deleteFromDisk(item ? filesOfText(item) : [], 'Texto');
  };

  // SSE (Server-Sent Events) para Progresso
  useEffect(() => {
    let eventSource: EventSource;
    if (phase === 2) {
      eventSource = new EventSource('/api/progress');
      // Os eventos chegam em rajadas (cada parte narrada, a velocidade a cada 1,5 s por livro): são juntados e
      // aplicados de uma vez a cada ¼ s, numa só atualização da tela
      const fila: any[] = [];
      let agendado: ReturnType<typeof setTimeout> | null = null;
      eventSource.onmessage = (event) => {
        let data: any;
        try { data = JSON.parse(event.data); } catch { return; }
        if (!data || typeof data !== 'object') return;
        fila.push(data);
        if (!agendado) agendado = setTimeout(() => { agendado = null; fila.splice(0).forEach(processarEvento); }, 250);
      };
      const processarEvento = (data: any) => {
        setFiles(prevFiles => {
          const newFiles = prevFiles.map((f): AppFile => {
            if (f.id === data.fileId) {
              if (data.type === 'progress') {
                // Uma porcentagem só para o livro todo (tradução, narração, volume, montagem e texto já embutidos);
                // ao lado do tempo, a contagem da etapa atual (partes narradas, capítulos com volume ajustado...)
                const status: AppFile['status'] = data.status === 'translating' || data.status === 'editing' || data.status === 'syncing' ? data.status : 'processing';
                const hasCount = typeof data.partsTotal === 'number' && data.partsTotal > 0;
                return {
                  ...f,
                  status,
                  progress: typeof data.progress === 'number' ? data.progress : f.progress,
                  stageMessage: data.message || f.stageMessage,
                  syncMessage: status === 'syncing' ? (data.message || f.syncMessage) : undefined,
                  partsDone: hasCount ? data.partsDone : undefined,
                  partsTotal: hasCount ? data.partsTotal : undefined,
                  partsUnit: hasCount ? (data.partsUnit || 'partes') : undefined,
                  isTranslating: status === 'translating',
                  isEditing: status === 'editing',
                };
              } else if (data.type === 'done') {
                // O React pode rodar esta atualização duas vezes (modo de desenvolvimento) e o servidor reenvia o
                // último evento ao reconectar: o que acontece "uma vez por livro" só roda na primeira vez
                const firstDone = !completedFileIdsRef.current.has(f.id);
                completedFileIdsRef.current.add(f.id);
                const bookCover = f.customCover || f.cover || getGenericBookCover(f.title, f.author, f.coverColor);
                if (firstDone) {
                triggerHistoryCoverBadge(bookCover, f.title);

                // Adiciona imediatamente este audiobook concluído ao histórico
                const completedHistoryItem: HistoryItem = {
                  id: `book-${f.id}`,
                  title: f.title,
                  author: f.author,
                  genre: f.genre,
                  subgenre: f.subgenre,
                  narrator: f.narrator || voiceName(effectiveVoice(f, defaultVoice)) || undefined,
                  language: normalizeLanguageName(f.language),
                  date: new Date().toLocaleString(interfaceLang),
                  createdAt: Date.now(),
                  status: 'success',
                  cover: bookCover,
                  coverColor: f.coverColor,
                  path: (data.paths && data.paths.length > 0) ? data.paths[0] : (f.generatedPaths?.[0] || outputFolder),
                  // Arquivos do audiobook (o texto salvo na biblioteca vira um item próprio em Textos)
                  files: (data.paths || []).filter((p: string) => !/\.(lrc|srt|vtt)$|\.sync\.json$/i.test(p)),
                  duration: data.finalDuration || f.durationEst,
                  size: data.finalSize || f.audioSizeEst,
                  // Texto sincronizado gerado junto: nos metadados do arquivo e/ou como .lrc na pasta
                  hasTranscript: Boolean(data.syncText?.embedded || data.syncText?.savedToLibrary),
                  transcriptFileName: data.syncText?.embedded
                    ? undefined
                    : (data.syncText?.files || []).find((p: string) => /\.lrc$/i.test(p))?.split(/[\\/]/).pop(),
                };
                setHistory(prev => prev.some(h => h.id === completedHistoryItem.id) ? prev : [completedHistoryItem, ...prev]);
                if (data.syncText?.savedToLibrary && data.syncText.content) {
                  addSyncTextToLibrary(f.title, f.author, f.coverColor, data.syncText.content, data.syncText.wordCount, data.syncText.files);
                }
                const faltando = (data.missingMetadata || []).map((c: string) => METADATA_LABELS[c] || c).join(', ');
                showToast(faltando
                  ? `"${f.title}" concluído, mas não foi possível gravar no arquivo: ${faltando}.`
                  : data.syncTextError
                    ? `"${f.title}" está pronto, mas o texto sincronizado falhou. Para tentar de novo, use "Gerar texto" na Biblioteca.`
                    : data.syncText?.fallbackToLibrary
                    ? `"${f.title}" concluído! Este formato não guarda texto: ele foi salvo na biblioteca.`
                    : `"${f.title}" concluído com sucesso e adicionado à Biblioteca!`);

                // Remove da lista para sumir ao concluir a conversão conforme solicitado pelo usuário
                setTimeout(() => {
                  setFiles(prev => {
                    const remaining = prev.filter(item => item.id !== f.id);
                    if (remaining.length === 0) {
                      setPhase(0);
                    }
                    return remaining;
                  });
                }, 1000);
                }

                return { 
                  ...f, 
                  progress: 100, 
                  status: 'success', 
                  generatedPaths: data.paths,
                  audioSizeEst: data.finalSize || f.audioSizeEst,
                  durationEst: data.finalDuration || f.durationEst
                };
              } else if (data.type === 'speed') {
                return { ...f, speedBps: typeof data.bytesPerSec === 'number' ? data.bytesPerSec : f.speedBps };
              } else if (data.type === 'error') {
                return { ...f, status: 'error', errorMessage: data.error, errorDetails: data.details, failedPart: data.failedPart === 'sync' ? 'sync' : data.failedPart === 'translation' && languageCode(f.language) ? 'translation' : undefined, errorOutputs: Array.isArray(data.outputs) ? data.outputs : undefined };
              }
            }
            return f;
          });

          const allDone = newFiles.every(f => f.status === 'success' || f.status === 'error');
          if (allDone && newFiles.length > 0) {
            const hasErrors = newFiles.some(f => f.status === 'error');
            if (hasErrors) {
              showToast(t.completedErrors);
            }
          }
          return newFiles;
        });
      };
    }
    return () => {
      if (eventSource) eventSource.close();
    };
  }, [phase, interfaceLang]);

  // ----- VideoStudio: preferências das tags (Ajustes) -----
  const [videoPrefsRaw, setVideoPrefsRaw] = useState<any>(() => ({ acaoLink: 'baixar_video', formatoVideo: 'mp4', formatoAudio: 'mp3', qualidadeMax: 0, modelo: 'small', simultaneos: 3, cookies: '', ...loadJSON<any>('studio_prefs', {}) }));
  const setVideoPref = (k: string, v: any) => setVideoPrefsRaw((p: any) => { const n = { ...p, [k]: v }; saveJSON('studio_prefs', n); return n; });
  const videoPrefs: StudioPrefs & { simultaneos: number; cookies: string } = { ...videoPrefsRaw, idioma: (interfaceLang || 'pt').slice(0, 2) };
  const videoPrefsRef = useRef(videoPrefs);
  videoPrefsRef.current = videoPrefs;

  const prepareMedia = (base: Partial<MediaItem>): MediaItem => {
    const item = { id: Math.random().toString(), status: 'ready', opcoes: {}, acao: 'baixar_video', adicionadoEm: Date.now(), titulo: '', tipo: 'video', ...base } as MediaItem;
    item.acao = acaoPadrao(item, videoPrefsRef.current);
    item.opcoes = opcoesPadrao(item, item.acao, videoPrefsRef.current);
    return item;
  };

  const newMediaCard = (id: string, title: string, extra: Partial<AppFile> = {}): AppFile => ({
    id, filename: title, title, author: '', genre: '', subgenre: '', narrator: '', language: 'Português (Brasil)',
    sizeStr: '', durationEst: '', processingTimeEst: '', status: 'idle', progress: 0, translationProgress: 0, editingProgress: 0,
    isTranslating: false, isEditing: false, requiresTranslation: false, partsTotal: 1, partsDone: 0,
    metadataStatus: 'loading', coverColor: getGenericCoverColor(undefined, title), kind: 'audio', ...extra,
  } as AppFile);

  const linkCard = (d: any): AppFile => {
    const media = prepareMedia({
      origem: 'link', url: d.url, titulo: d.titulo || d.url, canal: d.canal, site: d.site, duracao: d.duracao, data: d.data,
      miniatura: d.miniatura, soAudio: d.so_audio, fotos: d.fotos, raso: d.raso, playlist: d.playlist, aoVivo: d.ao_vivo,
      qualidades: d.qualidades, legendas: d.legendas, capitulos: d.capitulos, analise: d.analise, descricao: d.descricao,
      artista: d.artista, album: d.album, genero: d.genero, idioma: d.idioma,
      tipo: d.fotos ? 'imagem' : d.so_audio ? 'audio' : 'video',
    } as any);
    return newMediaCard(Math.random().toString(), media.titulo, {
      author: d.canal || '', cover: d.miniatura ? thumbUrl(d.miniatura) : undefined, metadataStatus: 'loaded', metadataPartial: true,
      media, action: media.acao as any, durationEst: fmtDuracao(d.duracao), description: d.descricao || undefined, year: d.data || undefined,
    });
  };

  /** Links colados no Estúdio: cada link vira um card; playlists viram vários */
  const addLinks = async (text: string) => {
    const found = (text.match(/(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi) || []).map(l => l.replace(/[),.;]+$/, ''));
    const links = [...new Set(found)];
    if (!links.length) { showToast('Nenhum link encontrado.'); return 0; }
    const novos: AppFile[] = [];
    for (const url of links) {
      if (filesRef.current.some(f => f.media?.url === url && f.status !== 'success')) continue;
      const id = Math.random().toString();
      novos.push(newMediaCard(id, url, { media: { id, origem: 'link', url, titulo: url, status: 'analyzing', tipo: 'video', acao: 'baixar_video', opcoes: {} } as any }));
      engine('analisar', { url, cookies: videoPrefsRef.current.cookies || null }).then((r: any) => {
        if (!filesRef.current.some(f => f.id === id)) return;
        if (!r.ok) { updateFile(id, { metadataStatus: 'error', errorMessage: msg(r.code, r.args) || r.error || 'Não foi possível abrir esse link.' }); return; }
        const cards: AppFile[] = (r.itens || []).map(linkCard);
        // O primeiro herda o id do card "carregando": ele se atualiza no lugar em vez de sumir e surgir outro
        if (cards[0]) cards[0] = { ...cards[0], id, media: cards[0].media ? { ...cards[0].media, id } : cards[0].media };
        setFiles(prev => { const i = prev.findIndex(x => x.id === id); if (i < 0) return prev; const c = [...prev]; c.splice(i, 1, ...cards); return c; });
        if (r.playlist) showToast(`${r.playlist}: ${cards.length} itens`);
      });
    }
    setFiles(prev => [...novos, ...prev]); // os novos entram no topo, na ordem em que foram colados
    setPhase(prev => (prev === 2 ? 2 : 1));
    navigateTo('converter');
    return links.length;
  };

  // Upload e Extração de Metadados
  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const allFiles = event.target.files ? Array.from(event.target.files) : [];
    const selectedFiles = allFiles.filter(f => ACCEPTED_EXT.test(f.name) && f.size > 0);
    const rejected = allFiles.length - selectedFiles.length;
    if (rejected > 0) {
      showToast(rejected === 1 ? 'Um arquivo foi ignorado: use vídeos, áudios, imagens ou legendas.' : `${rejected} arquivos foram ignorados: use vídeos, áudios, imagens ou legendas.`);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (selectedFiles.length === 0) return;

    const newFiles: AppFile[] = [];
    for (const file of selectedFiles) {
      const title = file.name.replace(/\.[^/.]+$/, '') || 'Desconhecido';
      const newFile = newMediaCard(Math.random().toString(), title, {
        filename: file.name, sizeStr: (file.size / (1024 * 1024)).toFixed(2) + ' MB', fileObj: file, action: 'converter' as any,
      });
      newFiles.push(newFile);
      loadStudioInfo(newFile, file, updateFile, (m) => prepareMedia(m));
    }

    setFiles(prev => [...newFiles, ...prev]); // os novos entram no topo da lista
    setPhase(prev => (prev === 2 ? 2 : 1));
    navigateTo('converter');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleStartConversion = () => {
    // Se estiver na fase 2 e houver arquivos pendentes, converter apenas os pendentes
    const targetFiles = (phase === 2) 
      ? files.filter(f => f.status === 'idle') 
      : files;

    if (targetFiles.length === 0) return;
    if (targetFiles.some(f => f.metadataStatus === 'loading')) {
      showToast('Espere terminar de carregar os dados dos arquivos para começar.');
      return;
    }
    // "Perguntar sempre": o que não foi escolhido no card é pedido antes de começar
    const faltando = targetFiles.find(f => {
      const a = actionOf(f);
      if (a === 'audiobook') return (defaultVoice === 'ask' && !f.voice) || (fileTypeOption === 'ask' && !f.fileType);
      if (a === 'translate') return (trTarget === 'ask' && !f.studio?.targetLang) || (trEngine === 'ask' && !f.studio?.engine);
      if (a === 'sync' && (f.studio?.syncMode || 'ambos') !== 'audio') return !f.studio?.pairedPath && !(f.studio?.pairedId && files.some(x => x.id === f.studio?.pairedId));
      return false;
    });
    if (faltando) {
      const a = actionOf(faltando);
      if (a === 'sync') { showToast(`Carregue o e-book de "${faltando.title}" na tag "E-book" (ou use o modo "Só o áudio").`); return; }
      const qual = a === 'audiobook' ? (defaultVoice === 'ask' && !faltando.voice ? 'a voz' : 'o formato') : (trTarget === 'ask' && !faltando.studio?.targetLang ? 'o idioma' : 'como traduzir');
      showToast(`Escolha ${qual} de "${faltando.title}" na tag do card (está em "Perguntar sempre" nos Ajustes).`);
      return;
    }
    // Ações do BookStudio (traduzir, converter, texto sincronizado...): cada card roda no seu motor
    const studioFiles = targetFiles.filter(f => actionOf(f) !== 'audiobook' && !isStudioRunning(f.id));
    if (studioFiles.length > 0) {
      setPhase(2);
      // Dois trabalhos por vez (no modo leve, um): os outros esperam na fila
      const fila = [...studioFiles];
      const proximo = async (): Promise<void> => { const f = fila.shift(); if (!f) return; await runStudioFile(f, studioDeps()); return proximo(); };
      for (let i = 0; i < (liteMode ? 1 : Math.max(1, Number(videoPrefs.simultaneos) || 2)); i++) void proximo();
    }
    const audiobookTargets = targetFiles.filter(f => actionOf(f) === 'audiobook');
    if (audiobookTargets.length === 0) return;
    handleStartAudiobooks(audiobookTargets);
  };

  const handleStartAudiobooks = (targetFiles: AppFile[]) => {
    if (targetFiles.some(f => f.metadataStatus === 'loading')) {
      showToast('Espere terminar de carregar os dados dos cards para começar.');
      return;
    }

    // Validar campos obrigatórios: Título e Autor
    const invalidFile = targetFiles.find(f => !f.title || !f.title.trim() || !f.author || !f.author.trim());
    if (invalidFile) {
      showToast("Preencha o título de todos os cards antes de começar.");
      handleOpenMetadataModal(invalidFile);
      return;
    }
    // Sem pasta escolhida: usa (e cria, se preciso) a pasta padrão
    ensureOutputFolder().then(folder => {
      if (!folder) {
        showToast('Escolha uma pasta de salvamento em Ajustes › Armazenamento e pastas.');
        navigateTo('settings-storage');
        return;
      }
      // Sem perguntas: cada e-book já tem voz e formato no próprio card (ou herda os padrões dos Ajustes)
      const effectiveVoice = selectedVoice || (defaultVoice !== 'ask' ? defaultVoice : 'pt-BR-AntonioNeural');
      const effectiveFileType: AudioFormat = fileTypeOption === 'ask' ? 'm4b' : fileTypeOption;
      proceedWithConversion(effectiveVoice, effectiveFileType, targetFiles, folder);
    });
  };

  const proceedWithConversion = async (voiceCode: string, fileType: AudioFormat, targetFiles?: AppFile[], folderOverride?: string) => {
    setPhase(2);
    const filesToConvert = targetFiles || files;

    setFiles(prev => prev.map(f => {
      if (filesToConvert.some(tf => tf.id === f.id)) {
        return { ...f, status: 'processing', progress: f.progress || 0 };
      }
      return f;
    }));

    // Sem FFmpeg só o MP3 funciona (os capítulos são juntados direto): os outros formatos viram MP3, com aviso
    let semFfmpeg = false;
    try { semFfmpeg = (await (await fetch('/api/health')).json()).ffmpeg === false; } catch { /* sem resposta: segue */ }
    const formatoFinal = (f: AppFile): AudioFormat => {
      const fmt = f.fileType || fileType;
      return semFfmpeg && fmt !== 'single' && fmt !== 'multiple' ? 'single' : fmt;
    };
    if (semFfmpeg && filesToConvert.some(f => formatoFinal(f) !== (f.fileType || fileType))) {
      showToast('FFmpeg não encontrado: instale o FFmpeg em Ajustes › Sistema e sobre para converter vídeos e áudios.');
    }

    const formData = new FormData();
    filesToConvert.forEach(f => {
      if (f.fileObj) {
        formData.append('files', f.fileObj);
      }
    });
    formData.append('filesInfo', JSON.stringify(filesToConvert.map(f => ({
      id: f.id,
      filename: f.filename,
      title: f.title.trim() || 'Desconhecido',
      author: f.author.trim() || 'Desconhecido',
      genre: f.genre || '',
      subgenre: f.subgenre || '',
      year: f.year || '',
      narrator: f.narrator || voiceName(effectiveVoice(f, voiceCode)),
      language: normalizeLanguageName(f.language),
      voice: effectiveVoice(f, voiceCode),
      translate: f.requiresTranslation,
      cover: f.customCover || f.cover || null,
      // Sem capa no e-book: grava a capa genérica, a mesma cor mostrada no app
      generic_cover: true,
      cover_color: coverColorsMap[f.id] || f.coverColor || '',
      generate_sync_text: f.generateSyncText !== undefined ? f.generateSyncText : true,
      strict_sync_text: true,
      skip_sync_text: Boolean(f.skipSyncText),
      replace_outputs: f.errorOutputs || [],
      fileType: formatoFinal(f),
      chapters: f.chapters || [],
      pronunciationMap: f.pronunciationMap || [],
      pronunciation_map: f.pronunciationMap || []
    }))));
    formData.append('config', JSON.stringify({
      voice: voiceCode,
      outputFolder: folderOverride || outputFolder,
      fileType: fileType,
      file_format: fileType,
      mode_folder: fileType === 'multiple',
      target_lang: 'pt',
      generate_sync_text: generateSyncTextDefault,
      sync_text_destination: syncTextDestination,
      sync_text_granularity: syncTextGranularity,
      audio_quality: audioQuality,
      lite: liteMode
    }));

    const ids = new Set(filesToConvert.map(f => f.id));
    const failAll = (message: string, details: string) => {
      const when = new Date().toLocaleString(interfaceLang);
      const fullDetails = `${details}\n\nEndereço do app: ${window.location.origin}\nQuando: ${when}`;
      setFiles(prev => prev.map(f => ids.has(f.id) ? { ...f, status: 'error', errorMessage: message, errorDetails: fullDetails } : f));
      showToast(message);
    };
    try {
      const res = await fetch('/api/process', { method: 'POST', body: formData });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        let data: any = {};
        try { data = JSON.parse(body); } catch { /* resposta sem JSON */ }
        failAll(
          data.error || `O serviço de conversão recusou o pedido (código ${res.status}). Tente de novo.`,
          `POST /api/process respondeu ${res.status} ${res.statusText}.\nResposta: ${body.slice(0, 1500) || '(vazia)'}`
        );
      } else if (!liteMode) {
        showToast('Com o app em primeiro plano, a conversão tem prioridade e fica mais rápida. Minimizado ou atrás de outras janelas, ela usa um pouco menos para você continuar usando o computador.', { duration: 9000 });
      }
    } catch (e) {
      // Sem resposta nenhuma: o servidor local do app não está rodando (a página continua aberta sem ele)
      const vivo = await fetch('/api/health', { cache: 'no-store' }).then(r => r.ok).catch(() => false);
      const motivo = `POST /api/process falhou sem resposta: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}.\nTeste do servidor (/api/health): ${vivo ? 'respondeu' : 'sem resposta'}.`;
      failAll(vivo
        ? 'A conexão com o serviço local caiu durante o envio do arquivo. Tente de novo; se repetir, veja os detalhes.'
        : 'O serviço local do app não está respondendo, então nada pode ser convertido. Feche esta janela e abra o VideoStudio de novo pelo atalho (ou pelo abrir_no_navegador.bat).',
        motivo);
    }
  };

  const handleCancelProcessing = async () => {
    try {
      await fetch('/api/cancel', { method: 'POST' });
      for (const f of files) if (isStudioRunning(f.id)) await pauseStudioFile(f.id, { update: updateFile });
      setPhase(1);
      // Só os que estavam convertendo voltam para a fila; os já concluídos ficam como estão
      setFiles(prev => prev.map(f => (f.status === 'success' ? f : { ...f, status: 'idle', progress: 0, errorMessage: undefined, errorDetails: undefined, failedPart: undefined, errorOutputs: undefined })));
      setShowCancelModal(false);
      setCancelModalAnchor(null);
      showToast("Conversão cancelada.");
    } catch (e) {
      setShowCancelModal(false);
      setCancelModalAnchor(null);
      showToast("Não foi possível cancelar: o serviço de conversão não respondeu.");
    }
  };

  const handleRetryFile = (file: AppFile) => {
    if (actionOf(file) !== 'audiobook') {
      updateFile(file.id, { status: 'idle', errorMessage: undefined, errorDetails: undefined });
      void runStudioFile({ ...file, status: 'idle' }, studioDeps());
      return;
    }
    setFiles(prev => prev.map(f => f.id === file.id ? { ...f, status: 'processing', progress: 0, errorMessage: undefined, errorDetails: undefined, failedPart: undefined, errorOutputs: undefined } : f));
    const retryVoice = effectiveVoice(file, defaultVoice);
    const effectiveFileType: AudioFormat = (file.fileType || (fileTypeOption === 'ask' ? 'm4b' : fileTypeOption)) as any;
    proceedWithConversion(retryVoice, effectiveFileType, [file]);
    showToast(`Reiniciando conversão de "${file.title}"...`);
  };

  // A tradução falhou: segue sem ela, narrando no idioma do livro (a voz passa a ser desse idioma)
  const handleContinueWithoutTranslation = (file: AppFile) => {
    const semTraducao: AppFile = { ...file, requiresTranslation: false, translateTo: undefined };
    setFiles(prev => prev.map(f => f.id === file.id ? { ...semTraducao, status: 'processing', progress: 0, errorMessage: undefined, errorDetails: undefined, failedPart: undefined, errorOutputs: undefined } : f));
    const effectiveFileType: AudioFormat = (file.fileType || (fileTypeOption === 'ask' ? 'm4b' : fileTypeOption)) as any;
    proceedWithConversion(effectiveVoice(semTraducao, defaultVoice), effectiveFileType, [semTraducao]);
    showToast(`Convertendo "${file.title}" sem traduzir...`);
  };

  // O texto sincronizado falhou com o áudio pronto: termina sem ele, sem narrar de novo
  const handleContinueWithoutText = (file: AppFile) => {
    const semTexto: AppFile = { ...file, skipSyncText: true };
    setFiles(prev => prev.map(f => f.id === file.id ? { ...semTexto, status: 'processing', progress: 0, errorMessage: undefined, errorDetails: undefined, failedPart: undefined, errorOutputs: undefined } : f));
    const effectiveFileType: AudioFormat = (file.fileType || (fileTypeOption === 'ask' ? 'm4b' : fileTypeOption)) as any;
    proceedWithConversion(effectiveVoice(semTexto, defaultVoice), effectiveFileType, [semTexto]);
    showToast(`Terminando "${file.title}" sem o texto sincronizado...`);
  };

  // Tenta de novo, num pedido só, todos os livros que falharam (cada um com a própria voz e formato)
  const handleRetryAllFailed = () => {
    const failed = files.filter(f => f.status === 'error');
    if (failed.length === 0) return;
    const ids = new Set(failed.map(f => f.id));
    setFiles(prev => prev.map(f => ids.has(f.id) ? { ...f, status: 'processing', progress: 0, errorMessage: undefined, errorDetails: undefined, failedPart: undefined, errorOutputs: undefined } : f));
    const effectiveFileType: AudioFormat = fileTypeOption === 'ask' ? 'm4b' : fileTypeOption;
    proceedWithConversion(defaultVoice, effectiveFileType, failed);
    showToast(failed.length === 1 ? `Reiniciando conversão de "${failed[0].title}"...` : `Reiniciando ${failed.length} conversões...`);
  };

  const sendGeneratedTextToConverter = (text: string, title: string) => {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const file = new File([blob], `${title}.txt`, { type: 'text/plain' });

    const fileId = Math.random().toString();
    const newFile: AppFile = {
      id: fileId,
      filename: `${title}.txt`,
      title: title,
      author: 'IA Storyteller',
      genre: 'Ficção',
      subgenre: '',
      narrator: 'IA Storyteller',
      language: 'Português (Brasil)',
      sizeStr: (file.size / 1024).toFixed(1) + ' KB',
      durationEst: '4m 30s',
      processingTimeEst: '15s',
      status: 'idle',
      progress: 0,
      translationProgress: 0,
      editingProgress: 0,
      isTranslating: false,
      isEditing: false,
      requiresTranslation: false,
      partsTotal: 1,
      partsDone: 0,
      fileObj: file,
      metadataStatus: 'loaded',
      generateSyncText: generateSyncTextDefault,
      coverColor: getGenericCoverColor(undefined, title)
    };
    setFiles([newFile]);
    setPhase(1);
    navigateTo('converter');
    showToast(`"${title}" carregado no Estúdio!`);
  };

  // Pesquisa
  const [searchQuery, setSearchQuery] = useState('');

  // Ao sair da tela de pesquisa, limpa a busca para que a barra e pop-ups não apareçam em outros menus
  useEffect(() => {
    if (currentScreen !== 'search' && searchQuery) {
      setSearchQuery('');
    }
  }, [currentScreen, searchQuery]);

  const computedSearchResults = useMemo(() => {
    if (!searchQuery.trim() || searchQuery.trim().toLowerCase() === '//dev') {
      return { books: [], texts: [], total: 0 };
    }
    const q = searchQuery.toLowerCase().trim();
    const books = history.filter(h => 
      (h.title && h.title.toLowerCase().includes(q)) || 
      (h.author && h.author.toLowerCase().includes(q)) || 
      (h.genre && h.genre.toLowerCase().includes(q))
    );
    const texts = generatedTexts.filter(t => 
      (t.title && t.title.toLowerCase().includes(q)) || 
      (t.content && t.content.toLowerCase().includes(q)) || 
      (t.author && t.author.toLowerCase().includes(q)) || 
      (t.genre && t.genre.toLowerCase().includes(q))
    );
    return { books, texts, total: books.length + texts.length };
  }, [searchQuery, history, generatedTexts]);
  const [isDevModeActive, setIsDevModeActive] = useState(() => {
    if (typeof window === 'undefined') return false;
    return safeGet('app_dev_mode') === 'true';
  });
  const [devBackup, setDevBackup] = useState<any | null>(null);
  const [devCrashScreen, setDevCrashScreen] = useState(false);
  const [devShowStack, setDevShowStack] = useState(false);

  const handleExitDevMode = useCallback(() => {
    setIsDevModeActive(false);
    try {
      removeKey('app_dev_mode');
    } catch {}
    if (devBackup) {
      if (devBackup.files !== undefined) setFiles(devBackup.files);
      if (devBackup.history !== undefined) setHistory(devBackup.history);
      if (devBackup.generatedTexts !== undefined) setGeneratedTexts(devBackup.generatedTexts);
      setDevBackup(null);
    } else if (history.length === 0) {
      setHistory(DEFAULT_AUDIOBOOKS);
    }
    showToast("Modo de desenvolvedor encerrado");
  }, [devBackup, history.length, showToast]);

  const handleInjectDevCollection = useCallback(() => {
    setIsDevModeActive(true);
    if (!devBackup) {
      setDevBackup({ files, history, generatedTexts });
    }
    // Obras de teste com várias versões (audiobook, e-book e texto sincronizado), para ver a Biblioteca por obra e a
    // página da obra
    const agora = Date.now();
    const versoes = (base: HistoryItem, i: number): HistoryItem[] => [
      { ...base, id: `dev-ebook-${i}`, kind: 'ebook', ebookFormat: 'epub', path: `C:/VideoStudio/${base.title}/${base.title}.epub`, files: [], size: '1.2 MB', duration: undefined, createdAt: agora - i * 3600_000, date: new Date(agora - i * 3600_000).toLocaleString(interfaceLang) },
      { ...base, id: `dev-ebook-en-${i}`, kind: 'ebook', ebookFormat: 'epub', language: 'Inglês', path: `C:/VideoStudio/${base.title}/${base.title} (en).epub`, files: [], size: '1.1 MB', duration: undefined, createdAt: agora - i * 3600_000 - 600_000, date: new Date(agora - i * 3600_000 - 600_000).toLocaleString(interfaceLang) },
      { ...base, id: `dev-sync-${i}`, kind: 'sync', path: `C:/VideoStudio/${base.title}/${base.title}.lrc`, files: [], size: '220 KB', duration: undefined, hasTranscript: true, createdAt: agora - i * 3600_000 - 1200_000, date: new Date(agora - i * 3600_000 - 1200_000).toLocaleString(interfaceLang) },
    ];
    setHistory([...DEFAULT_AUDIOBOOKS, ...DEFAULT_AUDIOBOOKS.slice(0, 3).flatMap((b, i) => versoes(b, i))]);
    const mockTexts: GeneratedTextItem[] = [
      {
        id: 'mock-dev-text-1',
        title: 'O Mistério da Estrela Cadente',
        author: 'Gael Aldora',
        genre: 'Fantasia',
        tone: 'Narrativo Imersivo',
        wordCount: 1420,
        date: new Date().toLocaleDateString(interfaceLang),
        coverColor: '#9333EA',
        cover: getGenericTextCover('O Mistério da Estrela Cadente', 'Gael Aldora', '#9333EA'),
        content: 'Nas montanhas esquecidas de Aldora, uma centelha de luz cortou os céus noturnos com um estrondo silencioso. Gael observava da torre mais alta, com seu manto ondulando contra a ventania gélida...'
      },
      {
        id: 'mock-dev-text-2',
        title: 'Crônicas do Tempo Perdido',
        author: 'Dra. Helena Vance',
        genre: 'Ficção Científica',
        tone: 'Reflexivo',
        wordCount: 2850,
        date: new Date().toLocaleDateString(interfaceLang),
        coverColor: '#06B6D4',
        cover: getGenericTextCover('Crônicas do Tempo Perdido', 'Dra. Helena Vance', '#06B6D4'),
        content: 'O relógio quântico no centro da estação orbital começou a retroceder três segundos a cada minuto. A dra. Helena sabia que o continuum estava se desfazendo...'
      }
    ];
    setGeneratedTexts(mockTexts);
    try {
      safeSet('app_dev_mode', 'true');
    } catch {}
    setSearchQuery('');
    showToast('Modo Dev: itens de teste adicionados à Biblioteca!');
  }, [devBackup, files, history, generatedTexts, interfaceLang, showToast]);

  const handleToggleDevZeroState = useCallback(() => {
    setIsDevModeActive(true);
    try {
      safeSet('app_dev_mode', 'true');
    } catch {}
    if (history.length > 0 || generatedTexts.length > 0) {
      setDevBackup({ files, history, generatedTexts });
      setHistory([]);
      setGeneratedTexts([]);
      setSearchQuery('');
      showToast('Modo Dev: Biblioteca vazia ativada para teste de Zero-State.');
    } else if (devBackup && (devBackup.history?.length > 0 || devBackup.generatedTexts?.length > 0)) {
      setHistory(devBackup.history || DEFAULT_AUDIOBOOKS);
      setGeneratedTexts(devBackup.generatedTexts || []);
      setSearchQuery('');
      showToast('Modo Dev: Dados originais restaurados do histórico.');
    } else {
      setHistory(DEFAULT_AUDIOBOOKS);
      setSearchQuery('');
      showToast('Modo Dev: Biblioteca restaurada com dados padrão.');
    }
  }, [devBackup, files, history, generatedTexts, showToast]);

  const handleSimulateConversionQueue = useCallback(() => {
    setIsDevModeActive(true);
    try {
      safeSet('app_dev_mode', 'true');
    } catch {}
    if (!devBackup) {
      setDevBackup({ files, history, generatedTexts });
    }
    const mockFiles: AppFile[] = [
      {
        id: 'dev-file-1',
        name: 'Dom Casmurro - Machado de Assis.epub',
        size: 2450000,
        sizeStr: '2.4 MB',
        title: 'Dom Casmurro',
        author: 'Machado de Assis',
        genre: 'Romance Realista',
        language: 'Português (Brasil)',
        year: '1899',
        status: 'processing',
        progress: 46,
        partsDone: 12,
        partsTotal: 25,
        processingTimeEst: '2 min restantes'
      },
      {
        id: 'dev-file-2',
        name: 'O Cortiço - Aluísio Azevedo.pdf',
        size: 5120000,
        sizeStr: '5.1 MB',
        title: 'O Cortiço',
        author: 'Aluísio Azevedo',
        genre: 'Naturalismo',
        language: 'Português (Brasil)',
        year: '1890',
        status: 'syncing',
        syncMessage: 'Sincronizando áudio e texto com IA...',
        progress: 82,
        processingTimeEst: '45s restantes'
      },
      {
        id: 'dev-file-3',
        name: 'Memórias Póstumas - Machado de Assis.epub',
        size: 1850000,
        sizeStr: '1.8 MB',
        title: 'Memórias Póstumas de Brás Cubas',
        author: 'Machado de Assis',
        genre: 'Realismo',
        language: 'Português (Brasil)',
        year: '1881',
        status: 'idle',
        progress: 0,
        processingTimeEst: 'Aguardando fila...'
      }
    ];
    setFiles(mockFiles);
    setPhase(2);
    setSearchQuery('');
    navigateTo('converter');
    showToast('Modo Dev: Fila de processamento em andamento simulada!');
  }, [devBackup, files, history, generatedTexts, showToast]);

  const handleSimulateConversionCompleted = useCallback(() => {
    setIsDevModeActive(true);
    try {
      safeSet('app_dev_mode', 'true');
    } catch {}
    if (!devBackup) {
      setDevBackup({ files, history, generatedTexts });
    }
    const mockFiles: AppFile[] = [
      {
        id: 'dev-file-comp-1',
        name: 'A Arte da Guerra - Sun Tzu.epub',
        size: 1200000,
        sizeStr: '1.2 MB',
        title: 'A Arte da Guerra',
        author: 'Sun Tzu',
        genre: 'Estratégia Militar',
        language: 'Português (Brasil)',
        year: '500 a.C.',
        status: 'success',
        progress: 100,
        durationEst: '2h 15m',
        audioSizeEst: '64 MB'
      },
      {
        id: 'dev-file-comp-2',
        name: 'A Metamorfose - Franz Kafka.epub',
        size: 980000,
        sizeStr: '980 KB',
        title: 'A Metamorfose',
        author: 'Franz Kafka',
        genre: 'Ficção Absurda',
        language: 'Português (Brasil)',
        year: '1915',
        status: 'success',
        progress: 100,
        durationEst: '2h 50m',
        audioSizeEst: '75 MB'
      }
    ];
    setFiles(mockFiles);
    setPhase(3);
    setSearchQuery('');
    navigateTo('converter');
    const firstCover = mockFiles[0].customCover || mockFiles[0].cover || getGenericBookCover(mockFiles[0].title, mockFiles[0].author);
    triggerHistoryCoverBadge(firstCover, mockFiles[0].title);
    showToast('Modo Dev: Conversão concluída com sucesso simulada!');
  }, [devBackup, files, history, generatedTexts, showToast]);

  const handleSimulateConversionError = useCallback(() => {
    setIsDevModeActive(true);
    try {
      safeSet('app_dev_mode', 'true');
    } catch {}
    if (!devBackup) {
      setDevBackup({ files, history, generatedTexts });
    }
    const mockFiles: AppFile[] = [
      {
        id: 'dev-file-err-1',
        name: 'O Cortiço.epub',
        size: 3400000,
        sizeStr: '3.4 MB',
        title: 'O Cortiço',
        author: 'Aluísio Azevedo',
        language: 'Português (Brasil)',
        status: 'error',
        progress: 35,
        errorMessage: 'Falha na conexão com o serviço de síntese neural.',
        requiresTranslation: false
      },
      {
        id: 'dev-file-conv-2',
        name: 'Memórias Póstumas de Brás Cubas.epub',
        size: 4200000,
        sizeStr: '4.2 MB',
        title: 'Memórias Póstumas de Brás Cubas',
        author: 'Machado de Assis',
        language: 'Português (Brasil)',
        status: 'processing',
        progress: 68,
        partsTotal: 12,
        partsDone: 8,
        processingTimeEst: '4 min restante(s)',
        requiresTranslation: false
      }
    ];
    setFiles(mockFiles);
    setPhase(2);
    setSearchQuery('');
    navigateTo('converter');
    showToast('⚠️ [Dev] Simulação de erro na conversão carregada.');
  }, [devBackup, files, history, generatedTexts, showToast]);

  const handleShowWelcomeModal = useCallback(() => {
    setIsDevModeActive(true);
    try {
      safeSet('app_dev_mode', 'true');
    } catch {}
    closeAllPopups();
    setShowWelcomeModal(true);
    setSearchQuery('');
    showToast('Modo Dev: Tela de primeira abertura (Boas-Vindas) exibida!');
  }, [closeAllPopups, showToast]);

  const handleShowInitialConfigModal = useCallback(() => {
    setIsDevModeActive(true);
    try {
      safeSet('app_dev_mode', 'true');
    } catch {}
    closeAllPopups();
    setShowInitialConfigModal(true);
    setSearchQuery('');
    showToast('Modo Dev: Modal de configuração obrigatória exibido!');
  }, [closeAllPopups, showToast]);

  const handleSimulateFirstLaunch = useCallback(() => {
    setIsDevModeActive(true);
    try {
      safeSet('app_dev_mode', 'true');
    } catch {}
    if (!devBackup) {
      setDevBackup({ files, history, generatedTexts });
    }
    setFiles([]);
    setHistory([]);
    setGeneratedTexts([]);
    setRecentSearches([]);
    setPhase(0);
    try {
      removeKey('app_files');
      removeKey('audiobook_history');
      removeKey('audiobook_generated_texts');
      removeKey('recent_searches');
      removeKey('has_seen_welcome_v3');
      removeKey('has_seen_initial_config_v3');
    } catch {}
    setSearchQuery('');
    navigateTo('converter');
    closeAllPopups();
    setShowWelcomeModal(true);
    showToast('Modo Dev: Primeira abertura simulada! O app está como recém-instalado.');
  }, [devBackup, files, history, generatedTexts, closeAllPopups, showToast]);

  const handleTestDevNotifications = useCallback(() => {
    setIsDevModeActive(true);
    try {
      safeSet('app_dev_mode', 'true');
    } catch {}
    setSearchQuery('');
    showToast('🔔 [Dev] Notificação 1: Áudio "A Arte da Guerra" salvo em MP3');
    setTimeout(() => {
      showToast('✨ [Dev] Notificação 2: Texto gerado e sincronizado com sucesso');
    }, 1400);
    setTimeout(() => {
      showToast('⚠️ [Dev] Notificação 3: 1 arquivo requer validação de idioma');
    }, 2800);
  }, [showToast]);

  const handleSimulateFullScreenError = useCallback(() => {
    setIsDevModeActive(true);
    try {
      safeSet('app_dev_mode', 'true');
    } catch {}
    setSearchQuery('');
    setDevCrashScreen(true);
  }, []);

  const devModeOptions = useMemo(() => [
    {
      title: 'Injetar Coleção Completa de Teste',
      desc: 'Adiciona itens com capas para testar a Biblioteca e a Pesquisa.',
      icon: <BookOpen size={16} className="text-winblue shrink-0" />,
      onClick: handleInjectDevCollection,
    },
    {
      title: 'Simular Biblioteca vazia (Zero-State)',
      desc: 'Limpa temporariamente o histórico para validar telas vazias, avisos e botões de atalho.',
      icon: <Trash2 size={16} className="text-amber-400 shrink-0" />,
      onClick: handleToggleDevZeroState,
    },
    {
      title: 'Simular Fila de Conversão em Andamento',
      desc: 'Injeta 3 cards e ativa o processamento animado com progresso e etapas no Estúdio.',
      icon: <RefreshCw size={16} className="text-sky-400 shrink-0" />,
      onClick: handleSimulateConversionQueue,
    },
    {
      title: 'Simular Conversão Concluída com Sucesso',
      desc: 'Ativa a tela de conclusão de conversão com estatísticas e botões de reprodução rápida.',
      icon: <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />,
      onClick: handleSimulateConversionCompleted,
    },
    {
      title: 'Simular Falha na Conversão (Erro de TTS)',
      desc: 'Adiciona um arquivo com falha para validar badges de erro, alertas e tratativas visuais.',
      icon: <AlertCircle size={16} className="text-rose-400 shrink-0" />,
      onClick: handleSimulateConversionError,
    },
    {
      title: 'Exibir Tela de Boas-Vindas (Onboarding)',
      desc: 'Abre a tela de boas-vindas inicial para testes de primeira abertura sem apagar dados.',
      icon: <Sparkles size={16} className="text-amber-300 shrink-0" />,
      onClick: handleShowWelcomeModal,
    },
    {
      title: 'Exibir Modal de Setup Obrigatório',
      desc: 'Abre o modal de configuração inicial para escolha de tipo de arquivo e voz padrão.',
      icon: <SettingsIcon size={16} className="text-indigo-400 shrink-0" />,
      onClick: handleShowInitialConfigModal,
    },
    {
      title: 'Simular Abertura Pela Primeira Vez',
      desc: 'Reseta o estado (fila vazia, sem histórico, sem pesquisas e onboarding aberto), simulando o app recém-instalado.',
      icon: <RotateCcw size={16} className="text-cyan-400 shrink-0" />,
      onClick: handleSimulateFirstLaunch,
    },
    {
      title: 'Simular Computador Fraco',
      desc: 'Finge um computador simples (2 núcleos, 4 GB) para ver a sugestão do modo leve no cabeçalho, nos Ajustes e na configuração inicial.',
      icon: <Feather size={16} className="text-teal-400 shrink-0" />,
      onClick: () => { sugerirModoLeve(simularComputadorFraco(), true); },
    },
    {
      title: 'Simular Atualização Disponível',
      desc: 'Mostra uma versão nova (9.9.9) com novidades e simula o download, a instalação e o reinício, sem baixar nada.',
      icon: <Download size={16} className="text-emerald-400 shrink-0" />,
      onClick: () => { updater.simulateUpdate(); navigateTo('updates'); },
    },
    {
      title: 'Disparar Notificações de Teste',
      desc: 'Emite avisos e notificações sequenciais para testar o sistema de alertas e responsividade.',
      icon: <Bell size={16} className="text-yellow-400 shrink-0" />,
      onClick: handleTestDevNotifications,
    },
    {
      title: 'Simular Tela de Erro Crítico (Crash Screen)',
      desc: 'Dispara a tela de erro em tela cheia para testar diagnóstico, cópia de detalhes e recuperação.',
      icon: <AlertTriangle size={16} className="text-red-500 shrink-0" />,
      onClick: handleSimulateFullScreenError,
    },
  ], [
    handleInjectDevCollection,
    handleToggleDevZeroState,
    handleSimulateConversionQueue,
    handleSimulateConversionCompleted,
    handleSimulateConversionError,
    handleShowWelcomeModal,
    handleShowInitialConfigModal,
    handleSimulateFirstLaunch,
    handleTestDevNotifications,
    handleSimulateFullScreenError,
    updater.simulateUpdate,
    sugerirModoLeve
  ]);

  const currentScreenTitle = useMemo(() => {
    switch (currentScreen) {
      case 'converter': return t.converter;
      case 'search': return t.search;
      case 'history': return t.history;
      case 'history-audiobooks': return t.myAudiobooks;
      case 'history-texts': return t.myTexts;
      case 'other-apps': return t.otherApps;
      case 'help': return t.help;
      case 'help-topic': return HELP_TOPICS.find(tp => tp.id === helpTopicId)?.title || t.help;
      case 'settings': return t.settings;
      case 'settings-interface': return 'Interface';
      case 'settings-conversion': return 'Downloads';
      case 'settings-storage': return t.storageAndFolders;
      case 'settings-ai': return 'Tradução e IA';
      case 'explore': return 'Explorar';
      case 'work': return libraryWorks.find(w => w.key === openWorkKey)?.items[0]?.title || 'Vídeo';
      case 'synopsis': return synopsisStore.get()?.title || 'Descrição';
      case 'settings-about': return 'Sistema e sobre';
      case 'settings-updates': return 'Atualizações';
      case 'updates': return 'Atualizações';
      case 'edit-audiobook': return editingFileId ? 'Editar opções' : editingWorkIds.length ? 'Editar dados' : editingBook?.kind === 'ebook' ? 'Editar' : 'Editar';
      case 'edit-text': return 'Editar texto';
      default: return t.appName;
    }
  }, [currentScreen, t, editingFileId]);

  const getPreviousScreenTitle = useCallback((): string => {
    if (historyStack.length > 0) {
      const prev = historyStack[historyStack.length - 1];
      switch (prev) {
        case 'converter': return t.converter;
        case 'search': return t.search;
        case 'history': return t.history;
        case 'history-audiobooks': return t.myAudiobooks;
        case 'history-texts': return t.myTexts;
        case 'other-apps': return t.otherApps;
        case 'help': return t.help;
        case 'settings': return t.settings;
        case 'settings-interface': return 'Interface';
        case 'settings-conversion': return 'Downloads';
        case 'settings-storage': return t.storageAndFolders;
        case 'settings-ai': return 'Tradução e IA';
        case 'explore': return 'Explorar';
        case 'work': return 'Vídeo';
        case 'synopsis': return 'Descrição';
        case 'settings-about': return 'Sistema e sobre';
        case 'settings-updates': return 'Atualizações';
        case 'updates': return 'Atualizações';
        case 'edit-audiobook': return 'Editar';
        case 'edit-text': return 'Editar texto';
        default: return t.back;
      }
    }
    if (currentScreen === 'edit-audiobook') return editingFileId ? t.converter : t.history;
    if (currentScreen === 'history-audiobooks' || currentScreen === 'history-texts' || currentScreen === 'edit-text') return t.history;
    if (currentScreen.startsWith('settings-')) return t.settings;
    if (currentScreen === 'help-topic') return t.help;
    return t.back;
  }, [historyStack, currentScreen, t]);

  // Todas as vozes (o card e a edição mostram só as do idioma do livro)
  const availableVoices = VOICES;


  // ----- Ações do cabeçalho: um botão redondo por ação (a ação principal fica à direita) -----
  // Versão nova do app: o que o botão "Atualizar agora" faz em cada etapa
  const updatePopupAnchor = useUpdatePopupAnchor();
  const updateStage = updater.updateStatus.stage;
  const updateBusy = updateStage === 'downloading' || updateStage === 'installing' || updateStage === 'deps' || updateStage === 'restarting';
  const hasNewVersion = Boolean(updater.updateInfo?.available) || updateBusy || updateStage === 'ready';
  const updatePct = Math.round((updater.updateStatus.progress || 0) * 100);
  const updateNowLabel = updateStage === 'ready' ? 'Reiniciar e atualizar'
    : updateStage === 'downloading' ? `Baixando ${updatePct}%`
    : updateStage === 'installing' ? `Instalando ${updatePct}%`
    : updateStage === 'deps' ? 'Instalando componentes'
    : updateStage === 'restarting' ? 'Reiniciando'
    : 'Atualizar agora';
  const updateNow = () => (updateStage === 'ready' ? updater.restartToUpdate() : updater.installUpdate());

  const headerActions = ((): HeaderAction[] => {
    const actions: HeaderAction[] = [];

    if (currentScreen === 'edit-audiobook') {
      const canSaveEdits = Boolean(editBookTitle.trim());
      actions.push({ id: 'cancel-edit', icon: <X size={15} />, text: 'Cancelar', label: 'Cancelar edição', onClick: () => handleCancelBookEdits() });
      actions.push({
        id: 'save', icon: <Check size={15} />, text: 'Salvar', label: 'Salvar alterações', tone: canSaveEdits ? 'accent' : 'default',
        onClick: () => canSaveEdits ? handleSaveBookEdits() : showToast('Preencha o título para salvar'),
      });
    } else if (currentScreen === 'edit-text') {
      actions.push({ id: 'cancel-edit', icon: <X size={15} />, text: 'Cancelar', label: 'Cancelar edição', onClick: () => handleCancelTextEdits() });
      actions.push({ id: 'save', icon: <Check size={15} />, text: 'Salvar', label: 'Salvar alterações', tone: 'accent', onClick: () => handleSaveTextEdits() });
    } else if (currentScreen === 'updates') {
      // Tela da atualização: "Atualizar depois" e "Atualizar agora", como Cancelar e Salvar da edição
      actions.push({ id: 'update-later', icon: <Clock size={15} />, text: 'Atualizar depois', label: 'Atualizar depois', onClick: () => goBack() });
      if (hasNewVersion) {
        actions.push({
          id: 'update-now', icon: updateStage === 'ready' ? <RotateCw size={15} /> : <Download size={15} />, text: updateNowLabel, label: updateNowLabel,
          tone: 'accent', disabled: updateBusy, onClick: () => updateNow(),
        });
      }
    } else if (currentScreen.startsWith('settings')) {
      actions.push({
        id: 'reset-settings', icon: <RotateCcw size={16} />, label: 'Restaurar ajustes',
        confirm: {
          title: 'Restaurar Ajustes?',
          description: 'Todas as preferências visuais, tema e diretórios serão redefinidos para os valores padrões.',
          confirmLabel: 'Restaurar',
          icon: <RotateCcw size={13} />,
          onConfirm: () => {
            ['app_theme_mode', 'videostudio_accent_color', 'app_font_size', 'app_interface_lang', 'app_default_voice', 'file_type_option', 'sync_text_destination', 'sync_text_granularity', 'audio_quality']
              .forEach(key => removeKey(key));
            setThemeMode('system');
            setAccentColor(DEFAULT_ACCENT);
            setUiFontSize('standard');
            setInterfaceLang('pt-BR');
            setDefaultVoice('pt-BR-AntonioNeural');
            setFileTypeOption('m4b');
            setSyncTextDestination('both');
            setSyncTextGranularity('both');
            setAudioQuality('voice');
            showToast("Ajustes restaurados com sucesso!");
          },
        },
      });
      actions.push({
        // Como no Audiobook Player: pílula vermelha com o nome, fecha direto (tudo já fica salvo no disco)
        id: 'close-app', icon: <Power size={13} />, text: t.closeApp, label: t.closeApp, danger: true,
        onClick: () => {
          if ((window as any).electron) {
            (window as any).electron.closeApp();
          } else {
            window.close();
            showToast("Você pode fechar esta aba no seu navegador.");
          }
        },
      });
    } else if (currentScreen === 'work') {
      const obra = libraryWorks.find(w => w.key === openWorkKey);
      const comArquivo = obra?.items.find(i => i.path);
      if (comArquivo) {
        // VideoStudio: as ações da página ficam no cabeçalho
        // Reproduzir e Usar no Estúdio ficam na página, abaixo do canal
        actions.push({ id: 'work-folder', icon: <FolderOpen size={15} />, label: 'Ver na pasta', onClick: () => {
          fetch('/api/open-folder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: comArquivo.path, isFile: true }) });
          showToast('Abrindo a pasta...');
        } });
        if (obra) actions.push({ id: 'work-edit', icon: <Edit3 size={15} />, label: 'Editar dados', onClick: () => handleStartEditWork(obra.items) });
      }
      if (obra) {
        actions.push({
          id: 'work-delete', icon: <Trash2 size={15} />, label: 'Excluir todos os arquivos', tone: 'danger',
          confirm: {
            title: 'Excluir todos os arquivos?',
            description: `As ${obra.items.length} versões de "${obra.items[0].title}" saem da Biblioteca e os arquivos vão para a Lixeira do computador.`,
            confirmLabel: 'Excluir todos', icon: <Trash2 size={13} />,
            onConfirm: () => { handleDeleteHistoryItems(obra.items.map(i => i.id)); goBack(); },
          },
        });
      }
    } else if (currentScreen === 'history' || currentScreen === 'history-audiobooks' || currentScreen === 'history-texts') {
      // Biblioteca: a barra de filtros fica à esquerda de "Ordenar por"
      if (currentScreen === 'history' && !selectingConverted) {
        actions.push({ id: 'library-filter', icon: null as any, label: 'Filtrar a Biblioteca', custom: <LibraryFilterBar />, onClick: () => undefined });
      }
      if (selectingConverted) {
        // Seleção: Cancelar e Excluir (com confirmação nascendo do botão)
        const n = selectedConverted.length;
        // Itens marcados, com capa, para a lista do pop-up de confirmação
        const selectedItems: ConfirmItem[] = selectedConverted.flatMap((key): ConfirmItem[] => {
          if (key.startsWith('book:')) {
            const b = history.find(h => h.id === key.slice(5));
            return b ? [{ id: key, title: b.title, subtitle: b.author, cover: b.customCover || b.cover || getGenericBookCover(b.title, b.author, b.coverColor) }] : [];
          }
          const tx = generatedTexts.find(g => g.id === key.slice(5));
          return tx ? [{ id: key, title: tx.title, subtitle: tx.author || tx.genre, cover: tx.cover || getGenericTextCover(tx.title, tx.author, tx.coverColor), shape: 'square' }] : [];
        });
        actions.push({ id: 'cancel-select', icon: <X size={15} />, text: 'Cancelar', label: 'Cancelar seleção', onClick: () => exitConvertedSelection() });
        actions.push({
          id: 'delete-selected', icon: <Trash2 size={15} />, text: n > 0 ? `Excluir (${n})` : 'Excluir', label: 'Excluir selecionados',
          tone: 'danger', disabled: n === 0,
          confirm: {
            title: n === 1 ? 'Excluir 1 item?' : `Excluir ${n} itens?`,
            description: 'Os itens saem da Biblioteca e os arquivos de áudio e de texto vão para a Lixeira do computador.',
            content: <ConfirmItemList items={selectedItems} />,
            estimatedHeight: 150 + Math.min(selectedItems.length, 4) * 56,
            confirmLabel: 'Excluir',
            onConfirm: () => deleteSelectedConverted(),
          },
        });
      } else {
        actions.push({ id: 'sort', icon: <ArrowUpDown size={16} />, label: t.sortBy || 'Ordenar por', open: Boolean(sortMenuAnchor), onClick: (anchor) => setSortMenuAnchor(anchor) });
        if (history.length + generatedTexts.length > 0) {
          actions.push({ id: 'select-converted', icon: <Trash2 size={16} />, label: 'Selecionar para excluir', tone: 'danger', onClick: () => { setSelectedConverted([]); setSelectingConverted(true); } });
        }
      }
    } else if (currentScreen === 'converter') {
      // Pendentes: os carregados que ainda não foram convertidos
      const pendingFiles = phase === 2 ? files.filter(f => f.status === 'idle') : files;
      const lendoMetadados = pendingFiles.some(f => f.metadataStatus === 'loading' || f.media?.status === 'analyzing');
      // VideoStudio: o link e os arquivos ficam no brilho do topo do Estúdio, não no cabeçalho
      if (false) {
        actions.push({ id: 'add-files', icon: <Upload size={16} />, label: t.addFiles || 'Adicionar arquivos', onClick: () => fileInputRef.current?.click() });
      }
      // Converter só aparece com pelo menos um e-book ainda não convertido
      if (pendingFiles.length > 0) {
        // O nome segue as ações da fila: "Converter" (conversões), "Gerar" (texto sincronizado, e-book do áudio) ou os dois
        const nome = verboPrincipal(pendingFiles.map(f => f.media).filter(Boolean) as MediaItem[]) || 'Converter';
        // Falta um arquivo que a ação precisa (o e-book do texto sincronizado com o livro): não dá para começar
        const semPar = pendingFiles.find(f => actionOf(f) === 'sync' && (f.studio?.syncMode || 'ambos') !== 'audio' && !f.studio?.pairedPath && !(f.studio?.pairedId && files.some(x => x.id === f.studio?.pairedId)));
        actions.push({
          id: 'convert', icon: <AiStarsIcon size={15} />, text: nome, glow: true,
          label: lendoMetadados ? 'Carregando os dados…' : semPar ? `Carregue o e-book de "${semPar.title}" na tag "E-book"` : nome,
          tone: 'accent',
          // Enquanto algum arquivo ainda está sendo lido, ou falta o e-book de um texto sincronizado, não dá para começar
          disabled: lendoMetadados || Boolean(semPar),
          onClick: () => handleStartConversion(),
        });
      }
    }

    // Versão nova: botão só com ícone e brilho leve, à esquerda dos botões da tela, só nas telas de menus
    // (nunca durante uma ação, como editar ou selecionar, nem na própria tela da atualização)
    const emAcao = currentScreen === 'edit-audiobook' || currentScreen === 'edit-text' || currentScreen === 'updates' || selectingConverted;
    if (hasNewVersion && !emAcao) {
      actions.unshift({
        id: 'app-update', icon: updateStage === 'ready' ? <RotateCw size={16} /> : <Download size={16} />,
        label: updateStage === 'ready' ? 'Versão nova pronta: reinicie para usar' : `Versão ${updater.updateInfo?.latest || updater.updateStatus.version || ''} disponível`,
        tone: 'accent', softGlow: true, open: Boolean(updatePopupAnchor), onClick: (anchor) => openUpdatePopup(anchor),
      });
    }

    if (isDevModeActive) {
      actions.unshift({ id: 'exit-dev', icon: <Code2 size={16} />, label: t.exitDevMode, tone: 'warning', onClick: () => handleExitDevMode() });
    }
    return actions;
  })();

  // ----- Abas e menu lateral -----
  const selectRoot = (id: string) => {
    if (id === 'history') setHistoryNotificationBadge(null);
    navigateTo(id as ScreenId);
    if (id === 'search' && !isMobile) setTimeout(() => searchInputRef.current?.focus(), 80);
  };
  const historyBadge = (
    <AnimatePresence>
      {historyNotificationBadge && (
        <motion.div
          key={historyNotificationBadge.id}
          initial={{ opacity: 0, scale: 0.25, x: 12 }}
          animate={{ opacity: 1, scale: 1, x: 0 }}
          exit={{ opacity: 0, scale: 0.25, x: 12, transition: { duration: 0.2, ease: "easeIn" } }}
          transition={{ type: "spring", stiffness: 550, damping: 25, mass: 0.45 }}
          className="relative flex items-center shrink-0 ml-auto"
          title={`Adicionado a Biblioteca: ${historyNotificationBadge.title}`}
        >
          <div className="relative w-6 h-8 rounded-[5px] overflow-hidden shadow-[0_4px_12px_rgba(0,0,0,0.3)] bg-black/20 shrink-0">
            <img src={historyNotificationBadge.coverUrl} alt={historyNotificationBadge.title} className="w-full h-full object-cover" />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
  const showBack = historyStack.length > 0;

  // ===== BookStudio =====
  function updateFile(id: string, patch: Partial<AppFile>) {
    setFiles(prev => prev.map(f => f.id === id ? { ...f, ...patch, studio: patch.studio ? { ...(f.studio || {}), ...patch.studio } : f.studio } : f));
  }
  const filesRef = useRef(files);
  filesRef.current = files;
  const studioDeps = (): RunnerDeps => ({
    update: updateFile,
    getFile: (id) => filesRef.current.find(f => f.id === id),
    outputFolder: () => ensureOutputFolder(),
    // O mesmo arquivo baixado de novo substitui o anterior na Biblioteca, em vez de repetir
    addToLibrary: (item) => setHistory(prev => prev.some(h => h.id === item.id) ? prev : [item, ...prev.filter(h => !item.path || h.path !== item.path)]),
    removeFile: (id) => setFiles(prev => { const r = prev.filter(f => f.id !== id); if (r.length === 0) setPhase(0); return r; }),
    showToast,
    onFinished: (cover, title) => triggerHistoryCoverBadge(cover || getGenericMediaCover(title, '', undefined, 'video'), title),
    translation: () => ({ engine: trEngine, provider: trProvider, model: trModel, maxCost: trMaxCost, target: trTarget }),
    syncDefaults: () => ({ destination: syncTextDestination, granularity: syncTextGranularity }),
    interfaceLang,
    simultaneous: videoPrefs.simultaneos,
    cookies: videoPrefs.cookies,
  });
  const pauseStudio = (fileId: string) => pauseStudioFile(fileId, { update: updateFile })
    .then(() => showToast('Pausado. Para continuar, toque em Converter: o que já foi feito fica guardado.'));

  /** Põe no Estúdio um arquivo que já está no disco (da Biblioteca ou baixado em Explorar) */
  const addPathToStudio = (diskPath: string, meta: Partial<AppFile> = {}) => {
    const name = diskPath.split(/[\\/]/).pop() || 'arquivo';
    const id = Math.random().toString();
    setFiles(prev => [newMediaCard(id, meta.title || name.replace(/\.[^/.]+$/, ''), { filename: name, author: meta.author || '', cover: meta.cover, diskPath, action: 'converter' as any }), ...prev]);
    setPhase(p => (p === 0 ? 1 : p));
    navigateTo('converter');
    void (async () => {
      const r: any = await engine('arquivo', { caminho: diskPath });
      if (!r.ok) { updateFile(id, { metadataStatus: 'error', errorMessage: msg(r.code, r.args) || 'Não foi possível ler esse arquivo.' }); return; }
      const d = r.item;
      const media = prepareMedia({ origem: 'arquivo', caminho: d.caminho, titulo: meta.title || d.titulo, canal: d.canal, duracao: d.duracao, data: d.data, miniatura: d.miniatura,
        tipo: d.tipo === 'outro' ? 'video' : d.tipo, tamanho: d.tamanho, extensao: d.extensao, vcodec: d.vcodec, altura: d.altura,
        capitulos: d.capitulos, descricao: d.descricao, album: d.album, genero: d.genero, idioma: d.idioma || undefined } as any);
      updateFile(id, { metadataStatus: 'loaded', metadataPartial: true, media, action: media.acao as any, author: meta.author || d.canal || '', cover: meta.cover || (d.miniatura ? thumbUrl(d.miniatura) : undefined) });
    })();
  };


  return {
    videoPrefs, setVideoPref, addLinks,
    trEngine, setTrEngine, trProvider, setTrProvider, trModel, setTrModel, trMaxCost, setTrMaxCost, trTarget, setTrTarget,
    pauseStudio, addPathToStudio, updateFile, libraryFilter, setLibraryFilter, libraryWorks, openWorkKey, setOpenWorkKey, handleDeleteHistoryItems, revealInLibrary,
    helpTopicId,
    openHelpTopic,
    audioQuality,
    setAudioQuality,
    syncTextDestination,
    setSyncTextDestination,
    syncingBookIds,
    syncTextInputRef,
    handleGenerateBookText,
    handlePickBookTextFile,
    handleSyncTextFileChosen,
    mainScrollRef,
    isMobile,
    activeScreen,
    navStack,
    navTo,
    goBack,
    currentScreen,
    historyStack,
    activeScreenKey,
    activeScreenKeyRef,
    currentRoot,
    navigateTo,
    navigateBack,
    accentPalette,
    accentColor,
    setAccentColor,
    themeMode,
    setThemeMode,
    resolvedTheme,
    setResolvedTheme,
    uiFontSize,
    setUiFontSize,
    liteMode,
    setLiteMode: setLiteModeState,
    interfaceLang,
    setInterfaceLang,
    t,
    toastMessage,
    setToastMessage,
    toastAction,
    ...updater,
    toastTimeoutRef,
    showToast,
    headerBlurRef,
    lastScrollTopRef,
    isTitleScrolledPast,
    setIsTitleScrolledPast,
    setHeaderBlurProgress,
    playingSnippet,
    setPlayingSnippet,
    snippetHowlRef,
    toggleSnippet,
    playingVoiceCode,
    toggleVoiceSample,
    phase,
    setPhase,
    files,
    setFiles,
    fileInputRef,
    coverColorsMap,
    setCoverColorsMap,
    outputFolder,
    setOutputFolder,
    handleSelectOutputFolder,
    handleRetryAllFailed,
    syncTextGranularity,
    setSyncTextGranularity,
    ensureOutputFolder,
    openOutputFolder,
    handleClearCache,
    defaultVoice,
    setDefaultVoice,
    fileTypeOption,
    setFileTypeOption,
    history,
    setHistory,
    generatedTexts,
    setGeneratedTexts,
    recentSearches,
    setRecentSearches,
    showDeleteSearchHistoryConfirm,
    setShowDeleteSearchHistoryConfirm,
    addToSearchHistory,
    showWelcomeModal,
    setShowWelcomeModal,
    showInitialConfigModal,
    setShowInitialConfigModal,
    showDuplicateModal,
    setShowDuplicateModal,
    duplicateFileTitle,
    setDuplicateFileTitle,
    showTranslationModal,
    setShowTranslationModal,
    foreignLangFile,
    setForeignLangFile,
    translationAnchor,
    setTranslationAnchor,
    selectedVoice,
    setSelectedVoice,
    conversionAnchor,
    setConversionAnchor,
    showCancelModal,
    setShowCancelModal,
    cancelModalAnchor,
    setCancelModalAnchor,
    showClearHistoryModal,
    setShowClearHistoryModal,
    showResetSettingsConfirm,
    setShowResetSettingsConfirm,
    showCloseAppModal,
    setShowCloseAppModal,
    viewingTextModal,
    setViewingTextModal,
    viewingTextAnchor,
    setViewingTextAnchor,
    historyNotificationBadge,
    setHistoryNotificationBadge,
    triggerHistoryCoverBadge,
    editingCoverFileId,
    setEditingCoverFileId,
    coverFileInputRef,
    handleOpenMetadataModal,
    handleCoverUpload,
    generateSyncTextDefault,
    setGenerateSyncTextDefault,
    activeSettingSelector,
    setActiveSettingSelector,
    selectorMode,
    setSelectorMode,
    selectorDirection,
    setSelectorDirection,
    selectorInputValue,
    setSelectorInputValue,
    activeNavGroupId,
    setActiveNavGroupId,
    isManualScrollingRef,
    sortBy,
    setSortBy,
    sortMenuTimeoutRef,
    handleSelectSort,
    getHistoryItemDurationSeconds,
    getHistoryItemYear,
    getGeneratedTextYear,
    audiobooksNavGroups,
    textsNavGroups,
    handleScrollToGroup,
    activeBookMenu,
    setActiveBookMenu,
    activeTextMenu,
    setActiveTextMenu,
    sortMenuAnchor,
    setSortMenuAnchor,
    searchInputRef,
    editingBook,
    setEditingBook,
    editingFileId,
    setEditingFileId,
    editBookTitle,
    setEditBookTitle,
    editBookAuthor,
    setEditBookAuthor,
    editBookCategory,
    setEditBookCategory,
    editBookSubgenre,
    setEditBookSubgenre,
    editBookNarrator,
    setEditBookNarrator,
    editBookLanguage,
    setEditBookLanguage,
    editBookYear,
    setEditBookYear,
    editBookVoice,
    setEditBookVoice,
    editBookFileType,
    setEditBookFileType,
    editBookGenerateSyncText,
    setEditBookGenerateSyncText,
    editBookRequiresTranslation,
    setEditBookRequiresTranslation,
    editBookCover,
    setEditBookCover,
    editCoverColor,
    setEditCoverColor,
    editBookDescription,
    setEditBookDescription,
    editBookChapters,
    setEditBookChapters,
    editBookPronunciationMap,
    setEditBookPronunciationMap,
    pronOrigInput,
    setPronOrigInput,
    pronRepInput,
    setPronRepInput,
    previewChapter,
    setPreviewChapter,
    previewChapterAnchor,
    setPreviewChapterAnchor,
    editBookHasTranscript,
    setEditBookHasTranscript,
    editBookTranscriptFileName,
    setEditBookTranscriptFileName,
    editBookCoverInputRef,
    editBookTranscriptInputRef,
    pronTagsScrollRef,
    isDraggingPronTags,
    pronStartX,
    pronScrollLeftPos,
    handlePronMouseDown,
    handlePronMouseLeaveOrUp,
    handlePronMouseMove,
    handleStartEditFile,
    handleStartEditBook,
    handleStartEditWork,
    handleSaveBookEdits,
    handleCancelBookEdits,
    handleSplitLongChapter,
    editingText,
    setEditingText,
    editTextTitle,
    setEditTextTitle,
    editTextAuthor,
    setEditTextAuthor,
    editTextColor,
    setEditTextColor,
    editTextGenre,
    setEditTextGenre,
    editTextTone,
    setEditTextTone,
    editTextContent,
    setEditTextContent,
    handleStartEditText,
    handleSaveTextEdits,
    handleCancelTextEdits,
    closeAllPopups,
    handleDeleteHistoryItem,
    selectingConverted,
    selectedConverted,
    toggleConvertedSelection,
    exitConvertedSelection,
    handleDeleteGeneratedText,
    handleFileUpload,
    handleStartConversion,
    proceedWithConversion,
    handleCancelProcessing,
    handleRetryFile,
    handleContinueWithoutTranslation,
    handleContinueWithoutText,
    sendGeneratedTextToConverter,
    searchQuery,
    setSearchQuery,
    computedSearchResults,
    isDevModeActive,
    setIsDevModeActive,
    devBackup,
    setDevBackup,
    devCrashScreen,
    setDevCrashScreen,
    devShowStack,
    setDevShowStack,
    handleExitDevMode,
    handleInjectDevCollection,
    handleToggleDevZeroState,
    handleSimulateConversionQueue,
    handleSimulateConversionCompleted,
    handleSimulateConversionError,
    handleShowWelcomeModal,
    handleShowInitialConfigModal,
    handleSimulateFirstLaunch,
    handleTestDevNotifications,
    handleSimulateFullScreenError,
    devModeOptions,
    currentScreenTitle,
    getPreviousScreenTitle,
    availableVoices,
    headerActions,
    selectRoot,
    estimateConversion,
    historyBadge,
    historyBadgeActive: Boolean(historyNotificationBadge),
    showBack,
  };
}

export type AppState = ReturnType<typeof useAppState>;

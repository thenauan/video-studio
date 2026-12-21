// ===== Tipos de dados do app =====
import type { AudioFormat } from './audioFormats';
import React from 'react';
import type { Acao, TipoMidia } from '../studio/vcatalog';

// Tipos Principais
export type ScreenId = 
  | 'converter' 
  | 'search' 
  | 'history' 
  | 'history-audiobooks' 
  | 'history-texts' 
  | 'edit-audiobook'
  | 'edit-text'
  | 'other-apps' 
  | 'help' 
  | 'help-topic' 
  | 'settings' 
  | 'settings-interface' 
  | 'settings-conversion' 
  | 'settings-storage' 
  | 'settings-ai'
  | 'explore'
  | 'work'
  | 'explore-item'
  | 'explore-section'
  | 'synopsis'
  | 'settings-data' 
  | 'settings-about'
  | 'settings-updates'
  | 'updates';

export type Phase = 0 | 1 | 2 | 3;

export interface ChapterItem {
  id: string;
  title: string;
  duration?: number | string;
  /** Audiobook: início e fim do capítulo no arquivo, em segundos (excluir um capítulo junta o áudio ao anterior) */
  start?: number;
  end?: number;
  snippet?: string;
  content?: string;
}

export interface AppFile {
  id: string;
  /** Caracteres do texto do livro (para as estimativas) */
  charCount?: number;
  filename?: string;
  name?: string;
  title: string;
  author: string;
  genre?: string;
  subgenre?: string;
  narrator?: string;
  language?: string;
  year?: string;
  voice?: string;
  sizeStr?: string;
  size?: string | number;
  durationEst?: string;
  processingTimeEst?: string;
  status: 'idle' | 'translating' | 'editing' | 'processing' | 'syncing' | 'success' | 'error';
  progress: number;
  translationProgress?: number;
  editingProgress?: number;
  isTranslating?: boolean;
  isEditing?: boolean;
  requiresTranslation?: boolean;
  /** Idioma (código de duas letras) para o qual o livro é traduzido antes de narrar */
  translateTo?: string;
  partsTotal?: number;
  /** O que está sendo contado na etapa atual ("partes prontas", "capítulos com volume ajustado"...) */
  partsUnit?: string;
  /** Velocidade real de download do áudio da narração (bytes por segundo) */
  speedBps?: number;
  /** Etapa atual da conversão depois da narração (volume dos capítulos, montagem do arquivo) */
  stageMessage?: string;
  partsDone?: number;
  fileObj?: File;
  errorMessage?: string;
  /** Detalhes técnicos do erro (etapa, código, mensagens do sistema), para copiar ou mostrar a quem ajuda */
  errorDetails?: string;
  /** Parte que falhou e que dá para pular (o livro pode seguir sem traduzir ou sem o texto) */
  failedPart?: 'translation' | 'sync';
  /** Áudio que a conversão com falha já gerou (é trocado ao refazer, sem criar cópia) */
  errorOutputs?: string[];
  /** "Seguir sem o texto": refaz sem gerar o texto sincronizado, aproveitando o que já foi narrado */
  skipSyncText?: boolean;
  syncMessage?: string;
  cover?: string;
  customCover?: string;
  coverColor?: string;
  /** Capa de onde a cor foi lida (para ler de novo só quando a capa muda) */
  coverColorFrom?: string;
  /** Cor escolhida pelo usuário na edição: não é trocada pela cor da capa */
  coverColorUser?: boolean;
  audioSizeEst?: string;
  metadataStatus?: 'loading' | 'loaded' | 'error';
  /** Título, autor e capa já chegaram (o resto do livro ainda está sendo lido) */
  metadataPartial?: boolean;
  phaseStartTime?: number;
  generatedPaths?: string[];
  generateSyncText?: boolean;
  fileType?: AudioFormat;
  isLanguageSelected?: boolean;
  isSyncTextSelected?: boolean;
  description?: string;
  chapters?: ChapterItem[];
  pronunciationMap?: { original: string; replacement: string }[];
  /** BookStudio: tipo do arquivo (e-book ou áudio) e o que fazer com ele (a primeira tag do card) */
  kind?: 'ebook' | 'audio';
  action?: import('../studio/studio').StudioAction;
  /** VideoStudio: o link ou arquivo de mídia deste card (ação, opções, análise, previsão e andamento) */
  media?: MediaItem;
  /** Caminho do arquivo no disco (os motores leem direto, sem copiar) */
  diskPath?: string;
  /** Opções das ações do BookStudio (cada ação usa as suas) */
  studio?: StudioOptions;
  /** Trabalho parado no meio: "Converter" continua de onde parou (traduções ficam guardadas) */
  paused?: boolean;
}

export interface StudioOptions {
  targetLang?: string;
  engine?: 'google' | 'llm';
  provider?: string;
  model?: string;
  ebookFormat?: string;
  audioFormat?: string;
  audioQuality?: string;
  syncMode?: 'ambos' | 'audio' | 'texto';
  /** E-book da mesma obra usado no texto sincronizado (id de outro card) */
  pairedId?: string;
  /** Ou o arquivo carregado direto pela tag (e-book da obra): caminho e nome */
  pairedPath?: string;
  pairedName?: string;
  /** Duração do áudio (s) e capítulos lidos do arquivo */
  durationSec?: number;
  chapterCount?: number;
  /** Estimativa da tradução: custo (US$, null se o preço do modelo for desconhecido) e minutos */
  estimate?: { costUsd: number | null; minutes: number; chars: number } | null;
  /** Metadados extras de e-book (Editar metadados) */
  series?: string;
  seriesIndex?: string;
  publisher?: string;
  isbn?: string;
  jobId?: string;
}

export interface Qualidade {
  altura: number;
  hdr: boolean;
  fps?: number | null;
  rotulo: string;
  tamanho?: number | null;
  tamanho_mp4?: number | null;
  reconverte_mp4?: boolean;
}

export type StatusItem = 'analyzing' | 'ready' | 'error' | 'queued' | 'running' | 'done' | 'stopped';

export interface Previsao {
  previsao: { formato: string[]; duracao?: number | null; tamanho?: number | null; extras: string[]; etapas: string[]; tempo: number; tempo_download?: number | null; reconversao: string; espaco?: number | null };
  nome: string;
  pasta: string;
  livre?: number | null;
}

export interface Resultado {
  paths: string[];
  principal?: string | null;
  avisos: any[];
  segundos?: number;
  tamanhos?: Record<string, number>;
  pulado?: boolean;
  motivo?: string | null;
  acao?: string;
}

/** Um card do Estúdio: um link colado ou um arquivo do computador */
export interface MediaItem {
  id: string;
  origem: 'link' | 'arquivo';
  url?: string;
  caminho?: string;
  status: StatusItem;
  titulo: string;
  /** Nome do arquivo final, editado no card (sem extensão) */
  nome?: string;
  canal?: string;
  site?: string;
  duracao?: number | null;
  data?: string;
  miniatura?: string | null;
  cor?: string;
  tipo: TipoMidia;
  soAudio?: boolean;
  fotos?: boolean;
  raso?: boolean;
  playlist?: string;
  aoVivo?: boolean;
  qualidades?: Qualidade[];
  legendas?: Record<string, string>;
  capitulos?: number;
  analise?: string;
  tamanho?: number | null;
  extensao?: string;
  vcodec?: string | null;
  altura?: number | null;
  descricao?: string;
  artista?: string;
  album?: string;
  genero?: string;
  idioma?: string;
  acao: Acao;
  opcoes: Record<string, any>;
  previsao?: Previsao | null;
  previsaoChave?: string;
  jobId?: string;
  jobNext?: number;
  progresso?: { code: string; pct: number | null; speed?: number | null; eta?: number | null; bytes?: number | null; total?: number | null; speed_x?: number | null };
  etapa?: string;
  resultado?: Resultado;
  erro?: { code?: string; message?: string; details?: string; args?: any };
  adicionadoEm: number;
  iniciadoEm?: number;
  concluidoEm?: number;
}

/** Um arquivo pronto na Biblioteca */
export interface LibraryEntry {
  id: string;
  titulo: string;
  acao: Acao | string;
  origem: string;
  site?: string;
  canal?: string;
  principal: string;
  paths: string[];
  tamanhos?: Record<string, number>;
  miniatura?: string | null;
  cor?: string;
  duracao?: number | null;
  tipo: 'video' | 'audio' | 'imagem' | 'texto';
  data: number;
}

export interface HistoryItem {
  id: string;
  title: string;
  author: string;
  genre?: string;
  subgenre?: string;
  narrator?: string;
  language?: string;
  year?: string;
  date: string;
  status: 'success' | 'error';
  cover?: string;
  customCover?: string;
  coverColor?: string;
  path?: string;
  duration?: string;
  durationEst?: string;
  size?: string;
  sizeStr?: string;
  format?: string;
  description?: string;
  chapters?: ChapterItem[];
  hasTranscript?: boolean;
  /** Todos os arquivos que a conversão gerou (áudio, pasta de capítulos, texto), para excluir do computador */
  files?: string[];
  transcriptFileName?: string;
  pronunciationMap?: { original: string; replacement: string }[];
  /** O que é este item na Biblioteca: audiobook (padrão), e-book ou texto sincronizado */
  kind?: 'audiobook' | 'ebook' | 'sync' | 'video' | 'audio' | 'image' | 'text';
  /** Formato do e-book (epub, pdf...) ou do áudio */
  ebookFormat?: string;
  /** A transcrição pela IA pode ter erros (texto ou e-book gerado do áudio) */
  fromTranscription?: boolean;
  /** Quando foi convertido (ms), para ordenar pela data e hora exatas da conversão */
  createdAt?: number;
  /** Biblioteca por obra: chave da obra e quantas versões ela tem */
  workKey?: string;
  workCount?: number;
}

export interface GeneratedTextItem {
  id: string;
  title: string;
  author?: string;
  genre: string;
  tone: string;
  content: string;
  date: string;
  wordCount: number;
  cover?: string;
  coverColor?: string;
  /** Arquivos do texto na pasta da biblioteca (.lrc, .srt, .sync.json), para excluir do computador */
  files?: string[];
}

export type SortOption = 'name-asc' | 'name-desc' | 'year-desc' | 'year-asc' | 'duration-desc' | 'duration-asc' | 'added-desc' | 'added-asc' | 'size-desc' | 'size-asc';
export type StatusFilter = 'all' | 'success' | 'error';

export interface SettingSelectorOption {
  value: any;
  label: string;
  description?: string;
  colorPreview?: string;
  icon?: React.ReactNode;
  isCustomInput?: boolean;
  /** Texto curto à direita (ex.: o idioma escolhido numa segunda página) */
  hint?: string;
  /** Título de seção mostrado antes da primeira opção do grupo */
  section?: string;
  /** Marca a opção como selecionada mesmo sem ser o currentValue */
  selected?: boolean;
  /** Abre uma segunda página dentro do mesmo pop-up, com botão de voltar */
  subpage?: SettingSelectorSubpage;
  /** Voz com amostra: mostra, ao passar o mouse, um botão para ouvir */
  sampleCode?: string;
}

export interface SettingSelectorSubpage {
  title: string;
  currentValue: any;
  options: SettingSelectorOption[];
  onSelect: (val: any) => void;
  inputPlaceholder?: string;
}

export interface ActiveSettingSelector {
  id: string;
  triggerEl: HTMLElement | null;
  title: string;
  /** Pop-ups dos Ajustes: só a lista, sem título (o botão já diz o que é) */
  hideTitle?: boolean;
  /** Mostra a descrição de cada opção como legenda, em cinza, abaixo do nome */
  captions?: boolean;
  subtitle?: string;
  currentValue: any;
  options?: SettingSelectorOption[];
  onSelect: (val: any) => void;
  mode?: 'select' | 'input' | 'time-range';
  /** mode 'time-range': início e fim em segundos, a duração do vídeo e o que fazer ao salvar */
  timeRange?: { inicio: number; fim: number | null; duracao?: number | null; onSave: (inicio: number, fim: number | null) => void };
  inputPlaceholder?: string;
  initialInputValue?: string;
  allowCustomInput?: boolean;
  /** Várias escolhas: cada clique marca ou desmarca e o pop-up fica aberto; o valor é a lista separada por vírgula */
  multi?: boolean;
}

export interface NavGroupItem<T> {
  id: string;
  title: string;
  navLabel: string;
  items: T[];
}

// Onde o texto sincronizado de um audiobook é guardado
export type SyncTextDestination = 'metadata' | 'library' | 'both';
/** Como o texto sincronizado é dividido: por frases, por palavras ou os dois */
export type SyncTextGranularity = 'sentences' | 'words' | 'both';

// ===== Ações e tags do VideoStudio =====
// O mesmo catálogo do motor (videostudio/motor/acoes.py): a primeira tag de um card é a ação; as seguintes são as
// opções dela, com os mesmos valores que os fluxos do Python esperam. Os textos ficam em português no código
// (a camada de tradução automática troca para o idioma da interface).

export type Acao =
  | 'baixar_video' | 'baixar_audio' | 'baixar_imagens' | 'baixar_legendas' | 'gerar_legendas' | 'traduzir_legendas'
  | 'transcrever' | 'converter' | 'audio_para_video' | 'extrair_audio' | 'cortar' | 'metadados' | 'comprimir' | 'gif';

export type Entrada = 'link' | 'arquivo';
export type TipoMidia = 'video' | 'audio' | 'legenda' | 'imagem' | 'outro';

export interface AcaoInfo {
  rotulo: string;
  /** Verbo do botão principal do cabeçalho (um item) e do plural (vários) */
  verbo: string;
  verboTodos: string;
  descricao: string;
  entrada: Entrada[];
  tags: string[];
  /** Só para links com vídeo, só para mídias com vídeo etc. */
  precisaVideo?: boolean;
}

export const ACOES: Record<Acao, AcaoInfo> = {
  baixar_video: { rotulo: 'Baixar vídeo', verbo: 'Baixar', verboTodos: 'Baixar tudo', descricao: 'O vídeo na qualidade e no formato escolhidos', entrada: ['link'], tags: ['qualidade', 'formato_video', 'legendas', 'trecho', 'transcrever', 'extras'] },
  baixar_audio: { rotulo: 'Baixar áudio', verbo: 'Baixar', verboTodos: 'Baixar tudo', descricao: 'Só o som, com capa e metadados', entrada: ['link'], tags: ['formato_audio', 'qualidade_audio', 'trecho', 'transcrever', 'extras_audio'] },
  baixar_imagens: { rotulo: 'Baixar imagens', verbo: 'Baixar', verboTodos: 'Baixar tudo', descricao: 'A miniatura do vídeo ou as fotos do post', entrada: ['link'], tags: ['tipo_imagem', 'formato_imagem'] },
  baixar_legendas: { rotulo: 'Baixar legendas', verbo: 'Baixar', verboTodos: 'Baixar tudo', descricao: 'As legendas do site, no idioma dela ou traduzidas', entrada: ['link'], tags: ['idioma_legenda', 'formato_legenda'] },
  gerar_legendas: { rotulo: 'Gerar legendas', verbo: 'Legendar', verboTodos: 'Legendar tudo', descricao: 'A IA ouve a fala e cria a legenda', entrada: ['arquivo', 'link'], tags: ['idioma_fala', 'idioma_legenda_destino', 'estilo_legenda', 'destino_legenda', 'modelo'] },
  traduzir_legendas: { rotulo: 'Traduzir legendas', verbo: 'Traduzir', verboTodos: 'Traduzir tudo', descricao: 'Legendas (SRT, VTT, LRC) ou a fala para outro idioma', entrada: ['arquivo', 'link'], tags: ['idioma_traducao'] },
  transcrever: { rotulo: 'Transcrever', verbo: 'Transcrever', verboTodos: 'Transcrever tudo', descricao: 'O texto do que é falado', entrada: ['link', 'arquivo'], tags: ['idioma_fala', 'idioma_legenda_destino', 'modelo', 'formato_texto'] },
  converter: { rotulo: 'Converter formato', verbo: 'Converter', verboTodos: 'Converter tudo', descricao: 'Para outro formato de vídeo ou de áudio', entrada: ['arquivo', 'link'], tags: ['formato_destino'] },
  audio_para_video: { rotulo: 'Áudio para vídeo', verbo: 'Criar vídeo', verboTodos: 'Criar vídeos', descricao: 'Áudio com a capa parada, para o YouTube', entrada: ['arquivo', 'link'], tags: ['capa_video'] },
  extrair_audio: { rotulo: 'Extrair áudio', verbo: 'Extrair', verboTodos: 'Extrair tudo', descricao: 'O som de um vídeo, num arquivo de áudio', entrada: ['arquivo', 'link'], tags: ['formato_audio', 'qualidade_audio'], precisaVideo: true },
  cortar: { rotulo: 'Cortar trecho', verbo: 'Cortar', verboTodos: 'Cortar tudo', descricao: 'Só a parte escolhida', entrada: ['arquivo', 'link'], tags: ['intervalo', 'precisao'] },
  metadados: { rotulo: 'Editar metadados', verbo: 'Salvar', verboTodos: 'Salvar tudo', descricao: 'Título, artista, capa e capítulos', entrada: ['arquivo'], tags: [] },
  comprimir: { rotulo: 'Comprimir', verbo: 'Comprimir', verboTodos: 'Comprimir tudo', descricao: 'Um vídeo menor, no tamanho escolhido', entrada: ['arquivo', 'link'], tags: ['tamanho_alvo'], precisaVideo: true },
  gif: { rotulo: 'Criar GIF', verbo: 'Criar GIF', verboTodos: 'Criar GIFs', descricao: 'Um trecho do vídeo em GIF ou WEBP animado', entrada: ['arquivo', 'link'], tags: ['intervalo', 'formato_gif', 'largura_gif', 'fps_gif'], precisaVideo: true },
};

export const ORDEM_ACOES = Object.keys(ACOES) as Acao[];

export type Opcao = { value: string; label: string; hint?: string };
export interface TagInfo {
  titulo: string;
  tipo: 'menu' | 'marcar' | 'sim_nao' | 'intervalo' | 'dinamica';
  padrao?: any;
  opcoes?: Opcao[];
}

export const IDIOMAS: [string, string][] = [
  ['pt', 'Português'], ['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['it', 'Italiano'], ['de', 'Deutsch'],
  ['nl', 'Nederlands'], ['pl', 'Polski'], ['ru', 'Русский'], ['uk', 'Українська'], ['tr', 'Türkçe'], ['ar', 'العربية'],
  ['hi', 'हिन्दी'], ['ur', 'اردو'], ['ja', '日本語'], ['ko', '한국어'], ['zh', '中文'], ['id', 'Bahasa Indonesia'],
  ['vi', 'Tiếng Việt'], ['th', 'ไทย'], ['he', 'עברית'], ['el', 'Ελληνικά'], ['sv', 'Svenska'], ['ro', 'Română'],
];
export const nomeIdioma = (c?: string) => IDIOMAS.find(([k]) => k === (c || '').split('-')[0])?.[1] || (c || '');

export const TAGS: Record<string, TagInfo> = {
  qualidade: { titulo: 'Qualidade', tipo: 'dinamica' },
  formato_video: { titulo: 'Formato', tipo: 'menu', padrao: 'mp4', opcoes: [{ value: 'mp4', label: 'MP4', hint: 'Abre em qualquer lugar' }, { value: 'mkv', label: 'MKV', hint: 'Sem reconverter' }, { value: 'webm', label: 'WEBM' }] },
  formato_audio: { titulo: 'Formato do áudio', tipo: 'menu', padrao: 'mp3', opcoes: ['mp3', 'm4a', 'opus', 'flac', 'wav'].map(v => ({ value: v, label: v.toUpperCase() })) },
  qualidade_audio: { titulo: 'Qualidade do áudio', tipo: 'menu', padrao: '0', opcoes: [{ value: '0', label: 'Melhor' }, { value: '320', label: '320 kbps' }, { value: '192', label: '192 kbps' }, { value: '128', label: '128 kbps' }] },
  legendas: { titulo: 'Legendas', tipo: 'menu', padrao: 'nenhuma', opcoes: [{ value: 'nenhuma', label: 'Sem legendas' }, { value: 'separadas', label: 'Em arquivo separado' }, { value: 'embutidas', label: 'Dentro do vídeo' }] },
  trecho: { titulo: 'Trecho', tipo: 'menu', padrao: 'inteiro', opcoes: [{ value: 'inteiro', label: 'Inteiro' }, { value: 'escolher', label: 'Escolher trecho' }] },
  intervalo: { titulo: 'Trecho', tipo: 'intervalo' },
  transcrever: { titulo: 'Também transcrever', tipo: 'sim_nao', padrao: false },
  extras: { titulo: 'Extras', tipo: 'marcar', padrao: [], opcoes: [{ value: 'capitulos', label: 'Dividir por capítulos' }, { value: 'patrocinios', label: 'Pular patrocínios' }] },
  extras_audio: { titulo: 'Extras', tipo: 'marcar', padrao: [], opcoes: [{ value: 'letra', label: 'Letra sincronizada (IA)' }, { value: 'capitulos', label: 'Dividir por capítulos' }, { value: 'patrocinios', label: 'Pular patrocínios' }] },
  estilo_legenda: { titulo: 'Estilo', tipo: 'menu', padrao: 'frases', opcoes: [{ value: 'frases', label: 'Frases (até 2 linhas)' }, { value: 'palavras', label: 'Palavra a palavra (como nos Reels)' }] },
  destino_legenda: { titulo: 'Onde colocar a legenda', tipo: 'dinamica' },
  idioma_legenda_destino: { titulo: 'Idioma da legenda', tipo: 'dinamica', padrao: 'original' },
  idioma_traducao: { titulo: 'Traduzir para', tipo: 'dinamica' },
  tipo_imagem: { titulo: 'O que baixar', tipo: 'menu', padrao: 'miniatura', opcoes: [{ value: 'miniatura', label: 'Miniatura do vídeo' }, { value: 'fotos', label: 'Fotos do post' }] },
  formato_imagem: { titulo: 'Formato da imagem', tipo: 'menu', padrao: 'jpg', opcoes: [{ value: 'jpg', label: 'JPG' }, { value: 'png', label: 'PNG' }, { value: 'original', label: 'Original' }] },
  idioma_legenda: { titulo: 'Idioma da legenda', tipo: 'dinamica' },
  formato_legenda: { titulo: 'Formato da legenda', tipo: 'menu', padrao: 'srt', opcoes: [{ value: 'srt', label: 'SRT' }, { value: 'vtt', label: 'VTT' }, { value: 'txt', label: 'TXT' }] },
  idioma_fala: { titulo: 'Idioma falado', tipo: 'menu', padrao: 'auto', opcoes: [{ value: 'auto', label: 'Detectar' }, ...['pt', 'en', 'es', 'fr', 'it', 'de', 'ru', 'ja', 'zh', 'ar', 'hi', 'tr'].map(c => ({ value: c, label: nomeIdioma(c) }))] },
  modelo: { titulo: 'Precisão da transcrição', tipo: 'menu', padrao: 'small', opcoes: [{ value: 'tiny', label: 'Rápida' }, { value: 'base', label: 'Boa' }, { value: 'small', label: 'Muito boa' }, { value: 'medium', label: 'Excelente (lenta)' }, { value: 'large-v3', label: 'Máxima (muito lenta)' }] },
  formato_texto: { titulo: 'Formatos do texto', tipo: 'marcar', padrao: ['txt', 'srt'], opcoes: [{ value: 'txt', label: 'TXT' }, { value: 'srt', label: 'SRT' }, { value: 'vtt', label: 'VTT' }] },
  formato_destino: { titulo: 'Converter para', tipo: 'menu', padrao: 'mp4', opcoes: ['mp4', 'mkv', 'webm', 'mov', 'mp3', 'm4a', 'opus', 'flac', 'wav'].map(v => ({ value: v, label: v.toUpperCase(), hint: ['mp3', 'm4a', 'opus', 'flac', 'wav'].includes(v) ? 'Áudio' : 'Vídeo' })) },
  precisao: { titulo: 'Corte', tipo: 'menu', padrao: 'rapido', opcoes: [{ value: 'rapido', label: 'Rápido', hint: 'Sem reconverter' }, { value: 'preciso', label: 'Preciso', hint: 'No quadro exato' }] },
  tamanho_alvo: { titulo: 'Tamanho final', tipo: 'menu', padrao: '16', opcoes: [{ value: '8', label: '8 MB' }, { value: '10', label: '10 MB', hint: 'Discord' }, { value: '16', label: '16 MB', hint: 'WhatsApp' }, { value: '25', label: '25 MB' }, { value: '50', label: '50 MB' }, { value: '100', label: '100 MB' }] },
  capa_video: { titulo: 'Imagem do vídeo', tipo: 'menu', padrao: 'arquivo', opcoes: [{ value: 'arquivo', label: 'A capa do áudio' }, { value: 'generica', label: 'Capa genérica com a onda sonora' }] },
  formato_gif: { titulo: 'Formato', tipo: 'menu', padrao: 'gif', opcoes: [{ value: 'gif', label: 'GIF' }, { value: 'webp', label: 'WEBP' }] },
  largura_gif: { titulo: 'Largura', tipo: 'menu', padrao: '480', opcoes: ['320', '480', '640', '800'].map(v => ({ value: v, label: `${v} px` })) },
  fps_gif: { titulo: 'Quadros por segundo', tipo: 'menu', padrao: '15', opcoes: ['10', '15', '20', '25'].map(v => ({ value: v, label: `${v} fps` })) },
};

export const FORMATOS_AUDIO = ['mp3', 'm4a', 'opus', 'flac', 'wav'];
export const EXT_VIDEO = ['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v', 'flv', 'wmv', 'ts', '3gp', 'mpg', 'mpeg'];
export const EXT_AUDIO = ['mp3', 'm4a', 'opus', 'ogg', 'flac', 'wav', 'aac', 'wma', 'm4b', 'mka', 'aiff', 'alac'];
export const EXT_IMAGEM = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'];
export const EXT_LEGENDA = ['srt', 'vtt', 'lrc'];
export const ACCEPT = [...EXT_VIDEO, ...EXT_AUDIO, ...EXT_LEGENDA].map(e => `.${e}`).join(',');

export const extensao = (p: string) => (p.split(/[\\/]/).pop() || '').split('.').slice(1).pop()?.toLowerCase() || '';
export function tipoDoCaminho(p: string): TipoMidia {
  const e = extensao(p);
  if (EXT_VIDEO.includes(e)) return 'video';
  if (EXT_AUDIO.includes(e)) return 'audio';
  if (EXT_IMAGEM.includes(e)) return 'imagem';
  if (EXT_LEGENDA.includes(e) || e === 'txt') return 'legenda';
  return 'outro';
}

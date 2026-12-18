// ===== Regras do Estúdio =====
// Que ações cada card aceita, a ação e as opções iniciais, o texto de cada tag e o pedido que vai ao motor.
import { ACOES, ORDEM_ACOES, TAGS, FORMATOS_AUDIO, nomeIdioma, type Acao } from './vcatalog';
import { fmtDuracao, fmtTamanho } from './vengine';
import type { MediaItem, Qualidade } from '../app/types';

/** Preferências de Ajustes › Downloads que valem como padrão das tags */
export interface StudioPrefs {
  acaoLink: 'baixar_video' | 'baixar_audio';
  formatoVideo: string;
  formatoAudio: string;
  qualidadeMax: number; // 0 = a melhor
  modelo: string;
  idioma: string; // código de duas letras do idioma da interface
}

/** true/false quando a análise já disse se o link tem legendas; null quando ainda não se sabe (itens rasos de playlist) */
export function temLegendaConhecida(item: MediaItem): boolean | null {
  if (item.origem !== 'link' || item.raso || item.legendas == null) return null;
  return Object.keys(item.legendas).length > 0;
}

export function acoesPara(item: MediaItem): Acao[] {
  if (item.origem === 'link') {
    if (item.fotos) return ['baixar_imagens'];
    return ORDEM_ACOES.filter(a => {
      const info = ACOES[a];
      if (!info.entrada.includes('link')) return false;
      if (item.soAudio && (a === 'baixar_video' || info.precisaVideo)) return false;
      // Legendas inteligentes: com legenda no site, baixa (ou traduz) a dela em vez de gerar ouvindo a fala;
      // sem legenda, só gerar pela IA faz sentido
      if (temLegendaConhecida(item) !== null) {
        if (a === 'gerar_legendas' && temLegendaConhecida(item)) return false;
        if (a === 'baixar_legendas' && !temLegendaConhecida(item)) return false;
      }
      return true;
    });
  }
  if (item.tipo === 'legenda') return ['traduzir_legendas'];
  return ORDEM_ACOES.filter(a => {
    const info = ACOES[a];
    if (!info.entrada.includes('arquivo')) return false;
    if (item.tipo === 'audio' && info.precisaVideo) return false;
    if (item.tipo === 'video' && a === 'audio_para_video') return false;
    return true;
  });
}

export function acaoPadrao(item: MediaItem, prefs: StudioPrefs): Acao {
  const lista = acoesPara(item);
  if (item.origem === 'link') {
    if (item.fotos) return 'baixar_imagens';
    if (item.soAudio) return 'baixar_audio';
    return lista.includes(prefs.acaoLink) ? prefs.acaoLink : lista[0];
  }
  if (item.tipo === 'legenda') return 'traduzir_legendas';
  return 'converter';
}

export function melhorQualidade(qs: Qualidade[] | undefined, max: number): Qualidade | null {
  if (!qs?.length) return null;
  const ok = max ? qs.filter(q => q.altura <= max) : qs;
  return (ok.length ? ok : qs.slice(-1))[0];
}

/** Idioma de que se traduz: o da legenda escolhida, o do arquivo de legenda (detectado) ou o do vídeo */
export function idiomaDeOrigem(item: MediaItem, op: Record<string, any> = item.opcoes || {}): string {
  const l = op.idioma_legenda && !String(op.idioma_legenda).startsWith('__') ? op.idioma_legenda : null;
  return String(l || item.idioma || (Object.keys(item.legendas || {}).length === 1 ? Object.keys(item.legendas!)[0] : '') || '').split('-')[0];
}
/** Para onde traduzir por padrão: o idioma do app, ou o inglês (ou o português) quando o app está no idioma de origem */
export function destinoPadrao(origem: string, idioma: string): string {
  const base = (idioma || 'pt').split('-')[0];
  if (base !== origem) return base;
  return origem === 'en' ? 'pt' : 'en';
}

/** Idioma de legenda do site preferido: o da interface, o inglês ou o primeiro */
export function legendaPreferida(item: MediaItem, idioma: string): string | null {
  const ls = Object.keys(item.legendas || {});
  if (!ls.length) return null;
  const manual = (l: string) => item.legendas![l] === 'manual';
  const ordem = [...ls].sort((a, b) => Number(manual(b)) - Number(manual(a)));
  return ordem.find(l => l.split('-')[0] === idioma) || ordem.find(l => l.split('-')[0] === 'en') || ordem[0];
}

export function opcoesPadrao(item: MediaItem, acao: Acao, prefs: StudioPrefs): Record<string, any> {
  const op: Record<string, any> = {};
  for (const tag of ACOES[acao].tags) {
    const info = TAGS[tag];
    if (info.padrao !== undefined) op[tag] = Array.isArray(info.padrao) ? [...info.padrao] : info.padrao;
  }
  const comVideo = item.origem === 'link' ? !item.soAudio : item.tipo === 'video';
  if ('formato_video' in op) op.formato_video = prefs.formatoVideo || 'mp4';
  if ('formato_audio' in op) op.formato_audio = prefs.formatoAudio || 'mp3';
  if ('modelo' in op) op.modelo = prefs.modelo || 'small';
  if (acao === 'baixar_video') {
    const q = melhorQualidade(item.qualidades, prefs.qualidadeMax);
    op.altura = q?.altura ?? (prefs.qualidadeMax || 99999);
    op.hdr = q?.hdr ?? false;
  }
  if (acao === 'converter') op.formato_destino = item.tipo === 'audio' ? (FORMATOS_AUDIO.includes(item.extensao || '') && item.extensao !== 'mp3' ? 'mp3' : 'm4a') : (item.extensao === 'mp4' ? 'mkv' : 'mp4');
  if (acao === 'baixar_legendas') {
    const l = legendaPreferida(item, prefs.idioma);
    op.idioma_legenda = l || '__ia__';
  }
  if (acao === 'baixar_imagens' && item.fotos) op.tipo_imagem = 'fotos';
  if (ACOES[acao].tags.includes('idioma_legenda_destino')) op.idioma_legenda_destino = 'original';
  if (acao === 'traduzir_legendas') op.idioma_traducao = destinoPadrao(idiomaDeOrigem(item, op), prefs.idioma);
  if (acao === 'gerar_legendas') {
    op.destino_legenda = comVideo ? ['video', 'separado'] : ['audio', 'separado'];
    op.formatos_legenda = comVideo ? ['srt'] : ['lrc', 'srt'];
  }
  if (acao === 'cortar' || acao === 'gif') {
    op.inicio = 0;
    op.fim = acao === 'gif' ? Math.min(item.duracao || 5, 5) : null;
  }
  return op;
}

/** Uma tag aparece? (as que dependem de outra escolha) */
export function tagVisivel(item: MediaItem, tag: string): boolean {
  if (tag === 'formato_imagem' && item.opcoes.tipo_imagem === 'fotos') return false;
  if (tag === 'tipo_imagem' && !item.fotos && item.origem === 'link' && false) return false;
  if (tag === 'qualidade' && item.soAudio) return false;
  // Sem legenda no site, a tag de legendas do download não tem o que oferecer
  if (tag === 'legendas' && temLegendaConhecida(item) === false) return false;
  return true;
}

const rotuloDe = (tag: string, v: any) => TAGS[tag]?.opcoes?.find(o => o.value === String(v))?.label ?? String(v ?? '');

export function rotuloQualidade(q: Qualidade, formato: string) {
  const tam = formato === 'mp4' ? q.tamanho_mp4 : q.tamanho;
  return { label: q.rotulo, hint: tam ? `~${fmtTamanho(tam)}` : undefined };
}

/** O texto da tag no card (pílula) */
export function textoDaTag(item: MediaItem, tag: string): { texto: string; ativo: boolean } {
  const op = item.opcoes;
  switch (tag) {
    case 'qualidade': {
      const q = item.qualidades?.find(x => x.altura === op.altura && x.hdr === op.hdr) || item.qualidades?.find(x => x.altura === op.altura);
      return { texto: q ? q.rotulo : op.altura && op.altura < 99999 ? `${op.altura}p` : 'Melhor qualidade', ativo: true };
    }
    case 'trecho':
      if (op.trecho === 'escolher') return { texto: `${fmtDuracao(op.inicio || 0)} – ${op.fim ? fmtDuracao(op.fim) : fmtDuracao(item.duracao) || 'fim'}`, ativo: true };
      return { texto: 'Inteiro', ativo: false };
    case 'intervalo':
      return { texto: `${fmtDuracao(op.inicio || 0)} – ${op.fim ? fmtDuracao(op.fim) : (fmtDuracao(item.duracao) || 'fim')}`, ativo: true };
    case 'transcrever':
      return { texto: op.transcrever ? 'Transcrever: Sim' : 'Transcrever: Não', ativo: Boolean(op.transcrever) };
    case 'legendas':
      return { texto: op.legendas === 'nenhuma' ? 'Sem legendas' : `Legendas: ${rotuloDe(tag, op.legendas)}`, ativo: op.legendas !== 'nenhuma' };
    case 'extras': case 'extras_audio': case 'formato_texto': {
      const v: string[] = op[tag] || [];
      if (!v.length) return { texto: tag === 'formato_texto' ? 'TXT' : '+ Extras', ativo: false };
      return { texto: v.map(x => rotuloDe(tag, x)).join(', '), ativo: true };
    }
    case 'idioma_legenda':
      return { texto: op.idioma_legenda === '__ia__' ? 'Legenda pela IA' : op.traduzir_para ? `${nomeIdioma(op.idioma_legenda)} → ${nomeIdioma(op.traduzir_para)}` : `Legenda: ${nomeIdioma(op.idioma_legenda) || '—'}${item.legendas?.[op.idioma_legenda] === 'auto' ? ' (automática)' : ''}`, ativo: true };
    case 'idioma_legenda_destino':
      return { texto: !op.idioma_legenda_destino || op.idioma_legenda_destino === 'original' ? 'Idioma: o da fala' : `Traduzir para ${nomeIdioma(op.idioma_legenda_destino)}`, ativo: Boolean(op.idioma_legenda_destino && op.idioma_legenda_destino !== 'original') };
    case 'idioma_traducao':
      { const o = idiomaDeOrigem(item, op); return { texto: o ? `${nomeIdioma(o)} → ${nomeIdioma(op.idioma_traducao)}` : `Para ${nomeIdioma(op.idioma_traducao)}`, ativo: true }; }
    case 'idioma_fala':
      return { texto: op.idioma_fala === 'auto' ? 'Fala: detectar' : `Fala: ${nomeIdioma(op.idioma_fala)}`, ativo: op.idioma_fala !== 'auto' };
    case 'destino_legenda': {
      const nomes: Record<string, string> = { video: 'No vídeo', gravada: 'Gravada na imagem', audio: 'No áudio', separado: 'Arquivo' };
      return { texto: (op.destino_legenda || []).map((d: string) => nomes[d] || d).join(' + ') || 'Arquivo', ativo: true };
    }
    case 'tamanho_alvo':
      return { texto: `Até ${op.tamanho_alvo} MB`, ativo: true };
    case 'modelo':
      return { texto: `Precisão: ${rotuloDe(tag, op.modelo)}`, ativo: true };
    case 'formato_destino':
      return { texto: `Para ${rotuloDe(tag, op.formato_destino)}`, ativo: true };
    case 'qualidade_audio':
      return { texto: op.qualidade_audio === '0' ? 'Melhor qualidade' : rotuloDe(tag, op.qualidade_audio), ativo: true };
    case 'precisao':
      return { texto: `Corte ${rotuloDe(tag, op.precisao).toLowerCase()}`, ativo: true };
    case 'capa_video':
      return { texto: op.capa_video === 'generica' ? 'Capa genérica' : 'Capa do áudio', ativo: true };
    default:
      return { texto: rotuloDe(tag, op[tag]), ativo: true };
  }
}

/** Os dados do item que o motor precisa (videostudio/interface.py) */
export function itemDoPedido(item: MediaItem) {
  return item.origem === 'link'
    ? { origem: 'link', url: item.url, analise: item.analise, playlist: item.playlist, fotos: item.fotos, titulo: item.titulo }
    : { origem: 'arquivo', caminho: item.caminho };
}

export function opcoesDoPedido(item: MediaItem): Record<string, any> {
  const op = { ...item.opcoes };
  if (op.trecho === 'inteiro') { op.inicio = null; op.fim = null; }
  if (item.acao === 'baixar_legendas' && op.idioma_legenda !== '__ia__') op.gerar_ia = false;
  return op;
}

export function pedidoDe(item: MediaItem, pasta: string, idioma: string, extra: Record<string, any> = {}) {
  return {
    acao: item.acao, item: itemDoPedido(item), opcoes: opcoesDoPedido(item), pasta, idioma,
    nome: item.nome?.trim() || undefined, ...extra,
  };
}

/** Texto do botão principal do cabeçalho */
export function verboPrincipal(itens: MediaItem[]): string {
  if (!itens.length) return 'Processar';
  const acoes = new Set(itens.map(i => i.acao));
  if (acoes.size === 1) {
    const a = ACOES[itens[0].acao];
    return itens.length === 1 ? a.verbo : a.verboTodos;
  }
  if ([...acoes].every(a => a.startsWith('baixar_'))) return 'Baixar tudo';
  return itens.length === 1 ? 'Processar' : 'Processar tudo';
}

export function tipoDoResultado(p: string): 'video' | 'audio' | 'imagem' | 'texto' {
  const e = (p.split('.').pop() || '').toLowerCase();
  if (['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v', 'gif'].includes(e)) return e === 'gif' ? 'imagem' : 'video';
  if (['mp3', 'm4a', 'opus', 'ogg', 'flac', 'wav', 'aac', 'm4b', 'mka'].includes(e)) return 'audio';
  if (['jpg', 'jpeg', 'png', 'webp', 'bmp'].includes(e)) return 'imagem';
  return 'texto';
}

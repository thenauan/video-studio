// ===== Tags do card no Estúdio =====
// A primeira tag escolhe o que fazer com o link ou arquivo; as seguintes são as opções dessa ação.
import React from 'react';
import { motion } from 'motion/react';
import { Film, Music, Image, Captions, Languages, FileText, RefreshCw, MonitorPlay, AudioLines, Scissors, PencilLine, Minimize2, Clapperboard, Settings2,
  Gauge, FileVideo, FileAudio, Subtitles, Timer, Sparkles, Layers, Mic, Paintbrush, HardDrive, Ruler, ImagePlay, Crop, Wand2, Ban, Check, Globe, Type, ListMusic, SkipForward, BookOpen, Images, FileImage, FileType2, Zap, Target } from 'lucide-react';
import type { ActiveSettingSelector, AppFile, MediaItem } from '../app/types';
import { useApp } from '../app/AppContext';
import { ACOES, TAGS, IDIOMAS, nomeIdioma, type Acao } from './vcatalog';
import { idiomaDeOrigem, acoesPara, opcoesPadrao, rotuloQualidade, tagVisivel, textoDaTag } from './vstudio';

type StudioAction = Acao;

// Ícones das tags (pílulas) e das opções dos pop-ups: toda opção tem ícone, como no BookStudio
const I = (C: React.ComponentType<any>) => <C size={15} className="shrink-0" />;
const TAG_ICONS: Record<string, React.ComponentType<any>> = {
  qualidade: Gauge, formato_video: FileVideo, formato_audio: FileAudio, qualidade_audio: AudioLines, legendas: Subtitles, trecho: Scissors,
  intervalo: Timer, transcrever: FileText, extras: Layers, extras_audio: Layers, idioma_legenda: Captions, idioma_legenda_destino: Languages,
  idioma_traducao: Languages, estilo_legenda: Type, destino_legenda: Subtitles, tipo_imagem: Images, formato_imagem: FileImage,
  formato_legenda: FileType2, idioma_fala: Mic, modelo: Sparkles, formato_texto: FileText, formato_destino: RefreshCw, precisao: Target,
  tamanho_alvo: HardDrive, capa_video: ImagePlay, formato_gif: Clapperboard, largura_gif: Ruler, fps_gif: Gauge,
};
const OPT_ICONS: Record<string, React.ComponentType<any>> = {
  nenhuma: Ban, nenhum: Ban, separadas: FileText, separado: FileText, embutidas: Film, video: Film, gravada: Paintbrush, audio: ListMusic,
  inteiro: Film, escolher: Crop, capitulos: BookOpen, patrocinios: SkipForward, letra: ListMusic, frases: Type, palavras: Zap,
  miniatura: Image, fotos: Images, auto: Wand2, original: Globe, __ia__: Sparkles, __traduzir__: Languages, rapido: Zap, preciso: Target,
  arquivo: ImagePlay, generica: AudioLines, true: Check, false: Ban,
};
const iconeDaOpcao = (tag: string, value: any) => {
  const partes = String(value).split(',').filter(Boolean);
  if (partes.length > 1) return I(Layers);
  return I(OPT_ICONS[String(value)] || TAG_ICONS[tag] || Settings2);
};

// Pop-ups escolhem uma opção só: o que antes era marcar vários vira uma lista de combinações ("A + B")
function combinacoes(opcoes: { value: string; label: string }[], { vazio, minimo = 0 }: { vazio?: string; minimo?: number } = {}) {
  const out: { value: string; label: string }[] = [];
  const n = opcoes.length;
  for (let mask = 0; mask < (1 << n); mask++) {
    const escolha = opcoes.filter((_, i) => mask & (1 << i));
    if (escolha.length < minimo) continue;
    out.push({ value: escolha.map(o => o.value).join(','), label: escolha.length ? escolha.map(o => o.label).join(' + ') : (vazio || 'Nenhum') });
  }
  return out.sort((a, b) => a.value.split(',').filter(Boolean).length - b.value.split(',').filter(Boolean).length);
}
const ACTION_ICONS: Record<StudioAction, React.ReactNode> = {
  baixar_video: <Film size={14} className="shrink-0" />, baixar_audio: <Music size={14} className="shrink-0" />, baixar_imagens: <Image size={14} className="shrink-0" />,
  baixar_legendas: <Captions size={14} className="shrink-0" />, gerar_legendas: <Captions size={14} className="shrink-0" />, traduzir_legendas: <Languages size={14} className="shrink-0" />,
  transcrever: <FileText size={14} className="shrink-0" />, converter: <RefreshCw size={14} className="shrink-0" />, audio_para_video: <MonitorPlay size={14} className="shrink-0" />,
  extrair_audio: <AudioLines size={14} className="shrink-0" />, cortar: <Scissors size={14} className="shrink-0" />, metadados: <PencilLine size={14} className="shrink-0" />,
  comprimir: <Minimize2 size={14} className="shrink-0" />, gif: <Clapperboard size={14} className="shrink-0" />,
};
export const actionIcon = (a: StudioAction, size = 12) => React.cloneElement(ACTION_ICONS[a] as React.ReactElement<any>, { size });

interface Props {
  file: AppFile;
  onUpdateFile: (patch: Partial<AppFile>) => void;
  activeSettingSelector: ActiveSettingSelector | null;
  setActiveSettingSelector: (s: ActiveSettingSelector | null) => void;
}

const tagClass = 'group/tag h-8 px-3.5 rounded-full bg-black/5 dark:bg-white/10 hover:bg-neutral-200/80 dark:hover:bg-[var(--hover-fill)] text-[11px] font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer';

function Tag({ id, icon, label, file, activeSettingSelector, open, title, accent }: {
  id: string; icon: React.ReactNode; label: string; file: AppFile; activeSettingSelector: ActiveSettingSelector | null;
  open: (el: HTMLElement) => void; title?: string; accent?: boolean;
}) {
  const aberto = activeSettingSelector?.id === `${id}-${file.id}`;
  return (
    <motion.button data-popup-trigger
      type="button"
      animate={aberto ? { scale: 1.22, opacity: 0, pointerEvents: 'none' } : { scale: 1, opacity: 1, pointerEvents: 'auto' }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      onClick={(e) => { e.stopPropagation(); open(e.currentTarget); }}
      className={`${tagClass} ${accent ? '!bg-winblue/15 text-winblue' : 'text-[var(--text-main)]'}`}
      title={title}
    >
      <span className={`flex shrink-0 ${accent ? 'text-winblue' : 'text-[var(--text-main)]'}`}>{icon}</span>
      <span>{label}</span>
    </motion.button>
  );
}

export function StudioTags({ file, onUpdateFile, activeSettingSelector, setActiveSettingSelector }: Props) {
  const { videoPrefs } = useApp();
  const m = file.media;
  if (!m) return null;
  const op = m.opcoes;
  const setMedia = (patch: Partial<MediaItem>) => onUpdateFile({ media: { ...m, ...patch, previsao: patch.acao ? null : m.previsao }, ...(patch.acao ? { action: patch.acao as any } : {}) });
  const set = (patch: Record<string, any>) => setMedia({ opcoes: { ...op, ...patch } });
  const sel = (id: string, el: HTMLElement, title: string, currentValue: any, options: any[], onSelect: (v: any) => void, extra: Partial<ActiveSettingSelector> = {}) =>
    setActiveSettingSelector({ id: `${id}-${file.id}`, triggerEl: el, title, currentValue,
      options: options.map(o => ({ ...o, icon: o.icon ?? iconeDaOpcao(id, o.value),
        ...(o.subpage ? { subpage: { ...o.subpage, options: o.subpage.options.map((x: any) => ({ ...x, icon: x.icon ?? I(Globe) })) } } : {}) })),
      onSelect, captions: true, ...extra });
  // Valor atual de uma lista, na ordem das opções (para casar com a combinação)
  const naOrdem = (v: any, opcoes: { value: string }[]) => { const l = lista(v); return opcoes.map(o => o.value).filter(x => l.includes(x)).join(','); };
  const common = { file, activeSettingSelector };
  // Idiomas para traduzir: nunca o próprio idioma de origem (traduzir para o mesmo idioma não faz nada)
  const idiomas = (primeiro?: { value: string; label: string }, sem?: string) => [...(primeiro ? [primeiro] : []), ...IDIOMAS.filter(([c]) => !sem || c !== sem.split('-')[0]).map(([c, n]) => ({ value: c, label: n }))];
  const lista = (v: any): string[] => Array.isArray(v) ? v : String(v || '').split(/,\s*/).filter(Boolean);
  // Trecho: seletor de relógio (só números), limitado à duração do vídeo
  const trecho = (el: HTMLElement, extra: Record<string, any> = {}) => sel('intervalo', el, 'Trecho', null, [], () => {}, {
    mode: 'time-range',
    timeRange: { inicio: op.inicio || 0, fim: op.fim ?? null, duracao: m.duracao, onSave: (inicio, fim) => set({ ...extra, inicio, fim }) },
  });

  const abrir = (tag: string, el: HTMLElement) => {
    const info = TAGS[tag];
    switch (tag) {
      case 'qualidade': {
        const fmt = op.formato_video || 'mp4';
        const qs = m.qualidades || [];
        return sel(tag, el, info.titulo, `${op.altura}|${op.hdr ? 1 : 0}`,
          qs.length ? qs.map(q => { const r = rotuloQualidade(q, fmt); return { value: `${q.altura}|${q.hdr ? 1 : 0}`, label: r.label, hint: r.hint }; })
            : [{ value: '99999|0', label: 'Melhor qualidade' }, ...[2160, 1440, 1080, 720, 480, 360].map(a => ({ value: `${a}|0`, label: `${a}p` }))],
          (v: string) => { const [a, h] = v.split('|'); set({ altura: Number(a), hdr: h === '1' }); });
      }
      case 'trecho':
        return sel(tag, el, info.titulo, op.trecho, info.opcoes!, (v: string) => {
          if (v === 'escolher') setTimeout(() => trecho(el, { trecho: 'escolher' }), 200);
          else set({ trecho: 'inteiro', inicio: null, fim: null });
        });
      case 'intervalo':
        return trecho(el);
      case 'transcrever':
        return sel(tag, el, info.titulo, Boolean(op.transcrever), [{ value: true, label: 'Sim, também o texto' }, { value: false, label: 'Não' }], (v: boolean) => set({ transcrever: v }));
      case 'idioma_legenda': {
        const ls = Object.keys(m.legendas || {});
        return sel(tag, el, info.titulo, op.traduzir_para ? '__traduzir__' : op.idioma_legenda, [
          // As legendas que o site tem: o nome do idioma e se é do autor ou automática (com uma só, ela aparece sozinha)
          ...ls.slice(0, 60).map(l => ({ value: l, label: nomeIdioma(l) || l, hint: m.legendas![l] === 'auto' ? 'automática' : 'do autor' })),
          ...(ls.length ? (() => {
            // Traduzir a partir da legenda escolhida (ou da única/preferida), para qualquer outro idioma
            const fonte = op.idioma_legenda && !String(op.idioma_legenda).startsWith('__') ? op.idioma_legenda : ls[0];
            return [{ value: '__traduzir__', label: 'Outro idioma (traduzir)', hint: op.traduzir_para ? nomeIdioma(op.traduzir_para) : undefined,
              subpage: { title: `Traduzir de ${nomeIdioma(fonte)} para`, currentValue: op.traduzir_para, options: idiomas(undefined, fonte), onSelect: (c: string) => set({ idioma_legenda: fonte, traduzir_para: c, gerar_ia: false }) } }];
          })() : []),
          ...(ls.length ? [] : [{ value: '__ia__', label: 'Gerar pela IA, ouvindo a fala' }]),
        ], (v: string) => set({ idioma_legenda: v, traduzir_para: null, gerar_ia: v === '__ia__' }));
      }
      case 'idioma_legenda_destino':
        return sel(tag, el, info.titulo, op.idioma_legenda_destino || 'original', idiomas({ value: 'original', label: 'O mesmo da fala' }, op.idioma_fala && op.idioma_fala !== 'auto' ? op.idioma_fala : m.idioma), (v: string) => set({ idioma_legenda_destino: v }));
      case 'idioma_traducao':
        { const origem = idiomaDeOrigem(m, op);
          return sel(tag, el, origem ? `Traduzir de ${nomeIdioma(origem)} para` : info.titulo, op.idioma_traducao, idiomas(undefined, origem), (v: string) => set({ idioma_traducao: v })); }
      case 'destino_legenda': {
        const comVideo = m.origem === 'link' ? !m.soAudio : m.tipo === 'video';
        const opcoes = [
          ...(comVideo ? [{ value: 'video', label: 'Dentro do vídeo', description: 'Liga e desliga no player' }, { value: 'gravada', label: 'Gravada na imagem', description: 'Aparece em qualquer lugar' }]
            : [{ value: 'audio', label: 'Letra dentro do áudio', description: 'Players de música' }]),
          { value: 'separado', label: 'Arquivos separados (SRT)' },
        ];
        return sel(tag, el, info.titulo, naOrdem(op.destino_legenda, opcoes), combinacoes(opcoes, { minimo: 1 }), (v: string) => set({ destino_legenda: lista(v).length ? lista(v) : ['separado'] }));
      }
      default:
        if (!info?.opcoes) return;
        if (info.tipo === 'marcar') return sel(tag, el, info.titulo, naOrdem(op[tag], info.opcoes), combinacoes(info.opcoes, { minimo: tag === 'formato_texto' ? 1 : 0, vazio: 'Nenhum extra' }), (v: string) => set({ [tag]: lista(v) }));
        return sel(tag, el, info.titulo, op[tag], info.opcoes, (v: any) => set({ [tag]: v }));
    }
  };

  const acoes = acoesPara(m);
  return (
    <>
      <Tag id="action" {...common} accent icon={actionIcon(m.acao, 12)} label={ACOES[m.acao].rotulo} title="O que fazer"
        open={(el) => sel('action', el, 'O que fazer', m.acao, acoes.map(a => ({ value: a, label: ACOES[a].rotulo, description: ACOES[a].descricao, icon: ACTION_ICONS[a] })),
          (a: Acao) => setMedia({ acao: a, opcoes: opcoesPadrao({ ...m, acao: a }, a, videoPrefs) }))} />
      {ACOES[m.acao].tags.filter(t => tagVisivel(m, t)).map(t => {
        const { texto } = textoDaTag(m, t);
        const Icone = TAG_ICONS[t] || Settings2;
        return <Tag key={t} id={t} {...common} icon={<Icone size={12} />} label={texto} title={TAGS[t]?.titulo} open={(el) => abrir(t, el)} />;
      })}
    </>
  );
}

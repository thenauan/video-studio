// ===== Tópicos da Ajuda =====
// Cada faixa da Ajuda abre a tela de tópico (HelpTopicScreen) com: introdução, passo a passo,
// recursos e detalhes e perguntas frequentes — no mesmo modelo do Audiobook Player.
import React from 'react';
import {
  FileText, AudioWaveform, Languages, FolderOpen, Keyboard, Upload, Tags, Mic, ListOrdered, BookA, RefreshCcw,
  Gauge, Layers, HardDrive, FileAudio, Music4, Captions, BookOpenText, Wand2, Globe, ShieldCheck, Search,
  MousePointerClick, Code2, Clock, FolderCog, BookHeadphones, Trash2, Play, Pencil, ArrowDownAZ, Info, LayoutGrid,
  Feather, Cpu, Sparkles, Zap,
} from 'lucide-react';
import { AiStarsIcon } from '../components/AppGlyph';

type IconType = React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;

export interface HelpStep { title: string; text: string }
export interface HelpFeature { icon: IconType; title: string; text: string }
export interface HelpFaq { q: string; a: string }

export interface HelpTopic {
  id: string;
  title: string;
  subtitle: string;
  gradient: string;
  icon: IconType;
  intro: string;
  steps: HelpStep[];
  features: HelpFeature[];
  faq?: HelpFaq[];
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'studio',
    title: 'O Estúdio: o que fazer com cada vídeo',
    subtitle: 'Links e arquivos juntos, e a primeira tag do card escolhe a ação',
    gradient: 'from-red-600 via-rose-600 to-orange-500',
    icon: Wand2,
    intro: 'O VideoStudio junta num lugar só baixar, converter, cortar, comprimir, legendar e transcrever. Cole um link (YouTube e centenas de outros sites) ou solte vídeos, áudios e legendas no Estúdio: cada um vira um card, e a primeira tag do card diz o que fazer com ele. As outras tags mudam conforme a ação.',
    steps: [
      { title: 'Cole um link ou solte arquivos', text: 'Cole o link no campo do Estúdio (vídeo, playlist ou canal) ou arraste arquivos para a tela. Uma playlist vira um card para cada vídeo.' },
      { title: 'Escolha a ação na primeira tag', text: 'Links: baixar vídeo, áudio, imagens ou legendas. Arquivos: converter, cortar, comprimir, extrair o áudio, criar GIF, editar metadados. Nos dois: gerar, traduzir e transcrever legendas.' },
      { title: 'Ajuste as outras tags', text: 'Qualidade, formato, trecho, idioma, estilo da legenda e o que mais a ação pedir. Em Informações você vê o tamanho e o tempo estimados.' },
      { title: 'Toque no botão do cabeçalho', text: 'O nome do botão segue as ações da fila (Baixar, Converter, Legendar...). Cada card mostra o progresso e, ao terminar, vai para a Biblioteca.' },
    ],
    features: [
      { icon: Layers, title: 'Vários ao mesmo tempo', text: 'Os cards rodam em paralelo (quantos, você escolhe nos Ajustes); os outros esperam "Na fila".' },
      { icon: FolderOpen, title: 'Sem copiar arquivos grandes', text: 'No app de computador, o Estúdio lê o arquivo direto do disco, mesmo vídeos de vários GB.' },
      { icon: Sparkles, title: 'Componentes quando precisa', text: 'A transcrição por IA é instalada só na primeira vez que você gera legendas ou transcreve.' },
    ],
    faq: [
      { q: 'Quais sites funcionam?', a: 'YouTube, Instagram, TikTok, X, Vimeo, Twitch e centenas de outros. Vídeos privados ou só para membros precisam dos cookies do navegador (Ajustes › Downloads).' },
      { q: 'Posso parar e continuar depois?', a: 'Sim. Toque no ✕ do card: o trabalho para e o card volta para a fila. Downloads continuam de onde pararam.' },
    ],
  },
  {
    id: 'download',
    title: 'Baixar vídeos, áudios e imagens',
    subtitle: 'Qualidade, formato, trecho e legendas em cada card',
    gradient: 'from-rose-600 via-red-600 to-red-500',
    icon: Upload,
    intro: 'Com um link no Estúdio, a primeira tag escolhe o que baixar: o vídeo, só o áudio (com capa e metadados), a miniatura ou as fotos do post, ou as legendas do site.',
    steps: [
      { title: 'Qualidade', text: 'A tag de qualidade lista as resoluções que o site oferece, com o tamanho estimado de cada uma.' },
      { title: 'Formato', text: 'MP4, MKV ou WEBM para vídeo; MP3, M4A, Opus, FLAC ou WAV para áudio.' },
      { title: 'Trecho', text: 'Baixe só uma parte: escreva o início e o fim (por exemplo, 0:30 - 1:45).' },
      { title: 'Legendas e extras', text: 'Junte as legendas do site, os capítulos, a miniatura e os metadados ao arquivo.' },
    ],
    features: [
      { icon: ListOrdered, title: 'Playlists e canais', text: 'Cada vídeo vira um card, e dá para tirar os que não quer antes de baixar.' },
      { icon: ShieldCheck, title: 'Cookies', text: 'Para vídeos com login, o app usa os cookies do navegador escolhido nos Ajustes.' },
    ],
  },
  {
    id: 'converter',
    title: 'Converter, cortar e comprimir',
    subtitle: 'Arquivos do computador ou baixados agora',
    gradient: 'from-orange-600 via-red-600 to-rose-600',
    icon: AiStarsIcon,
    intro: 'Com um arquivo no Estúdio (ou um link), escolha na primeira tag converter o formato, cortar um trecho, comprimir para um tamanho, extrair o áudio, criar um GIF, transformar um áudio em vídeo com capa ou editar os metadados.',
    steps: [
      { title: 'Converter formato', text: 'Escolha o formato de destino: o app copia o vídeo sem reconverter quando dá, o que é bem mais rápido.' },
      { title: 'Cortar', text: 'Escreva o intervalo e escolha entre corte rápido (no quadro-chave mais próximo) ou exato.' },
      { title: 'Comprimir', text: 'Escolha o tamanho final (por exemplo, 25 MB para mandar por mensagem).' },
      { title: 'GIF', text: 'Um trecho do vídeo em GIF ou WEBP animado, com largura e quadros por segundo.' },
    ],
    features: [
      { icon: FileAudio, title: 'Extrair áudio', text: 'O som do vídeo em MP3, M4A, Opus, FLAC ou WAV.' },
      { icon: Pencil, title: 'Metadados', text: 'Título, artista, capa e capítulos gravados sem reconverter.' },
    ],
  },
  {
    id: 'subtitles',
    title: 'Legendas e transcrição',
    subtitle: 'A IA ouve a fala e escreve',
    gradient: 'from-red-600 via-orange-600 to-amber-500',
    icon: Captions,
    intro: 'Gerar legendas cria a legenda a partir da fala, no idioma do vídeo ou traduzida. Traduzir legendas passa um SRT, VTT ou LRC para outro idioma. Transcrever entrega o texto do que é falado.',
    steps: [
      { title: 'Idioma da fala', text: 'Deixe em automático ou escolha o idioma para um resultado mais preciso.' },
      { title: 'Estilo', text: 'Legenda comum ou animada palavra por palavra (estilo Reels e TikTok).' },
      { title: 'Destino', text: 'Arquivo separado (SRT ou VTT) ou queimada no vídeo.' },
      { title: 'Modelo', text: 'Modelos maiores acertam mais, mas demoram mais. A placa de vídeo NVIDIA é usada quando existe.' },
    ],
    features: [
      { icon: Languages, title: 'Tradução', text: 'Legendas e transcrições para dezenas de idiomas, com Google grátis, Ollama grátis no computador, NVIDIA NIM grátis (Nemotron 3.5 Super, Nemotron Lightning, Qwen 4 e Laguna) ou outros provedores de IA.' },
      { icon: FileText, title: 'Texto', text: 'Transcrição em TXT, SRT, VTT ou LRC.' },
    ],
  },
  {
    id: 'converted',
    title: 'Biblioteca',
    subtitle: 'Tudo o que foi baixado e criado',
    gradient: 'from-zinc-700 via-red-700 to-red-600',
    icon: LayoutGrid,
    intro: 'Cada resultado vai para a Biblioteca, separado em vídeos, áudios, imagens e textos. Dali você abre o arquivo, vê na pasta, edita os dados ou leva de volta ao Estúdio.',
    steps: [
      { title: 'Abra e veja na pasta', text: 'Nos três pontinhos de cada item, abra o arquivo ou mostre-o na pasta.' },
      { title: 'De volta ao Estúdio', text: 'Um item da Biblioteca pode voltar ao Estúdio para outra ação (cortar, legendar, comprimir...).' },
      { title: 'Filtre e ordene', text: 'A barra de filtro do cabeçalho separa por tipo e ordena por nome ou data.' },
    ],
    features: [
      { icon: Trash2, title: 'Excluir', text: 'Tirar da Biblioteca ou apagar também o arquivo do computador.' },
      { icon: Search, title: 'Pesquisa', text: 'A Pesquisa do menu encontra itens da Biblioteca pelo título ou canal.' },
    ],
  },
  {
    id: 'folders',
    title: 'Pastas e arquivos',
    subtitle: 'Onde ficam os resultados',
    gradient: 'from-red-700 via-rose-700 to-zinc-700',
    icon: FolderCog,
    intro: 'Por padrão, tudo vai para Downloads › VideoStudio. Você pode escolher outra pasta em Ajustes.',
    steps: [
      { title: 'Escolha a pasta', text: 'Em Ajustes › Armazenamento e pastas, toque em Alterar.' },
      { title: 'Nome do arquivo', text: 'O nome vem do título do card; edite o título antes de começar para mudar o nome.' },
    ],
    features: [
      { icon: HardDrive, title: 'Sem duplicar', text: 'Se o arquivo já existe, o app cria um nome novo em vez de apagar o antigo.' },
    ],
  },
  {
    id: 'lite',
    title: 'Modo leve',
    subtitle: 'Menos efeitos e um trabalho por vez em computadores fracos',
    gradient: 'from-teal-600 via-emerald-600 to-green-500',
    icon: Feather,
    intro: 'O modo leve é para computadores mais fracos: deixa a interface mais leve (menos efeitos visuais) e roda um card por vez. Fica mais lento, mas o computador continua rápido.',
    steps: [
      { title: 'Ligue o modo leve', text: 'Em Ajustes › Sistema e sobre, ative "Modo leve".' },
      { title: 'Na interface, vale na hora', text: 'O desfoque some, os fundos animados ficam parados e os cards e pop-ups ficam opacos.' },
      { title: 'No Estúdio, vale no próximo', text: 'Os próximos cards rodam um por vez. O que já está em andamento continua como começou.' },
    ],
    features: [
      { icon: Sparkles, title: 'Interface', text: 'Sem desfoque de fundo, fundos de cor parados e cards e pop-ups opacos.' },
      { icon: Cpu, title: 'Um por vez', text: 'Em vez de vários cards juntos, roda um e deixa os outros "Na fila".' },
    ],
  },
  {
    id: 'tips',
    title: 'Atalhos e dicas',
    subtitle: 'Colar links, arrastar arquivos, pesquisa e modo de desenvolvedor',
    gradient: 'from-pink-600 via-rose-600 to-red-600',
    icon: Keyboard,
    intro: 'Alguns atalhos para usar o app mais rápido.',
    steps: [
      { title: 'Cole vários links', text: 'Cole um texto com vários links: cada um vira um card.' },
      { title: 'Arraste e solte', text: 'Arraste vídeos e áudios de qualquer pasta direto para a tela do Estúdio.' },
      { title: 'Conheça outros apps', text: 'Em "Outros Apps" estão o BookStudio e o Audiobook Player.' },
      { title: 'Pesquise', text: 'A Pesquisa encontra itens da Biblioteca pelo título ou canal.' },
    ],
    features: [
      { icon: MousePointerClick, title: 'Menus que nascem do botão', text: 'Os pop-ups crescem a partir do botão clicado; clique fora para fechar.' },
      { icon: Search, title: 'Pesquisa', text: 'As últimas pesquisas ficam guardadas e podem ser apagadas.' },
      { icon: Code2, title: 'Modo de desenvolvedor', text: 'Digite //dev na Pesquisa para abrir simulações de teste.' },
    ],
  },
];

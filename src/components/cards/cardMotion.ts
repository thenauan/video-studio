// Animações dos cards de e-book no Conversor (entrar na lista, sair dela e virar "convertendo").
// Os dois cards (a converter / convertendo) usam o mesmo layoutId, então o card desliza de uma seção
// para a outra em vez de sumir e reaparecer.
import { useLayoutEffect, useState, type RefObject } from 'react';
import type { TargetAndTransition, Transition } from 'motion/react';
import { useMotionPrefs } from '../../lib/motionPrefs';

export const ebookLayoutId = (id: string) => `ebook-card-${id}`;

const LAYOUT_SPRING: Transition = { type: 'spring', stiffness: 520, damping: 42, mass: 0.8 };

export const CARD_INITIAL = { opacity: 0, y: 18, scale: 0.97 };
// Só posição, tamanho e opacidade: animar desfoque num card inteiro trava
export const CARD_ANIMATE: TargetAndTransition = { opacity: 1, x: 0, y: 0, scale: 1 };
// Sair da lista: encolhe até sumir, rápido; ao mesmo tempo o espaço dele fecha e os de baixo sobem
// (a margem negativa engole o espaço entre os cards)
const SAIDA_ESPACO: Transition = { duration: 0.26, ease: [0.3, 0, 0.2, 1] };
export const CARD_EXIT: TargetAndTransition = {
  opacity: 0,
  scale: 0.4,
  height: 0,
  paddingTop: 0,
  paddingBottom: 0,
  marginBottom: -16,
  transition: {
    scale: { duration: 0.2, ease: [0.4, 0, 1, 1] },
    opacity: { duration: 0.16, ease: [0.4, 0, 1, 1], delay: 0.04 },
    height: SAIDA_ESPACO, paddingTop: SAIDA_ESPACO, paddingBottom: SAIDA_ESPACO, marginBottom: SAIDA_ESPACO,
  },
};

// Ao virar "convertendo", o card já vem do lugar do anterior (layoutId): só um leve ajuste de opacidade
export const CONVERTING_INITIAL = { opacity: 0.6, scale: 0.985 };

export function cardTransition(delay = 0): Transition {
  return {
    layout: LAYOUT_SPRING,
    opacity: { duration: 0.18, ease: 'easeOut', delay },
    y: { type: 'spring', stiffness: 420, damping: 34, mass: 0.8, delay },
    scale: { type: 'spring', stiffness: 420, damping: 34, mass: 0.8, delay },
  };
}

// ===== Item novo "cuspido" pela luz =====
// Como na página do celular do Player: o texto de adicionar some rápido; o card nasce minúsculo dentro da luz, que
// ganha a cor da capa; ele cresce um pouco ali e é lançado com mola até o lugar dele na lista, e o espaço abre aos
// poucos enquanto ele chega (os outros cards só descem nessa hora). No meio do caminho a luz volta às cores do app;
// no fim o texto reaparece. Vários de uma vez saem um depois do outro.
// Cards que já apareceram nesta sessão: só os novos fazem a entrada (voltar ao Estúdio não repete a animação)
const jaVistos = new Set<string>();
const jaNaFila = new WeakSet<HTMLElement>();

// Mola da chegada (passa um pouco do ponto e volta), em CSS linear()
const MOLA_CUSPE = 'linear(0, 0.035, 0.13, 0.27, 0.43, 0.59, 0.73, 0.85, 0.94, 1.0, 1.04, 1.06, 1.065, 1.06, 1.05, 1.035, 1.02, 1.01, 1.0, 0.995, 0.993, 0.994, 0.996, 0.998, 1)';
const DURACAO = 640;
const esperar = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
let fila: Promise<void> = Promise.resolve();
let cuspindo = 0;
/** Avisos para a tela: a luz muda de cor (`luz-tinta`, cor ou null) e o texto de adicionar some/volta (`cuspindo`) */
const avisar = (nome: string, detail: unknown) => window.dispatchEvent(new CustomEvent(nome, { detail }));

function cuspir(el: HTMLElement, cor: () => string | undefined): Promise<void> {
  cuspindo++;
  avisar('cuspindo', true);
  // A cor da capa às vezes chega um instante depois: espera um pouco por ela
  const comCor = new Promise<void>(resolve => {
    const fim = Date.now() + 400;
    const olha = () => (cor() || Date.now() > fim ? resolve() : setTimeout(olha, 40));
    olha();
  });
  return comCor.then(() => {
    if (!el.isConnected) return;
    avisar('luz-tinta', cor() || null);
    const fim = el.getBoundingClientRect();
    const origem = document.querySelector('[data-glow-origin]')?.getBoundingClientRect();
    const dx = origem ? origem.left + origem.width / 2 - (fim.left + fim.width / 2) : 0;
    const dy = origem ? origem.top + origem.height / 2 - (fim.top + fim.height / 2) : -80;
    const gap = parseFloat(getComputedStyle(el.parentElement || el).rowGap) || 0;
    const ocupa = el.offsetHeight + gap;
    el.style.marginBottom = '';
    el.style.visibility = '';
    el.style.zIndex = '2';
    const voo = el.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(0.04)`, opacity: 0, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' },
      { transform: `translate(${dx}px, ${dy}px) scale(0.26)`, opacity: 1, offset: 0.3, easing: MOLA_CUSPE },
      { transform: 'none', opacity: 1 },
    ], { duration: DURACAO, fill: 'backwards' });
    // O espaço na lista abre enquanto ele chega (até sair da luz, a margem negativa o deixa por cima dos outros)
    el.animate([
      { marginBottom: `${-ocupa}px` },
      { marginBottom: `${-ocupa}px`, offset: 0.34, easing: 'cubic-bezier(0.25, 0.8, 0.25, 1)' },
      { marginBottom: '0px' },
    ], { duration: DURACAO });
    // Quando ele já está num tamanho médio, a luz volta às cores do app
    setTimeout(() => avisar('luz-tinta', null), 300);
    return new Promise<void>(r => { voo.onfinish = () => r(); voo.oncancel = () => r(); setTimeout(r, DURACAO + 120); });
  }).then(() => {
    el.style.zIndex = '';
    cuspindo--;
    if (cuspindo === 0) setTimeout(() => { if (cuspindo === 0) avisar('cuspindo', false); }, 80);
  });
}

/** Entrada do card: se é novo, a luz o "cospe" na lista (ver acima). `cor` dá a cor de destaque da capa.
 *  No modo leve fica a entrada simples. */
export function useCardEntrance(id: string, delay: number, ref: RefObject<HTMLElement | null>, cor: () => string | undefined = () => undefined) {
  const { lite } = useMotionPrefs();
  const [novo] = useState(() => !jaVistos.has(id));
  const voa = novo && !lite && !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  useLayoutEffect(() => {
    jaVistos.add(id);
    const el = ref.current;
    if (!voa || !el || jaNaFila.has(el)) return; // em desenvolvimento o React roda isto duas vezes
    jaNaFila.add(el);
    // Até a vez dele, fica escondido e sem ocupar espaço (a lista não se mexe)
    const gap = parseFloat(getComputedStyle(el.parentElement || el).rowGap) || 0;
    el.style.visibility = 'hidden';
    el.style.marginBottom = `${-(el.offsetHeight + gap)}px`;
    fila = fila.then(() => cuspir(el, cor)).catch(() => undefined);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!novo || voa) return { initial: false as const, animate: CARD_ANIMATE, transition: cardTransition() };
  return { initial: CARD_INITIAL, animate: CARD_ANIMATE, transition: cardTransition(delay) };
}

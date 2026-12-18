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
export const CARD_EXIT: TargetAndTransition = {
  opacity: 0,
  scale: 0.94,
  transition: { duration: 0.14, ease: [0.4, 0, 0.2, 1] as const },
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

// ===== Item novo saindo do brilho do topo =====
// Cards que já apareceram nesta sessão: só os novos fazem a entrada (voltar ao Estúdio não repete a animação)
const jaVistos = new Set<string>();

/** Entrada do card: se é novo, nasce pequeno no centro do brilho ([data-glow-origin]) e vai até o lugar dele.
 *  Só mede uma vez; no modo leve fica a entrada simples. */
export function useCardEntrance(id: string, delay: number, ref: RefObject<HTMLElement | null>) {
  const { lite } = useMotionPrefs();
  const [novo] = useState(() => !jaVistos.has(id));
  const [origem, setOrigem] = useState<{ x: number; y: number } | null>(null);
  const voa = novo && !lite;

  useLayoutEffect(() => {
    jaVistos.add(id);
    if (!voa) return;
    // O card monta invisível e só depois voa: a montagem (o momento mais pesado) não come o começo do movimento
    let quadro = requestAnimationFrame(() => { quadro = requestAnimationFrame(() => {
      const card = ref.current?.getBoundingClientRect();
      const luz = document.querySelector('[data-glow-origin]')?.getBoundingClientRect();
      setOrigem(card && luz
        ? { x: luz.left + luz.width / 2 - (card.left + card.width / 2), y: luz.top + luz.height / 2 - (card.top + card.height / 2) }
        : { x: 0, y: -80 });
    }); });
    return () => cancelAnimationFrame(quadro);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!novo) return { initial: false as const, animate: CARD_ANIMATE, transition: cardTransition() };
  if (!voa) return { initial: CARD_INITIAL, animate: CARD_ANIMATE, transition: cardTransition(delay) };
  if (!origem) return { initial: { opacity: 0 }, animate: { opacity: 0 }, transition: cardTransition() };
  const mola: Transition = { type: 'spring', stiffness: 300, damping: 28, mass: 0.8, delay };
  return {
    initial: { opacity: 0 },
    animate: {
      x: [origem.x, 0], y: [origem.y, 0], scale: [0.2, 1], opacity: [0, 1],
    } as TargetAndTransition,
    transition: {
      layout: LAYOUT_SPRING, x: mola, y: mola, scale: mola,
      opacity: { duration: 0.16, ease: 'easeOut', delay },
    } as Transition,
  };
}

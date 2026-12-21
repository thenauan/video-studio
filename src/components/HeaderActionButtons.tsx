// ===== Ações do cabeçalho =====
// Cada ação é um botão redondo com uma única função (sem menu de três pontinhos). Ao passar o mouse,
// o botão cresce e brilha, como o botão de voltar. Ações destrutivas pedem confirmação no cartão da base;
// ações que abrem um pop-up recebem o próprio botão como origem (o pop-up nasce dele), inclusive as
// confirmações.
import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { morphTriggerAnimate } from './Popovers';
import { AnchoredPopup } from './AnchoredPopup';
import { ConfirmView, type MobileHeaderAction } from './MobileHeaderActions';
import { cn } from '../lib/cn';
import { HEADER_SWAP } from '../lib/motion';

export interface HeaderAction extends MobileHeaderAction {
  // O pop-up desta ação está aberto (o botão "vira" o pop-up)
  open?: boolean;
  tone?: 'default' | 'accent' | 'danger' | 'warning';
  // Texto ao lado do ícone (vira uma pílula): só para a ação principal da tela
  text?: string;
  // Sem nada para fazer agora: aparece apagado e não responde
  disabled?: boolean;
  // Um elemento próprio no lugar do botão (ex.: a barra de filtros da Biblioteca)
  custom?: React.ReactNode;
  // Ação principal da tela com luz própria (o botão de começar do Estúdio)
  glow?: boolean;
  // Brilho leve, para chamar a atenção sem texto (a versão nova do app)
  softGlow?: boolean;
}

const base = "w-9 h-9 flex items-center justify-center rounded-full shadow-xl backdrop-blur-3xl transition-[background-color,border-color,box-shadow,color] duration-200 cursor-pointer [&_svg]:text-inherit";
const TONES: Record<NonNullable<HeaderAction['tone']>, string> = {
  default: "bg-card/75 text-[var(--text-main)] hover:bg-[var(--hover-fill)]",
  accent: "bg-winblue/20 text-winblue hover:bg-winblue/30",
  danger: "bg-card/75 text-red-500 hover:bg-red-500/20",
  warning: "bg-amber-500/15 text-amber-400 hover:bg-amber-500/25",
};

const SPRING = { type: 'spring' as const, stiffness: 520, damping: 36, mass: 0.55 };

export function HeaderActionButtons({ actions }: { actions: HeaderAction[] }) {
  const [confirming, setConfirming] = useState<{ action: HeaderAction; anchor: HTMLElement } | null>(null);

  // Trocar de tela ou abrir outro pop-up fecha a confirmação
  const confirmingRef = useRef(confirming);
  confirmingRef.current = confirming;
  useEffect(() => {
    const onCloseAll = () => { if (confirmingRef.current) setConfirming(null); };
    window.addEventListener('close-all-popups', onCloseAll);
    return () => window.removeEventListener('close-all-popups', onCloseAll);
  }, []);

  return (
    <div className="flex items-center gap-2.5">
      {/* Trocar de tela: os itens da tela anterior somem num fade encolhendo e os da nova surgem crescendo com a mola
          (passam um pouco do tamanho e se ajustam ao lugar), como os botões de vidro do iOS */}
      <AnimatePresence initial={false} mode="wait">
        <motion.div key={actions.map(a => a.id).join('|') || 'vazio'} className="flex items-center gap-2.5" initial="initial" animate="animate" exit="exit">
        {actions.map(action => <motion.span key={action.id} variants={HEADER_SWAP as any} className="flex">{(() => {
          if (action.custom) {
            return (
              <div className="flex">{action.custom}</div>
            );
          }
          const tone = action.tone || (action.danger ? 'danger' : action.active ? 'accent' : 'default');
          return (
            <motion.button data-popup-trigger
              key={action.id}
              initial={false}
              animate={action.open || confirming?.action.id === action.id ? morphTriggerAnimate(true) : { opacity: action.disabled ? 0.4 : 1, scale: 1, pointerEvents: 'auto' as const }}
              transition={SPRING}
              aria-label={action.label}
              aria-disabled={action.disabled || undefined}
              title={action.label}
              onClick={(e) => {
                e.stopPropagation();
                if (action.disabled) return;
                window.dispatchEvent(new Event('close-all-popups'));
                if (action.confirm) setConfirming({ action, anchor: e.currentTarget });
                else action.onClick?.(e.currentTarget);
              }}
              className={cn(
                base,
                TONES[tone],
                action.text && "w-auto px-4 gap-2 text-xs font-semibold",
                action.softGlow && !action.disabled && "relative",
                action.disabled && "cursor-not-allowed hover:bg-card/75 hover:shadow-xl",
                action.glow && !action.disabled && "relative bg-winblue/20 text-winblue hover:bg-winblue/30 ring-1 ring-inset ring-winblue/70 shadow-[0_0_16px_rgba(var(--winblue-rgb),0.45),inset_0_0_10px_rgba(var(--winblue-rgb),0.25)] px-5 text-[13px]"
              )}
            >
              {action.glow && !action.disabled && (
                <motion.span aria-hidden="true" className="absolute -inset-1 -z-10 rounded-full ring-2 ring-winblue/60 blur-[6px] pointer-events-none"
                  animate={{ opacity: [0.4, 0.9, 0.4] }}
                  transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }} />
              )}
              {/* Brilho leve: a mesma luz do botão de começar, mais suave (e parada para quem prefere menos movimento) */}
              {action.softGlow && !action.disabled && (
                <motion.span aria-hidden="true" className="absolute -inset-0.5 -z-10 rounded-full ring-2 ring-winblue/50 blur-[5px] pointer-events-none motion-reduce:!opacity-60"
                  animate={{ opacity: [0.25, 0.75, 0.25] }}
                  transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }} />
              )}
              {/* Botões com texto: o ícone fica à direita do texto */}
              {action.text && <span>{action.text}</span>}
              {action.icon}
            </motion.button>
          );
        })()}</motion.span>)}
        </motion.div>
      </AnimatePresence>

      <AnimatePresence>
        {confirming?.action.confirm && (
          <AnchoredPopup key="header-confirm" anchor={confirming.anchor} width={300} estimatedHeight={confirming.action.confirm.estimatedHeight ?? 150} onClose={() => setConfirming(null)}>
            <ConfirmView action={confirming.action} onCancel={() => setConfirming(null)} />
          </AnchoredPopup>
        )}
      </AnimatePresence>
    </div>
  );
}

export default HeaderActionButtons;

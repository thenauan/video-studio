// Marca de seleção sobre a capa dos itens da Biblioteca (modo "selecionar para excluir"), como no Audiobook Player:
// um véu escuro sobre a capa e, no centro, o círculo que fica na cor de destaque quando o item está marcado.
// O pai precisa ser `relative`. Fica por cima da capa e captura o clique.
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2 } from 'lucide-react';
import { cn } from '../lib/cn';

export function SelectionCheck({ active, selected, onToggle, rounded = 'rounded-3xl' }: { active: boolean; selected: boolean; onToggle: () => void; rounded?: string }) {
  return (
    <AnimatePresence>
      {active && (
        <motion.button
          type="button"
          key="selection"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => { e.stopPropagation(); onToggle(); }}
          aria-pressed={selected}
          aria-label={selected ? 'Desmarcar' : 'Selecionar'}
          className={cn(
            'absolute inset-0 z-20 cursor-pointer flex items-center justify-center bg-black/25',
            rounded,
          )}
        >
          <motion.span
            initial={false}
            animate={selected ? { scale: 1 } : { scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 520, damping: 28 }}
            className={cn(
              'w-9 h-9 rounded-full border-2 flex items-center justify-center transition-colors',
              selected ? 'bg-winblue border-winblue text-white shadow-lg' : 'border-white/70 bg-black/30 text-transparent'
            )}
          >
            <CheckCircle2 size={18} />
          </motion.span>
        </motion.button>
      )}
    </AnimatePresence>
  );
}

export default SelectionCheck;

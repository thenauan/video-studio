// ===== Tela: synopsis (sinopse completa) =====
// Como no Audiobook Player: "Sinopse de <título>" e o texto inteiro, no fundo da cor da capa da página de onde veio.
import React from 'react';
import { motion } from 'motion/react';
import { transicaoConteudo } from '../navigation/transitions';
import { useOpenSynopsis } from '../components/SynopsisSection';
import { CoverPageTint } from '../components/CoverPageTint';

export function SynopsisScreen() {
  const s = useOpenSynopsis();
  if (!s) return null;
  const conteudo = (
    <motion.div key="screen-synopsis" variants={transicaoConteudo} initial="escondido" animate="visivel" exit="saindo" className="space-y-8 relative w-full">
      <div>
        <h1 className="text-4xl md:text-5xl font-semibold text-[var(--text-main)] mb-8 tracking-tight">{`Descrição de ${s.title}`}</h1>
        <p className="text-xl text-[var(--text-main)]/90 leading-relaxed whitespace-pre-line select-text">{s.text}</p>
      </div>
    </motion.div>
  );
  return s.color ? <CoverPageTint color={s.color}>{conteudo}</CoverPageTint> : conteudo;
}

export default SynopsisScreen;

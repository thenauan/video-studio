// ===== Pop-up da versão nova =====
// Nasce do botão com brilho do cabeçalho (AnchoredPopup, como as confirmações do cabeçalho) e segue o desenho do
// ConfirmPanel: título, texto e dois botões com ícone e texto (Atualizar agora e Ver novidades).
import { AnimatePresence, motion } from 'motion/react';
import { Download, RotateCw, Sparkles } from 'lucide-react';
import { AnchoredPopup } from './AnchoredPopup';
import { useApp } from '../app/AppContext';
import { closeUpdatePopup, useUpdatePopupAnchor } from '../app/updatePopup';

export function UpdateHeaderPopup() {
  const anchor = useUpdatePopupAnchor();
  const { updateInfo, updateStatus, installUpdate, restartToUpdate, navigateTo } = useApp();
  const etapa = updateStatus.stage;
  const pct = Math.round((updateStatus.progress || 0) * 100);
  const versao = updateInfo?.latest || updateStatus.version || '';
  const ocupado = etapa === 'downloading' || etapa === 'installing' || etapa === 'deps' || etapa === 'restarting';

  const titulo = etapa === 'ready' ? `Versão ${versao} pronta`
    : etapa === 'downloading' ? `Baixando a versão ${versao}`
    : etapa === 'installing' || etapa === 'deps' ? `Instalando a versão ${versao}`
    : etapa === 'restarting' ? 'Reiniciando…'
    : `Versão ${versao} disponível`;
  const texto = etapa === 'ready' ? 'Reinicie o app para usar a versão nova. Seus vídeos, a Biblioteca e os ajustes continuam como estão.'
    : etapa === 'downloading' || etapa === 'installing' ? `${pct}%. Você pode continuar usando o app.`
    : etapa === 'deps' ? 'Instalando os componentes novos. Pode levar alguns minutos.'
    : etapa === 'error' ? `A atualização falhou: ${updateStatus.message || 'erro desconhecido'}`
    : 'Veja as novidades e atualize quando quiser. Seus vídeos, a Biblioteca e os ajustes continuam como estão.';
  const principal = etapa === 'ready'
    ? { label: 'Reiniciar e atualizar', icon: <RotateCw size={13} className="shrink-0" />, onClick: () => restartToUpdate() }
    : { label: ocupado ? `Baixando ${pct}%` : 'Atualizar agora', icon: <Download size={13} className="shrink-0" />, onClick: () => installUpdate() };

  return (
    <AnimatePresence>
      {anchor && (
        <AnchoredPopup key="update-popup" anchor={anchor} width={300} estimatedHeight={ocupado ? 170 : 150} onClose={closeUpdatePopup}>
          <div className="flex flex-col p-4 text-left rtl:text-right">
            <h4 className="text-sm font-bold text-[var(--text-main)] px-1 mb-1.5">{titulo}</h4>
            <p className="text-xs text-[var(--text-muted)] px-1 mb-4 leading-relaxed">{texto}</p>
            {(etapa === 'downloading' || etapa === 'installing') && (
              <div className="mx-1 mb-4 h-1.5 rounded-full bg-[var(--text-main)]/10 overflow-hidden">
                <div className="h-full bg-winblue rounded-full transition-[width] duration-300" style={{ width: `${pct}%` }} />
              </div>
            )}
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <motion.button
                type="button"
                data-hover-grow
                disabled={ocupado}
                onClick={(e) => { e.stopPropagation(); principal.onClick(); }}
                className="h-8 px-4 rounded-full bg-card/75 shadow-md text-winblue font-semibold text-xs flex items-center gap-1.5 hover:bg-winblue/20 transition-[background-color,border-color,box-shadow] cursor-pointer [&_svg]:text-inherit disabled:opacity-60 disabled:cursor-default"
              >
                {principal.icon}
                <span className="whitespace-nowrap tabular-nums">{principal.label}</span>
              </motion.button>
              <motion.button
                type="button"
                data-hover-grow
                onClick={(e) => { e.stopPropagation(); closeUpdatePopup(); navigateTo('updates'); }}
                className="h-8 px-4 rounded-full bg-card/75 shadow-sm text-[var(--text-main)] font-semibold text-xs flex items-center gap-1.5 hover:bg-[var(--hover-fill)] transition-[background-color,border-color,box-shadow] cursor-pointer [&_svg]:text-inherit"
              >
                <Sparkles size={13} className="shrink-0" />
                <span className="whitespace-nowrap">Ver novidades</span>
              </motion.button>
            </div>
          </div>
        </AnchoredPopup>
      )}
    </AnimatePresence>
  );
}

export default UpdateHeaderPopup;

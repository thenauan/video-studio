// ===== Tela: settings-updates (Ajustes › Sistema e sobre › Atualizações) =====
// Procurar ao abrir o app, atualizar automaticamente e procurar agora. As linhas são as de Sistema e sobre.
import { motion } from 'motion/react';
import { Power, Download, RefreshCw, RotateCw, Loader2, Sparkles } from 'lucide-react';
import { transicaoConteudo } from '../navigation/transitions';
import { APP_VERSION } from '../app/screens';
import { useApp } from '../app/AppContext';
import { SettingToggle } from '../components/cards/SettingToggle';

export function SettingsUpdatesScreen() {
  const { navigateTo, showToast, autoUpdate, setAutoUpdate, checkOnStart, setCheckOnStart, lastCheck, updateInfo, updateStatus, updateError, checkForUpdates, restartToUpdate } = useApp();

  // Procurar agora: texto e botão conforme a etapa
  const etapa = updateStatus.stage;
  const pct = `${Math.round((updateStatus.progress || 0) * 100)}%`;
  const ocupado = etapa === 'checking' || etapa === 'downloading' || etapa === 'installing' || etapa === 'deps' || etapa === 'restarting';
  const hora = lastCheck ? new Date(lastCheck).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  let updateDetail = updateInfo ? `Você tem a versão mais recente (${updateInfo.current})${hora ? `. Última busca às ${hora}` : ''}` : `Você está na versão ${APP_VERSION}`;
  if (updateError) updateDetail = updateError;
  if (updateInfo?.available) {
    updateDetail = `Versão ${updateInfo.latest} disponível (você tem a ${updateInfo.current})`;
    if (updateInfo.devFolder && !updateInfo.simulated) updateDetail += ' · pasta de desenvolvimento: atualize com git pull';
  }
  if (etapa === 'checking') updateDetail = 'Procurando uma versão nova…';
  if (etapa === 'downloading') updateDetail = `Baixando a versão ${updateStatus.version || ''}… ${pct}`;
  if (etapa === 'installing') updateDetail = `Instalando a versão ${updateStatus.version || ''}… ${pct}`;
  if (etapa === 'deps') updateDetail = 'Instalando os componentes novos…';
  if (etapa === 'ready') updateDetail = `Versão ${updateStatus.version || ''} instalada: reinicie para usar`;
  if (etapa === 'restarting') updateDetail = 'Reiniciando…';
  if (etapa === 'error') updateDetail = `A atualização falhou: ${updateStatus.message || 'erro desconhecido'}`;
  const updateButton = etapa === 'ready'
    ? { label: 'Reiniciar', icon: <RotateCw size={13} />, onClick: restartToUpdate, tone: 'bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25' }
    : updateInfo?.available && (etapa === 'idle' || etapa === 'error')
      ? { label: 'Ver novidades', icon: <Sparkles size={13} />, onClick: () => navigateTo('updates'), tone: 'bg-winblue/15 text-winblue hover:bg-winblue/25' }
      : {
          label: ocupado ? (etapa === 'checking' ? 'Procurando' : etapa === 'restarting' ? 'Reiniciando' : pct) : 'Procurar',
          icon: ocupado ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />,
          onClick: () => { if (!ocupado) checkForUpdates(true); },
          tone: 'bg-card/75 text-[var(--text-main)] hover:bg-[var(--hover-fill)]',
        };

  return (
    <motion.div
      key="screen-settings-updates"
      variants={transicaoConteudo}
      initial="escondido"
      animate="visivel"
      exit="saindo"
      className="w-full flex flex-col"
    >
      <div className="mb-12 max-md:mb-6">
        <h1 className="text-4xl md:text-5xl font-semibold text-[var(--text-main)] tracking-tight">Atualizações</h1>
      </div>

      <div className="space-y-2.5">
        {/* Procurar ao abrir o app */}
        <div className="settings-list-row py-3 sm:py-3.5 px-4 sm:px-5 rounded-[32px] bg-card/60 backdrop-blur-xl transition-colors flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-winblue/10 text-winblue flex items-center justify-center shrink-0">
              <Power size={20} />
            </div>
            <div className="flex flex-col">
              <span className="font-semibold text-base text-[var(--text-main)]">Procurar ao abrir o app</span>
              <span className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">Procura uma versão nova no GitHub sempre que o app abre (e a cada 6 horas)</span>
            </div>
          </div>
          <SettingToggle
            checked={checkOnStart}
            onChange={(v) => { setCheckOnStart(v); showToast(v ? 'Busca ao abrir ligada' : 'Busca ao abrir desligada'); }}
            enabledLabel="Ligado"
            disabledLabel="Desligado"
          />
        </div>

        {/* Atualizar automaticamente */}
        <div className="settings-list-row py-3 sm:py-3.5 px-4 sm:px-5 rounded-[32px] bg-card/60 backdrop-blur-xl transition-colors flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-winblue/10 text-winblue flex items-center justify-center shrink-0">
              <Download size={20} />
            </div>
            <div className="flex flex-col">
              <span className="font-semibold text-base text-[var(--text-main)]">Atualizar automaticamente</span>
              <span className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">Baixa e instala as versões novas do GitHub sozinho; você só reinicia o app</span>
            </div>
          </div>
          <SettingToggle
            checked={autoUpdate}
            onChange={(v) => { setAutoUpdate(v); showToast(v ? 'Atualizações automáticas ligadas' : 'Atualizações automáticas desligadas'); }}
            enabledLabel="Ligado"
            disabledLabel="Desligado"
          />
        </div>

        {/* Procurar agora (com o resultado da última busca) */}
        <div className="settings-list-row py-3 sm:py-3.5 px-4 sm:px-5 rounded-[32px] bg-card/60 backdrop-blur-xl transition-colors">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-10 h-10 rounded-full bg-winblue/10 text-winblue flex items-center justify-center shrink-0">
                <RefreshCw size={20} />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-base text-[var(--text-main)]">Procurar atualizações</span>
                <span className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5 select-text">{updateDetail}</span>
              </div>
            </div>
            <motion.button
              type="button"
              onClick={updateButton.onClick}
              data-hover-grow className={`h-8 px-4 rounded-full backdrop-blur-3xl shadow-sm text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-[background-color,box-shadow] [&_svg]:text-inherit ${updateButton.tone}`}
            >
              {updateButton.icon}
              <span>{updateButton.label}</span>
            </motion.button>
          </div>
          {(etapa === 'downloading' || etapa === 'installing') && (
            <div className="mt-3 ml-14 h-1.5 rounded-full bg-[var(--text-main)]/10 overflow-hidden">
              <div className="h-full bg-winblue rounded-full transition-[width] duration-300" style={{ width: pct }} />
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}

export default SettingsUpdatesScreen;

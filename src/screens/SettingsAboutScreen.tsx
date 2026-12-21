// ===== Tela: settings-about =====
import { engine } from '../studio/vengine';
import { motion } from 'motion/react';
import { AppTitle } from '../components/AppGlyph';
import { useCallback, useEffect, useState } from 'react';
import { Info, Cpu, RefreshCw, Feather, ChevronRight } from 'lucide-react';
import { transicaoConteudo } from '../navigation/transitions';
import { APP_VERSION } from '../app/screens';
import { useApp } from '../app/AppContext';
import { SettingToggle } from '../components/cards/SettingToggle';
import { useSystemInfo } from '../lib/systemInfo';

export function SettingsAboutScreen() {
  const computador = useSystemInfo();
  const { navigateTo, liteMode, setLiteMode, updateInfo, updateStatus } = useApp();

  // Atualizações: versão nova encontrada (o selo na linha do submenu)
  const temVersaoNova = Boolean(updateInfo?.available) || ['downloading', 'installing', 'deps', 'ready'].includes(updateStatus.stage);

  // Estado do motor (videostudio): Python, yt-dlp e FFmpeg são essenciais; Whisper e Deno são opcionais
  type Comp = { installed?: boolean; version?: string };
  type Health = Record<string, Comp | boolean | undefined>;
  const [health, setHealth] = useState<Health | 'checking' | 'offline'>('checking');
  const checkEngine = useCallback(async () => {
    setHealth('checking');
    try {
      const r: any = await engine('componentes');
      setHealth(r && r.ok ? r : 'offline');
    } catch {
      setHealth('offline');
    }
  }, []);
  useEffect(() => { checkEngine(); }, [checkEngine]);

  const tem = (nome: string) => health !== 'checking' && health !== 'offline' && Boolean((health[nome] as Comp | undefined)?.installed);
  let engineLabel = 'Verificando…';
  let engineDetail = 'Python, yt-dlp e FFmpeg';
  let engineTone = 'bg-card/75 text-[var(--text-muted)] hover:bg-[var(--hover-fill)]';
  if (health === 'offline') {
    engineLabel = 'Sem resposta';
    engineDetail = 'O motor (Python) não respondeu. Feche e abra o app.';
    engineTone = 'bg-red-500/15 text-red-500 hover:bg-red-500/25';
  } else if (health !== 'checking') {
    const faltando = [!tem('ytdlp') && 'yt-dlp', !tem('ffmpeg') && 'FFmpeg'].filter(Boolean) as string[];
    const versao = (health.ytdlp as Comp | undefined)?.version;
    if (faltando.length === 0) {
      engineLabel = 'Pronto';
      engineDetail = ['Python', `yt-dlp${versao ? ' ' + versao : ''}`, 'FFmpeg', tem('transcricao') && 'legendas por IA'].filter(Boolean).join(' · ');
      engineTone = 'bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25';
    } else {
      engineLabel = 'Incompleto';
      engineDetail = `Falta: ${faltando.join(', ')}. Rode o instalador de novo para corrigir.`;
      engineTone = 'bg-amber-500/15 text-amber-500 hover:bg-amber-500/25';
    }
  }
  return (
    <motion.div
      key="screen-settings-about"
      variants={transicaoConteudo}
      initial="escondido"
      animate="visivel"
      exit="saindo"
      className="w-full flex flex-col"
    >
      <div className="mb-12 max-md:mb-6">
        <h1 className="text-4xl md:text-5xl font-semibold text-[var(--text-main)] tracking-tight">Sistema e sobre</h1>
      </div>

      <div className="space-y-2.5">
        {/* Versão */}
        <div className="settings-list-row py-3 sm:py-3.5 px-4 sm:px-5 rounded-[32px] bg-card/60 backdrop-blur-xl transition-colors flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-winblue/10 text-winblue flex items-center justify-center shrink-0">
              <Info size={20} />
            </div>
            <div className="flex flex-col">
              <AppTitle size={20} className="text-[var(--text-main)] py-0.5" />
              <span className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">Baixe, converta, corte, comprima e legende vídeos</span>
            </div>
          </div>
          <div className="h-8 px-4 rounded-full bg-winblue/15 text-winblue text-xs font-bold flex items-center justify-center">
            v{APP_VERSION}
          </div>
        </div>

        {/* Atualizações: abre o submenu (procurar ao abrir, atualizar automaticamente e procurar agora) */}
        <div
          onClick={() => navigateTo('settings-updates')}
          role="button"
          className="settings-list-row py-3 sm:py-3.5 px-4 sm:px-5 rounded-[32px] bg-card/60 backdrop-blur-xl transition-colors flex items-center justify-between gap-4 hover:bg-[var(--hover-fill)] cursor-pointer mobile-press"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 rounded-full bg-winblue/10 text-winblue flex items-center justify-center shrink-0">
              <RefreshCw size={20} />
            </div>
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-base text-[var(--text-main)]">Atualizações</span>
                {temVersaoNova && <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-winblue/15 text-winblue">Versão nova</span>}
              </div>
              <span className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">Procurar ao abrir, atualizar automaticamente e procurar agora</span>
            </div>
          </div>
          <ChevronRight size={16} className="text-[var(--text-muted)] shrink-0 rtl:rotate-180" />
        </div>

        {/* Modo leve */}
        <div className="settings-list-row py-3 sm:py-3.5 px-4 sm:px-5 rounded-[32px] bg-card/60 backdrop-blur-xl transition-colors flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-winblue/10 text-winblue flex items-center justify-center shrink-0">
              <Feather size={20} />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-base text-[var(--text-main)]">Modo leve</span>
                {computador?.weak && <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500">Recomendado para este computador</span>}
              </div>
              {computador && (
                <span className="text-xs sm:text-sm text-[var(--text-main)]/80 mt-0.5">
                  Este computador: {computador.summary}{computador.weak ? ` (${computador.reasons.join(', ')})` : ''}
                </span>
              )}
              <span className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">Para computadores mais fracos. Na interface: sem desfoque, fundos parados e pop-ups opacos. No Estúdio: um card por vez, com prioridade baixa (mais lento, mas o computador fica livre).</span>
            </div>
          </div>
          <SettingToggle checked={liteMode} onChange={setLiteMode} enabledLabel="Ligado" disabledLabel="Desligado" />
        </div>

        {/* Motor de conversão: verificado de verdade (Python, voz, FFmpeg e alinhamento) */}
        <div className="settings-list-row py-3 sm:py-3.5 px-4 sm:px-5 rounded-[32px] bg-card/60 backdrop-blur-xl transition-colors flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 rounded-full bg-winblue/10 text-winblue flex items-center justify-center shrink-0">
              <Cpu size={20} />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-semibold text-base text-[var(--text-main)]">Motor de conversão</span>
              <span className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">{engineDetail}</span>
            </div>
          </div>
          <motion.button
            type="button"
            onClick={checkEngine}
            title="Verificar de novo"
            data-hover-grow className={`h-8 px-4 rounded-full backdrop-blur-3xl shadow-sm text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-[background-color,box-shadow] [&_svg]:text-inherit ${engineTone}`}
          >
            <span>{engineLabel}</span>
            <RefreshCw size={13} className={`shrink-0 ${health === 'checking' ? 'animate-spin' : ''}`} />
          </motion.button>
        </div>

      </div>
    </motion.div>
  );
}

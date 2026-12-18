// ===== Tela: settings-conversion (VideoStudio: Downloads) =====
// Mesmas linhas e pop-ups dos Ajustes do BookStudio; as opções são as padrão das tags do Estúdio.
import React from 'react';
import { motion } from 'motion/react';
import { ChevronDown, Link2, Film, Music, Gauge, Captions, Layers, Cookie } from 'lucide-react';
import { transicaoConteudo } from '../navigation/transitions';
import { useApp } from '../app/AppContext';

type Opcao = { value: any; label: string; description?: string };

function SettingRow({ id, icon, title, subtitle, value, options, onSelect }: { id: string; icon: React.ReactNode; title: string; subtitle: string; value: any; options: Opcao[]; onSelect: (v: any) => void }) {
  const { activeSettingSelector, setActiveSettingSelector } = useApp();
  const atual = options.find(o => String(o.value) === String(value)) || options[0];
  return (
    <div className="settings-list-row py-3 sm:py-3.5 px-4 sm:px-5 rounded-[32px] bg-card/60 backdrop-blur-xl transition-colors flex items-center justify-between gap-4">
      <div className="flex items-center gap-4">
        <div className="w-10 h-10 rounded-full bg-winblue/10 text-winblue flex items-center justify-center shrink-0">{icon}</div>
        <div className="flex flex-col">
          <span className="font-semibold text-base text-[var(--text-main)]">{title}</span>
          <span className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">{subtitle}</span>
        </div>
      </div>
      <motion.button data-popup-trigger
        animate={activeSettingSelector?.id === id ? { scale: 1.22, opacity: 0, pointerEvents: 'none' } : { scale: 1, opacity: 1, pointerEvents: 'auto' }}
        transition={{ type: 'spring', stiffness: 500, damping: 30 }}
        onClick={(e) => {
          e.stopPropagation();
          setActiveSettingSelector({
            hideTitle: true, id, captions: options.some(o => o.description), triggerEl: e.currentTarget, title, subtitle,
            currentValue: String(value),
            options: options.map(o => ({ value: String(o.value), label: o.label, description: o.description })),
            onSelect: (val: string) => { const o = options.find(x => String(x.value) === val); onSelect(o ? o.value : val); },
          } as any);
        }}
        className="h-8 pl-3.5 pr-2.5 rounded-full bg-card/75 backdrop-blur-3xl shadow-sm text-[var(--text-main)] hover:bg-[var(--hover-fill)] flex items-center gap-1.5 text-xs font-semibold transition-all shrink-0 cursor-pointer"
      >
        <span>{atual?.label}</span>
        <ChevronDown size={14} className="-mr-0.5 text-[var(--text-muted)]" />
      </motion.button>
    </div>
  );
}

export function SettingsConversionScreen() {
  const { videoPrefs, setVideoPref } = useApp();
  return (
    <motion.div key="screen-settings-conversion" variants={transicaoConteudo} initial="escondido" animate="visivel" exit="saindo" className="w-full flex flex-col">
      <div className="mb-12 max-md:mb-6">
        <h1 className="text-4xl md:text-5xl font-semibold text-[var(--text-main)] tracking-tight">Downloads</h1>
      </div>
      <div className="space-y-2.5">
        <SettingRow id="acao-link" icon={<Link2 size={20} />} title="Ao colar um link" subtitle="A ação que o card começa escolhida" value={videoPrefs.acaoLink} onSelect={v => setVideoPref('acaoLink', v)}
          options={[{ value: 'baixar_video', label: 'Baixar vídeo' }, { value: 'baixar_audio', label: 'Baixar áudio' }]} />
        <SettingRow id="formato-video" icon={<Film size={20} />} title="Formato de vídeo" subtitle="MP4 abre em qualquer lugar; MKV não reconverte" value={videoPrefs.formatoVideo} onSelect={v => setVideoPref('formatoVideo', v)}
          options={['mp4', 'mkv', 'webm'].map(v => ({ value: v, label: v.toUpperCase() }))} />
        <SettingRow id="formato-audio" icon={<Music size={20} />} title="Formato de áudio" subtitle="Usado ao baixar ou extrair só o som" value={videoPrefs.formatoAudio} onSelect={v => setVideoPref('formatoAudio', v)}
          options={['mp3', 'm4a', 'opus', 'flac', 'wav'].map(v => ({ value: v, label: v.toUpperCase() }))} />
        <SettingRow id="qualidade-max" icon={<Gauge size={20} />} title="Qualidade máxima" subtitle="A qualidade que o card começa escolhida" value={videoPrefs.qualidadeMax} onSelect={v => setVideoPref('qualidadeMax', v)}
          options={[{ value: 0, label: 'A melhor disponível' }, ...[2160, 1440, 1080, 720, 480].map(a => ({ value: a, label: `${a}p` }))]} />
        <SettingRow id="modelo" icon={<Captions size={20} />} title="Precisão da transcrição" subtitle="Legendas e transcrições pela IA; mais precisa é mais lenta" value={videoPrefs.modelo} onSelect={v => setVideoPref('modelo', v)}
          options={[{ value: 'tiny', label: 'Rápida' }, { value: 'base', label: 'Boa' }, { value: 'small', label: 'Muito boa' }, { value: 'medium', label: 'Excelente (lenta)' }, { value: 'large-v3', label: 'Máxima (muito lenta)' }]} />
        <SettingRow id="simultaneos" icon={<Layers size={20} />} title="Ao mesmo tempo" subtitle="Quantos cards rodam juntos" value={videoPrefs.simultaneos} onSelect={v => setVideoPref('simultaneos', v)}
          options={[1, 2, 3, 4, 5].map(n => ({ value: n, label: String(n) }))} />
        <SettingRow id="cookies" icon={<Cookie size={20} />} title="Cookies do navegador" subtitle="Para vídeos que pedem login ou têm restrição de idade" value={videoPrefs.cookies || ''} onSelect={v => setVideoPref('cookies', v)}
          options={[{ value: '', label: 'Não usar' }, ...['chrome', 'edge', 'firefox', 'brave', 'opera', 'vivaldi'].map(b => ({ value: b, label: b[0].toUpperCase() + b.slice(1) }))]} />
      </div>
    </motion.div>
  );
}

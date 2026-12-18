// ===== Tela: settings-hub =====
import { motion } from 'motion/react';
import { FolderOpen, Info, Palette, Download as Mic } from 'lucide-react';
import { transicaoConteudo } from '../navigation/transitions';
import { ListGroup, ListRow } from '../components/Blocks';
import { APP_VERSION } from '../app/screens';
import { ScreenId } from '../app/types';
import { useApp } from '../app/AppContext';

export function SettingsScreen() {
  const { navigateTo, t } = useApp();
  return (
    <motion.div
      key="screen-settings-hub"
      variants={transicaoConteudo}
      initial="escondido"
      animate="visivel"
      exit="saindo"
      className="w-full flex flex-col"
    >
      <h1 className="text-4xl md:text-5xl font-semibold tracking-tight text-[var(--text-main)] mb-12 max-md:mb-6">
        {t.settings}
      </h1>

      <div className="max-md:mt-0">
        <ListGroup>
          {[
            { id: 'settings-interface', title: 'Interface', subtitle: 'Personalize a aparência do aplicativo', icon: <Palette size={18} />, gradient: 'from-violet-500 to-pink-600' },
            { id: 'settings-conversion', title: 'Downloads', subtitle: 'Formato, qualidade, transcrição e cookies', icon: <Mic size={18} />, gradient: 'from-red-500 to-orange-500' },
            { id: 'settings-storage', title: t.storageAndFolders, subtitle: 'Pasta onde ficam os vídeos e limpeza de cache', icon: <FolderOpen size={18} />, gradient: 'from-amber-500 to-rose-500' },
            { id: 'settings-about', title: 'Sistema e sobre', subtitle: `Versão v${APP_VERSION}, atualizações, modo leve e motor de conversão`, icon: <Info size={18} />, gradient: 'from-slate-500 to-slate-700' },
          ].map(row => (
            <ListRow
              key={row.id}
              icon={row.icon}
              iconGradient={row.gradient}
              title={row.title}
              subtitle={row.subtitle}
              onClick={() => navigateTo(row.id as ScreenId)}
            />
          ))}
        </ListGroup>
      </div>
    </motion.div>
  );
}

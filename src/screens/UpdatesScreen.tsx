// ===== Tela: updates (a versão nova do app) =====
// Abre pelo botão com brilho do cabeçalho (ou pelo pop-up dele): novidades da versão, avisos de segurança e
// direitos autorais. "Atualizar depois" e "Atualizar agora" ficam no cabeçalho (useAppState).
// Mesmo desenho de Ajustes › Sistema e sobre: título grande, linhas com ícone e seções como as do Explorar.
import React from 'react';
import { motion } from 'motion/react';
import { Download, RotateCw, ShieldCheck, FolderSync, TriangleAlert, Package, Copyright, Scale, Film, ExternalLink, Sparkles } from 'lucide-react';
import { transicaoConteudo } from '../navigation/transitions';
import { APP_VERSION } from '../app/screens';
import { useApp } from '../app/AppContext';
import { Section } from '../components/Blocks';
import { ReleaseNotes } from '../components/ReleaseNotes';

// Linha dos Ajustes (Sistema e sobre): ícone em círculo, título e texto
function InfoRow({ icon, title, text, onClick, trailing }: { icon: React.ReactNode; title: string; text: string; onClick?: () => void; trailing?: React.ReactNode }) {
  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      className={`settings-list-row py-3 sm:py-3.5 px-4 sm:px-5 rounded-[32px] bg-card/60 backdrop-blur-xl transition-colors flex items-center justify-between gap-4 ${onClick ? 'hover:bg-[var(--hover-fill)] cursor-pointer mobile-press' : ''}`}
    >
      <div className="flex items-center gap-4 min-w-0">
        <div className="w-10 h-10 rounded-full bg-winblue/10 text-winblue flex items-center justify-center shrink-0">
          {icon}
        </div>
        <div className="flex flex-col min-w-0">
          <span className="font-semibold text-base text-[var(--text-main)]">{title}</span>
          <span className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">{text}</span>
        </div>
      </div>
      {trailing}
    </div>
  );
}

export function UpdatesScreen() {
  const { updateInfo, updateStatus } = useApp();
  const etapa = updateStatus.stage;
  const pct = Math.round((updateStatus.progress || 0) * 100);
  const versao = updateInfo?.latest || updateStatus.version || '';
  const data = updateInfo?.publishedAt ? new Date(updateInfo.publishedAt) : null;
  const mb = updateInfo?.downloadSize ? Math.max(1, Math.round(updateInfo.downloadSize / (1024 * 1024))) : 0;
  const subtitulo = [
    `Você usa a versão ${updateInfo?.current || APP_VERSION}`,
    data && !isNaN(data.getTime()) ? `publicada em ${data.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}` : '',
    mb ? `${mb} MB para baixar` : '',
  ].filter(Boolean).join(' · ');

  let andamento: { title: string; text: string; icon: React.ReactNode } | null = null;
  if (etapa === 'downloading') andamento = { title: `Baixando a versão ${versao}`, text: `${pct}%. Você pode continuar usando o app.`, icon: <Download size={20} /> };
  if (etapa === 'installing') andamento = { title: `Instalando a versão ${versao}`, text: `${pct}%. Você pode continuar usando o app.`, icon: <Download size={20} /> };
  if (etapa === 'deps') andamento = { title: `Instalando a versão ${versao}`, text: 'Instalando os componentes novos. Pode levar alguns minutos.', icon: <Package size={20} /> };
  if (etapa === 'ready') andamento = { title: `Versão ${versao} pronta`, text: 'Reinicie o app para usar a versão nova.', icon: <RotateCw size={20} /> };
  if (etapa === 'error') andamento = { title: 'A atualização falhou', text: updateStatus.message || 'Erro desconhecido. Tente de novo.', icon: <TriangleAlert size={20} /> };

  return (
    <motion.div
      key="screen-updates"
      variants={transicaoConteudo}
      initial="escondido"
      animate="visivel"
      exit="saindo"
      className="w-full flex flex-col"
    >
      <div className="mb-12 max-md:mb-6">
        <h1 className="text-4xl md:text-5xl font-semibold text-[var(--text-main)] tracking-tight">{versao ? `Versão ${versao}` : 'Atualizações'}</h1>
        <p className="text-sm text-[var(--text-muted)] mt-2">{subtitulo}</p>
      </div>

      <div className="space-y-12">
        {andamento && (
          <div className="settings-list-row py-3 sm:py-3.5 px-4 sm:px-5 rounded-[32px] bg-card/60 backdrop-blur-xl transition-colors">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-10 h-10 rounded-full bg-winblue/10 text-winblue flex items-center justify-center shrink-0">{andamento.icon}</div>
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-base text-[var(--text-main)]">{andamento.title}</span>
                <span className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">{andamento.text}</span>
              </div>
            </div>
            {(etapa === 'downloading' || etapa === 'installing' || etapa === 'ready') && (
              <div className="mt-3 ml-14 h-1.5 rounded-full bg-[var(--text-main)]/10 overflow-hidden">
                <div className="h-full bg-winblue rounded-full transition-[width] duration-300" style={{ width: etapa === 'ready' ? '100%' : `${pct}%` }} />
              </div>
            )}
          </div>
        )}

        <Section title="Novidades">
          {updateInfo?.notes ? (
            <div className="p-4 sm:p-5 rounded-[32px] bg-card/60 backdrop-blur-xl select-text">
              <ReleaseNotes texto={updateInfo.notes} />
            </div>
          ) : (
            <InfoRow icon={<Sparkles size={20} />} title="Novidades na página da versão" text="Esta versão não trouxe a lista de novidades aqui. A página da versão no GitHub tem todos os detalhes." />
          )}
        </Section>

        <Section title="Segurança">
          <div className="space-y-2.5">
            <InfoRow icon={<ShieldCheck size={20} />} title="Download oficial" text="A versão nova vem direto do GitHub do app (thenauan/video-studio), o mesmo lugar dos instaladores." />
            <InfoRow icon={<FolderSync size={20} />} title="Seus dados não são tocados" text="A atualização substitui só os arquivos do app. Os vídeos, a Biblioteca e os ajustes ficam fora da pasta do app e continuam como estão. A busca só pergunta ao GitHub qual é a versão mais recente." />
            <InfoRow icon={<TriangleAlert size={20} />} title="Sem certificado de assinatura" text="O app não tem certificado da Microsoft nem da Apple. Ao instalar à mão, o sistema pode mostrar um aviso: no Windows, toque em “Mais informações” e em “Executar assim mesmo”." />
            <InfoRow icon={<RotateCw size={20} />} title="O app reinicia" text="A versão nova vale depois de reiniciar. Trabalhos em andamento precisam terminar antes." />
          </div>
        </Section>

        <Section title="Direitos autorais">
          <div className="space-y-2.5">
            <InfoRow icon={<Copyright size={20} />} title="© 2026 Nauan" text="VideoStudio é um projeto de código aberto de Nauan." />
            <InfoRow icon={<Scale size={20} />} title="Licença MIT" text="Você pode usar, copiar e modificar o app à vontade. Ele é fornecido como está, sem garantias de qualquer tipo." />
            <InfoRow icon={<Film size={20} />} title="Os vídeos são de quem os criou" text="Os vídeos, áudios e legendas que você baixa ou converte pertencem aos seus criadores. Baixe só o que você tem direito de usar; o app só faz o trabalho no seu computador." />
          </div>
        </Section>

        {updateInfo?.url && (
          <InfoRow
            icon={<ExternalLink size={20} />}
            title="Página da versão no GitHub"
            text="Todas as novidades e os arquivos desta versão"
            onClick={() => window.open(updateInfo.url, '_blank')}
            trailing={<ExternalLink size={16} className="text-[var(--text-muted)] shrink-0" />}
          />
        )}
      </div>
    </motion.div>
  );
}

export default UpdatesScreen;

// ===== Tela: metadados de um card do Estúdio (VideoStudio) =====
// Os campos mudam com a ação: vídeo (título, canal, data, descrição, capa 16:9) ou só o som (título, artista, álbum,
// faixa, gênero, ano e capa quadrada, como nos apps de música). Título, canal, gênero, ano, descrição e capa usam o
// mesmo estado da edição do BookStudio, então o "Salvar" do cabeçalho grava tudo; o resto vai direto para o card.
import React from 'react';
import { motion } from 'motion/react';
import { Upload, Trash2 } from 'lucide-react';
import { transicaoConteudo } from '../navigation/transitions';
import { useApp } from '../app/AppContext';
import { diskPathFor } from '../studio/studio';

const input = "w-full h-11 px-5 rounded-full bg-[var(--ios-fill)] text-[var(--text-main)] text-sm font-semibold shadow-sm backdrop-blur-3xl focus:outline-none focus:bg-winblue/15 transition-all";
const label = "text-xs font-semibold text-[var(--text-muted)] block mb-1.5 px-1";

export function MediaMetadataScreen() {
  const {
    files, editingFileId, updateFile, showToast,
    editBookTitle, setEditBookTitle, editBookAuthor, setEditBookAuthor, editBookCategory, setEditBookCategory,
    editBookYear, setEditBookYear, editBookDescription, setEditBookDescription, editBookCover, setEditBookCover, resolvedTheme,
  } = useApp();
  const file = files.find(f => f.id === editingFileId);
  const m = file?.media;
  if (!file || !m) return null;

  const acao = m.acao;
  // Só o som: campos de música e capa quadrada
  const audio = acao === 'baixar_audio' || acao === 'extrair_audio' || (m.tipo === 'audio' && acao !== 'audio_para_video');
  const meta = (m.opcoes?.metadados || {}) as Record<string, string>;
  const setMeta = (campo: string, v: string) => updateFile(file.id, { media: { ...m, opcoes: { ...m.opcoes, metadados: { ...meta, [campo]: v } } } });
  const capa = editBookCover || file.customCover || file.cover;

  const escolherCapa = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const img = e.target.files?.[0];
    e.target.value = '';
    if (!img) return;
    const reader = new FileReader();
    reader.onload = () => setEditBookCover(String(reader.result));
    reader.readAsDataURL(img);
    // O motor grava a capa a partir de um arquivo no disco
    try {
      const caminho = await diskPathFor(img);
      updateFile(file.id, { media: { ...m, opcoes: { ...m.opcoes, capa: caminho } } });
    } catch { showToast('Não foi possível usar essa imagem como capa.'); }
  };

  // Campo de texto com limite e contador (aparece ao digitar, como no BookStudio)
  const campo = (rotulo: string, valor: string, mudar: (v: string) => void, placeholder = '', max = 100, numerico = false) => (
    <div>
      <label className={label}>{rotulo}</label>
      <div className="relative group/campo">
        <input type="text" inputMode={numerico ? 'numeric' : undefined} value={valor} maxLength={max}
          onChange={(e) => mudar(numerico ? e.target.value.replace(/\D/g, '') : e.target.value)} placeholder={placeholder} className={`${input} pr-16`} />
        <span className="absolute right-5 top-1/2 -translate-y-1/2 text-[11px] font-semibold tabular-nums text-[var(--text-muted)] opacity-0 group-focus-within/campo:opacity-100 transition-opacity pointer-events-none">
          {valor.length}/{max}
        </span>
      </div>
    </div>
  );

  // Data: guardada como dd/mm/aaaa; o seletor nativo usa aaaa-mm-dd
  const paraIso = (v: string) => {
    const t = (v || '').trim();
    let r = t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); if (r) return `${r[3]}-${r[2]}-${r[1]}`;
    r = t.match(/^(\d{4})-?(\d{2})-?(\d{2})$/); if (r) return `${r[1]}-${r[2]}-${r[3]}`;
    r = t.match(/^(\d{4})$/); if (r) return `${r[1]}-01-01`;
    return '';
  };
  const deIso = (v: string) => { const r = v.match(/^(\d{4})-(\d{2})-(\d{2})$/); return r ? `${r[3]}/${r[2]}/${r[1]}` : ''; };
  const campoData = (rotulo: string) => (
    <div>
      <label className={label}>{rotulo}</label>
      <input type="date" value={paraIso(editBookYear)} max="9999-12-31"
        onChange={(e) => setEditBookYear(deIso(e.target.value))}
        onClick={(e) => { try { (e.currentTarget as any).showPicker?.(); } catch { /* sem seletor */ } }}
        style={{ colorScheme: resolvedTheme === 'dark' ? 'dark' : 'light' }}
        className={`${input} cursor-pointer`} />
    </div>
  );

  return (
    <motion.div key="screen-media-metadata" variants={transicaoConteudo} initial="escondido" animate="visivel" exit="saindo" className="w-full flex flex-col gap-10">
      <div className="flex flex-col lg:flex-row gap-8 items-start">
        {/* Capa: 16:9 no vídeo, quadrada no áudio (a forma que vai para o arquivo) */}
        <motion.div layout transition={{ type: 'spring', stiffness: 260, damping: 30 }}
          className={`relative ${audio ? 'w-60 aspect-square' : 'w-[26rem] max-w-full aspect-video'} rounded-2xl overflow-hidden shadow-2xl shrink-0 bg-black/20 group/capa`}>
          {capa && <img src={capa} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover scale-125 blur-2xl opacity-60" />}
          {capa && <img src={capa} alt={file.title} className="relative w-full h-full object-cover" />}
          <div className="absolute inset-x-0 bottom-0 p-3 flex items-center justify-center gap-2 opacity-0 group-hover/capa:opacity-100 transition-opacity">
            {editBookCover && (
              <motion.button type="button" onClick={() => { setEditBookCover(undefined); updateFile(file.id, { media: { ...m, opcoes: { ...m.opcoes, capa: 'site' } } }); }}
                className="px-4 py-2 rounded-full bg-card/85 backdrop-blur-3xl text-red-400 shadow-xl flex items-center gap-2 text-xs font-semibold hover:bg-red-500/20 transition-all cursor-pointer">
                <Trash2 size={14} /><span>Usar a original</span>
              </motion.button>
            )}
            <label className="px-4 py-2 rounded-full bg-card/85 backdrop-blur-3xl shadow-xl flex items-center gap-2 text-xs font-semibold text-white hover:bg-[var(--hover-fill)] transition-all cursor-pointer">
              <Upload size={14} /><span>Trocar capa</span>
              <input type="file" accept="image/*" className="hidden" onChange={escolherCapa} />
            </label>
          </div>
        </motion.div>

        <div className="flex-1 min-w-0 w-full grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">{campo('Título', editBookTitle, setEditBookTitle, audio ? 'Nome da música ou do episódio' : 'Título do vídeo', 200)}</div>
          {campo(audio ? 'Artista' : 'Canal', editBookAuthor, setEditBookAuthor, audio ? 'Quem canta ou apresenta' : 'Nome do canal', 100)}
          {audio
            ? campo('Álbum', meta.album || '', v => setMeta('album', v), 'Nome do álbum', 100)
            : campoData('Data')}
          {audio && campo('Faixa', meta.faixa || '', v => setMeta('faixa', v), 'Ex.: 3', 3, true)}
          {audio && campo('Ano', editBookYear, setEditBookYear, 'Ex.: 2024', 4, true)}
          {campo('Gênero', editBookCategory, setEditBookCategory, audio ? 'Ex.: Pop, Podcast' : 'Ex.: Tutorial, Música', 50)}
          {campo('Idioma', meta.idioma || '', v => setMeta('idioma', v), 'Ex.: pt', 10)}
          <div className="md:col-span-2">{campo('Nome do arquivo', m.nome || '', v => updateFile(file.id, { media: { ...m, nome: v } }), 'Igual ao título', 150)}</div>
        </div>
      </div>

      {!audio && (
        <div className="relative group/campo">
          <label className={label}>Descrição</label>
          <textarea value={editBookDescription} onChange={(e) => setEditBookDescription(e.target.value)} placeholder="Descrição do vídeo" maxLength={5000}
            className="w-full h-[200px] p-5 pb-7 rounded-3xl bg-[var(--ios-fill)] text-[var(--text-main)] text-sm leading-relaxed shadow-sm backdrop-blur-3xl focus:outline-none focus:bg-winblue/15 transition-all resize-none custom-scrollbar" />
          <span className="absolute right-5 bottom-3 text-[11px] font-semibold tabular-nums text-[var(--text-muted)] opacity-0 group-focus-within/campo:opacity-100 transition-opacity pointer-events-none">
            {editBookDescription.length}/5000
          </span>
        </div>
      )}
    </motion.div>
  );
}

// Progresso único de um trabalho com várias etapas. O motor manda 0–100% de cada etapa (baixar, transcrever,
// traduzir, converter...), e mostrado cru isso chegava a 99% no download e voltava a 0% na transcrição.
// Aqui cada etapa tem um peso (quanto do tempo total ela costuma levar) e o card recebe a soma ponderada,
// que nunca anda para trás.
import type { MediaItem } from '../app/types';

type Fase = 'baixar' | 'transcrever' | 'traduzir' | 'processar';

// Pesos em segundos estimados, proporcionais à duração da mídia. Transcrição pelo Whisper: segundos de
// trabalho por segundo de áudio, conforme a precisão (modelos maiores são bem mais lentos)
const FATOR_TRANSCRICAO: Record<string, number> = { tiny: 0.12, base: 0.18, small: 0.4, medium: 0.9, 'large-v3': 1.6, large: 1.6, turbo: 0.45 };

function faseDoCodigo(code?: string): Fase | null {
  if (!code) return null;
  if (code.startsWith('tr_')) return code === 'tr_site_subtitles' ? 'baixar' : 'transcrever';
  if (code.startsWith('tl_')) return 'traduzir';
  if (['dl_converting', 'dl_embedding', 'dl_merging', 'dl_fixing', 'dl_metadata', 'dl_extracting_audio', 'dl_splitting', 'dl_sponsors'].includes(code)) return 'processar';
  if (code.startsWith('dl_')) return 'baixar';
  return 'processar'; // md_, sb_, cover_ e conversões locais
}

function planoDe(m: MediaItem): { fase: Fase; peso: number }[] {
  const op: any = m.opcoes || {};
  const acao = m.acao as string;
  const dur = Math.max(30, Number(m.duracao) || 300); // sem duração conhecida: supõe 5 minutos
  const plano: { fase: Fase; peso: number }[] = [];
  if (m.url) plano.push({ fase: 'baixar', peso: 15 + dur * 0.06 });
  const transcreve = acao === 'transcrever' || acao === 'gerar_legendas' || op.transcrever === true
    || op.idioma_legenda === '__ia__' || op.gerar_ia === true;
  if (transcreve) plano.push({ fase: 'transcrever', peso: 10 + dur * (FATOR_TRANSCRICAO[op.modelo] ?? 0.4) });
  const traduz = acao === 'traduzir_legendas' || Boolean(op.traduzir_para)
    || Boolean(op.idioma_legenda_destino && op.idioma_legenda_destino !== 'original');
  if (traduz) plano.push({ fase: 'traduzir', peso: op.motor_traducao === 'ia' ? 20 + dur * 0.08 : 8 + dur * 0.02 });
  // Converter/embutir: reencodar é caro; nos downloads simples é só juntar e gravar metadados
  const reencoda = !m.url || acao === 'gerar_legendas' || acao === 'gif' || acao === 'audio_para_video';
  plano.push({ fase: 'processar', peso: reencoda ? 5 + dur * 0.15 : 3 + dur * 0.01 });
  return plano;
}

export function criarProgresso(m: MediaItem) {
  const plano = planoDe(m);
  let indice = 0;      // etapa atual no plano
  let maximo = 0;      // o progresso mostrado nunca volta
  const total = () => plano.reduce((s, p) => s + p.peso, 0);

  const entrar = (fase: Fase) => {
    let i = plano.findIndex((p, k) => k >= indice && p.fase === fase);
    if (i < 0) {
      // Etapa fora do plano (ex.: o motor decidiu converter): entra logo depois da atual, com peso pequeno
      if (plano[indice]?.fase === fase) return;
      plano.splice(indice + 1, 0, { fase, peso: total() * 0.05 });
      i = indice + 1;
    }
    indice = i;
  };

  return {
    /** Recebe um evento do motor; devolve o progresso geral (0–99) ou null se não mudou */
    evento(ev: { type: string; code?: string; pct?: number | null }): number | null {
      const fase = faseDoCodigo(ev.code);
      if (fase && plano[indice]?.fase !== fase) entrar(fase);
      const antes = plano.slice(0, indice).reduce((s, p) => s + p.peso, 0);
      const pct = ev.type === 'progress' && typeof ev.pct === 'number' ? Math.max(0, Math.min(100, ev.pct)) : 0;
      const geral = ((antes + (plano[indice]?.peso || 0) * pct / 100) / total()) * 100;
      if (geral <= maximo) return ev.type === 'progress' ? maximo : null;
      maximo = Math.min(99, geral);
      return maximo;
    },
  };
}

// ===== Escolher um trecho (início e fim) =====
// Como o relógio do despertador: cada parte (horas, minutos, segundos) é uma caixinha que só aceita números, com setas
// para cima e para baixo, as setas do teclado e a rodinha do mouse. Nada de texto livre: não há como digitar "1:2a".
// O fim nunca passa da duração do vídeo nem fica antes do início.
import React, { useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Check, ChevronDown, ChevronUp, X } from 'lucide-react';

const partes = (t: number) => ({ h: Math.floor(t / 3600), m: Math.floor((t % 3600) / 60), s: Math.floor(t % 60) });

function Digitos({ valor, max, rotulo, onChange }: { valor: number; max: number; rotulo: string; onChange: (v: number) => void }) {
  const [texto, setTexto] = useState<string | null>(null); // enquanto digita
  const ref = useRef<HTMLInputElement>(null);
  const passo = (d: number) => onChange(Math.min(max, Math.max(0, valor + d)));
  return (
    <div className="flex flex-col items-center gap-0.5">
      <button type="button" tabIndex={-1} onClick={() => passo(1)} aria-label={`Aumentar ${rotulo}`}
        className="w-9 h-5 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--hover-fill)] cursor-pointer">
        <ChevronUp size={13} />
      </button>
      <input
        ref={ref}
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={2}
        aria-label={rotulo}
        value={texto ?? String(valor).padStart(2, '0')}
        onFocus={e => { setTexto(String(valor).padStart(2, '0')); requestAnimationFrame(() => e.target.select()); }}
        onBlur={() => setTexto(null)}
        onChange={e => {
          const so = e.target.value.replace(/\D/g, '').slice(0, 2);
          setTexto(so);
          if (so) onChange(Math.min(max, Number(so)));
        }}
        onKeyDown={e => {
          if (e.key === 'ArrowUp') { e.preventDefault(); passo(1); setTexto(null); }
          else if (e.key === 'ArrowDown') { e.preventDefault(); passo(-1); setTexto(null); }
          else if (e.key.length === 1 && !/\d/.test(e.key) && !e.ctrlKey && !e.metaKey) e.preventDefault();
        }}
        onWheel={e => passo(e.deltaY < 0 ? 1 : -1)}
        className="w-11 h-10 rounded-xl bg-black/5 dark:bg-white/10 focus:bg-winblue/15 focus:text-winblue outline-none text-center text-lg font-semibold tabular-nums text-[var(--text-main)] transition-colors"
      />
      <button type="button" tabIndex={-1} onClick={() => passo(-1)} aria-label={`Diminuir ${rotulo}`}
        className="w-9 h-5 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--hover-fill)] cursor-pointer">
        <ChevronDown size={13} />
      </button>
    </div>
  );
}

function Tempo({ rotulo, valor, max, comHoras, onChange }: { rotulo: string; valor: number; max: number; comHoras: boolean; onChange: (t: number) => void }) {
  const p = partes(valor);
  const montar = (h: number, m: number, s: number) => onChange(Math.min(max, h * 3600 + m * 60 + s));
  const dois = <span className="text-lg font-semibold text-[var(--text-muted)] pb-0.5">:</span>;
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs font-semibold text-[var(--text-muted)] w-12 shrink-0">{rotulo}</span>
      <div className="flex items-center gap-1">
        {comHoras && <><Digitos rotulo={`horas do ${rotulo.toLowerCase()}`} valor={p.h} max={Math.floor(max / 3600)} onChange={h => montar(h, p.m, p.s)} />{dois}</>}
        <Digitos rotulo={`minutos do ${rotulo.toLowerCase()}`} valor={p.m} max={comHoras ? 59 : Math.min(59, Math.floor(max / 60))} onChange={m => montar(p.h, m, p.s)} />
        {dois}
        <Digitos rotulo={`segundos do ${rotulo.toLowerCase()}`} valor={p.s} max={59} onChange={s => montar(p.h, p.m, s)} />
      </div>
    </div>
  );
}

/** `duracao` em segundos (0 ou ausente: sem limite conhecido). Devolve início e fim em segundos; fim null = até o final */
export function TimeRangePicker({ inicio, fim, duracao, onCancel, onSave }: {
  inicio: number; fim: number | null; duracao?: number | null;
  onCancel: () => void; onSave: (inicio: number, fim: number | null) => void;
}) {
  const max = duracao && duracao > 0 ? Math.floor(duracao) : 99 * 3600 + 59 * 60 + 59;
  const [a, setA] = useState(Math.min(max, Math.floor(inicio || 0)));
  const [b, setB] = useState(Math.min(max, Math.floor(fim ?? (duracao || 0)) || max));
  const comHoras = max >= 3600;
  const valido = b > a;
  return (
    <form
      className="space-y-3"
      onSubmit={e => { e.preventDefault(); if (valido) onSave(a, duracao && b >= Math.floor(duracao) ? null : b); }}
    >
      <div className="space-y-2 px-1">
        <Tempo rotulo="Início" valor={a} max={max} comHoras={comHoras} onChange={setA} />
        <Tempo rotulo="Fim" valor={b} max={max} comHoras={comHoras} onChange={setB} />
      </div>
      <p className={`px-1 text-[11px] leading-snug ${valido ? 'text-[var(--text-muted)]' : 'text-red-500'}`}>
        {valido ? `Trecho de ${fmt(b - a)}${duracao ? ` (o vídeo tem ${fmt(Math.floor(duracao))})` : ''}` : 'O fim precisa vir depois do início'}
      </p>
      <div className="flex items-center justify-end gap-2">
        <motion.button data-hover-grow type="button" onClick={onCancel}
          className="h-7 px-3 rounded-full bg-card/75 text-xs font-semibold text-[var(--text-main)] hover:bg-[var(--hover-fill)] transition-all cursor-pointer flex items-center gap-1.5">
          <X size={13} className="shrink-0" /><span>Cancelar</span>
        </motion.button>
        <motion.button data-hover-grow type="submit" disabled={!valido}
          className="h-7 px-3.5 rounded-full bg-winblue/20 hover:bg-winblue/30 text-winblue disabled:opacity-40 disabled:pointer-events-none text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5">
          <Check size={13} className="shrink-0" /><span>Salvar</span>
        </motion.button>
      </div>
    </form>
  );
}

function fmt(t: number) {
  const { h, m, s } = partes(t);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

export default TimeRangePicker;

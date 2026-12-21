// ===== Luz do Estúdio =====
// As cores do app em movimento, com a borda sumindo no fundo num contorno que muda de forma o tempo todo, como um gás
// preso. Sem itens ocupa a tela; com itens sobe e vira uma faixa no topo. Tudo é desenhado numa tela pequena: a subida
// não mexe no layout nem redesenha desfoques grandes, então não trava.
import type React from 'react';
import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { useMotionPrefs } from '../lib/motionPrefs';
import { corDoTema, desenharOrbs, lacoDeDesenho, type Orb } from '../lib/orbCanvas';

const S = 1 / 5;        // resolução da tela em relação à área
const INSET = 88;       // recuo médio do contorno (para chegar a zero na borda)
const SWING = 40;       // quanto cada ponto do contorno entra ou sai
const BLUR = 22;        // largura da transição da borda
const FRAMES = 6;       // formas que o contorno percorre, em loop
const DUR = 22;         // segundos para dar a volta
const MOLA = { k: 320, c: 34 }; // subida e descida da luz (~0,35 s, fluida e sem passar do ponto)

const ORBS: Orb[] = [
  { colors: ['var(--orb-blue)'], top: -0.3, left: -0.15, w: 0.7, x: [-0.06, 0.22, -0.1, -0.06], y: [-0.08, 0.18, -0.12, -0.08], scale: [1, 1.25, 0.95, 1], dur: 18, alpha: 0.38, blur: 90 },
  { colors: ['var(--orb-red)'], top: -0.2, right: -0.18, w: 0.62, x: [0.1, -0.2, 0.12, 0.1], y: [0.06, -0.14, 0.14, 0.06], scale: [1.1, 0.9, 1.2, 1.1], dur: 22, alpha: 0.38, blur: 90 },
  { colors: ['var(--orb-green)'], bottom: -0.35, left: 0.18, w: 0.66, x: [-0.08, 0.18, -0.16, -0.08], y: [0.1, -0.12, 0.06, 0.1], scale: [1, 1.18, 0.92, 1], dur: 26, alpha: 0.38, blur: 90 },
  { colors: ['var(--orb-yellow)'], top: 0.1, left: 0.38, w: 0.48, x: [0, -0.18, 0.14, 0], y: [-0.06, 0.12, -0.1, -0.06], scale: [1, 0.9, 1.15, 1], dur: 24, alpha: 0.38, blur: 90 },
  // A mancha neutra (preta no escuro, branca no claro) fica no meio das cores
  { colors: ['var(--orb-mono)'], top: 0.27, left: 0.27, w: 0.46, x: [0.06, -0.12, 0.1, 0.06], y: [0.08, -0.1, 0.04, 0.08], scale: [1, 1.12, 0.94, 1], dur: 30, alpha: 0.38, blur: 90 },
];

// Aleatório com semente: o contorno faz sempre o mesmo movimento, em qualquer tamanho
const PONTOS = 16; // 5 em cima, 3 à direita, 5 embaixo, 3 à esquerda
const FORMAS = (() => {
  let seed = 20251214;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  return Array.from({ length: FRAMES }, () => ({ d: Array.from({ length: PONTOS }, () => rnd() * 2 - 1), k: Array.from({ length: PONTOS }, () => 0.2 + rnd() * 0.08) })); // curvas mais cheias: sem bicos
})();

function contorno(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const p = ((t / DUR) % 1) * FRAMES, i = Math.floor(p) % FRAMES, u = p - Math.floor(p), f = u * u * (3 - 2 * u);
  const A = FORMAS[i], B = FORMAS[(i + 1) % FRAMES];
  // O recuo e o balanço acompanham o tamanho do bloco: as bordas e os cantos se deformam bem (forma viva)
  const ladoMin = Math.min(w, h), IN = Math.min(INSET, ladoMin * 0.17), SW = Math.min(SWING * 1.2, ladoMin * 0.1);
  const L = IN, R = w - IN, T = IN, G = h - IN, pts: [number, number][] = [];
  const lado = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number, n: number) => {
    for (let j = 0; j < n; j++) {
      const x = x0 + ((x1 - x0) * j) / n, y = y0 + ((y1 - y0) * j) / n, canto = j === 0, q = pts.length;
      // Os cantos sempre se recolhem (nunca saem como uma ponta): as quinas ficam arredondadas e fluidas
      const desloca = (v: number) => (canto ? -(Math.abs(v) * 0.6 + 1.1) * SW : v * SW);
      const d = desloca(A.d[q]) * (1 - f) + desloca(B.d[q]) * f;
      pts.push([x + d * (canto ? (x < w / 2 ? -0.7071 : 0.7071) : nx), y + d * (canto ? (y < h / 2 ? -0.7071 : 0.7071) : ny)]);
    }
  };
  lado(L, T, R, T, 0, -1, 5); lado(R, T, R, G, 1, 0, 3); lado(R, G, L, G, 0, 1, 5); lado(L, G, L, T, -1, 0, 3);
  const n = pts.length, em = (j: number) => pts[(j + n) % n];
  ctx.beginPath(); ctx.moveTo(pts[0][0] * S, pts[0][1] * S);
  for (let j = 0; j < n; j++) {
    const a = em(j - 1), b = em(j), c = em(j + 1), e = em(j + 2), k = A.k[j] * (1 - f) + B.k[j] * f;
    ctx.bezierCurveTo((b[0] + (c[0] - a[0]) * k) * S, (b[1] + (c[1] - a[1]) * k) * S, (c[0] - (e[0] - b[0]) * k) * S, (c[1] - (e[1] - b[1]) * k) * S, c[0] * S, c[1] * S);
  }
  ctx.closePath();
}

/** `alturaCheia`: a altura da tela da luz; `altura`: até onde a luz vai agora */
export function StudioGlow({ altura, alturaCheia, tema, className = '', style }: { altura: number; alturaCheia: number; tema: string; className?: string; style?: React.CSSProperties }) {
  const tela = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();
  const { lite, paused } = useMotionPrefs();
  const alvo = useRef(altura); alvo.current = altura;
  const parado = useRef(false); parado.current = Boolean(reduce || paused || lite);
  const direto = useRef(false); direto.current = Boolean(reduce || lite); // sem transição: vai direto para o tamanho
  const laco = useRef<ReturnType<typeof lacoDeDesenho> | null>(null);

  useEffect(() => {
    const el = tela.current, ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    let h = alvo.current, v = 0, antes = performance.now();
    const base = ORBS.map(o => ({ ...o, colors: o.colors.map(c => corDoTema(el, c)) }));
    let orbs = base;
    // Tinta: enquanto um card entra, a luz toma a cor da capa dele (a mancha neutra continua neutra) e depois volta.
    // A mistura anda em degraus de 1/20 (poucas cores diferentes para o leitor de cores guardar)
    let tinta: [number, number, number] | null = null, mistura = 0, misturaAlvo = 0, ultimaMistura = 0;
    const paraRgb = (cor: string): [number, number, number] => {
      const c = document.createElement('canvas').getContext('2d');
      if (!c) return [0, 102, 204];
      c.fillStyle = cor; c.fillRect(0, 0, 1, 1);
      const d = c.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2]];
    };
    const FATOR = [1.15, 0.7, 1, 0.85];
    const baseRgb = base.map(o => o.colors.map(paraRgb));
    const misturar = () => {
      const m = Math.round(mistura * 20) / 20;
      if (!tinta || m <= 0) { orbs = base; return; }
      orbs = base.map((o, i) => i >= FATOR.length ? o : {
        ...o,
        colors: o.colors.map((_c, k) => {
          const [r, g, b] = baseRgb[i][k], alvoC = tinta!.map(x => Math.min(255, x * FATOR[i]));
          const mix = (a: number, z: number) => Math.round(a + (z - a) * m);
          return `rgb(${mix(r, alvoC[0])},${mix(g, alvoC[1])},${mix(b, alvoC[2])})`;
        }),
      });
    };
    const aoTingir = (e: Event) => {
      const cor = (e as CustomEvent<string | null>).detail;
      if (cor) { tinta = paraRgb(cor); misturaAlvo = 1; } else misturaAlvo = 0;
      ultimaMistura = performance.now();
      laco.current?.acordar();
    };
    window.addEventListener('luz-tinta', aoTingir);
    const l = lacoDeDesenho(t => {
      const w = el.offsetWidth, H = el.offsetHeight;
      const cw = Math.max(1, Math.round(w * S)), ch = Math.max(1, Math.round(H * S));
      if (el.width !== cw) el.width = cw;
      if (el.height !== ch) el.height = ch;
      const agora = performance.now();
      let dt = Math.min(0.064, (agora - antes) / 1000); antes = agora;
      if (direto.current) { h = alvo.current; v = 0; }
      for (; dt > 0; dt -= 0.004) { const p = Math.min(dt, 0.004); v += (-MOLA.k * (h - alvo.current) - MOLA.c * v) * p; h += v * p; }
      if (mistura !== misturaAlvo) {
        const passo = (agora - ultimaMistura) / 200;
        mistura = misturaAlvo > mistura ? Math.min(misturaAlvo, mistura + passo) : Math.max(misturaAlvo, mistura - passo);
        misturar();
      }
      ultimaMistura = agora;
      const mexendo = Math.abs(h - alvo.current) > 0.4 || Math.abs(v) > 4 || mistura !== misturaAlvo;
      if (!mexendo) { h = alvo.current; v = 0; }
      ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
      ctx.clearRect(0, 0, cw, ch);
      desenharOrbs(ctx, orbs, w, h, S, t);
      ctx.globalCompositeOperation = 'destination-in'; ctx.filter = `blur(${BLUR * S}px)`; ctx.fillStyle = '#fff';
      contorno(ctx, w, h, t); ctx.fill();
      return mexendo;
    }, () => !parado.current);
    laco.current = l;
    const ro = new ResizeObserver(l.acordar); ro.observe(el);
    return () => { ro.disconnect(); l.parar(); laco.current = null; window.removeEventListener('luz-tinta', aoTingir); };
  }, [tema]);
  useEffect(() => { laco.current?.acordar(); }, [altura, alturaCheia, paused, lite]);

  return <canvas ref={tela} aria-hidden="true" className={`pointer-events-none ${className}`} style={{ ...style, height: alturaCheia }} />;
}

export default StudioGlow;

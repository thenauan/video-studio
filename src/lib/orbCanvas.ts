// ===== Manchas de cor desfocadas, desenhadas numa tela pequena =====
// O mesmo visual dos orbes com blur() do CSS, por uma fração do custo: cada mancha é um degradê radial com a queda de
// um desfoque gaussiano, numa tela em baixa resolução que o navegador amplia (como tudo é desfocado, não se nota).
export interface Orb {
  /** Posição e largura em fração da área (como top/left/right/bottom e width em %) */
  left?: number; right?: number; top?: number; bottom?: number; w: number;
  /** Deslocamento em fração do próprio tamanho, e escala, ao longo de `dur` segundos */
  x: number[]; y: number[]; scale: number[]; dur: number;
  colors: string[]; alpha: number; blur: number;
}
type RGBA = [number, number, number, number];
const PARADAS = [-2.4, -1.6, -1.1, -0.7, -0.35, 0, 0.35, 0.7, 1.1, 1.6, 2.4];
const QUEDA = [0.992, 0.945, 0.864, 0.758, 0.637, 0.5, 0.363, 0.242, 0.136, 0.055, 0]; // gaussiana acumulada
const suave = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

let leitor: CanvasRenderingContext2D | null = null;
const cores = new Map<string, RGBA>();
function rgba(cor: string): RGBA {
  let c = cores.get(cor);
  if (c) return c;
  leitor ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  if (!leitor) return [0, 0, 0, 1];
  leitor.clearRect(0, 0, 1, 1); leitor.fillStyle = cor; leitor.fillRect(0, 0, 1, 1);
  const d = leitor.getImageData(0, 0, 1, 1).data;
  c = [d[0], d[1], d[2], d[3] / 255];
  cores.set(cor, c);
  return c;
}
/** Valor de uma variável de cor do tema (ex.: "var(--orb-red)") no elemento */
export function corDoTema(el: Element, cor: string): string {
  const m = /^var\((--[\w-]+)\)$/.exec(cor);
  return m ? getComputedStyle(el).getPropertyValue(m[1]).trim() || '#000' : cor;
}

/** Desenha as manchas numa área de w × h px; a tela tem `s` px por px da área */
export function desenharOrbs(ctx: CanvasRenderingContext2D, orbs: Orb[], w: number, h: number, s: number, t: number) {
  for (const o of orbs) {
    const n = o.x.length - 1, p = ((t / o.dur) % 1) * n, i = Math.min(n - 1, Math.floor(p)), f = suave(p - i);
    const em = (v: number[]) => v[i] + (v[i + 1] - v[i]) * f;
    const lado = o.w * w, esc = em(o.scale);
    const x = (o.left !== undefined ? o.left * w : w - (o.right || 0) * w - lado) + lado / 2 + em(o.x) * lado;
    const y = (o.top !== undefined ? o.top * h : h - (o.bottom || 0) * h - lado) + lado / 2 + em(o.y) * lado;
    const raio = (lado / 2) * esc, sigma = o.blur * esc, fora = raio + sigma * 2.4;
    const a = rgba(o.colors[i % o.colors.length]), b = rgba(o.colors[(i + 1) % o.colors.length]);
    const c = a.map((v, k) => v + (b[k] - v) * f);
    const g = ctx.createRadialGradient(x * s, y * s, 0, x * s, y * s, fora * s);
    PARADAS.forEach((z, k) => {
      const pos = (raio + z * sigma) / fora;
      if (pos >= 0) g.addColorStop(Math.min(1, pos), `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${(c[3] * o.alpha * QUEDA[k]).toFixed(4)})`);
    });
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w * s, h * s);
  }
}

/** Laço de desenho: `quadro(t)` devolve true enquanto há uma transição (aí roda a 60 fps; parado no lugar, a 30).
 *  `vivo()` falso (janela fora de foco, modo leve, fora da tela) para o laço quando não há transição. */
export function lacoDeDesenho(quadro: (t: number) => boolean, vivo: () => boolean) {
  let id = 0, ultimo = 0;
  const passo = (agora: number) => {
    id = 0;
    let emTransicao = true;
    if (agora - ultimo >= 30 || transicao) { ultimo = agora; emTransicao = quadro(Date.now() / 1000); transicao = emTransicao; }
    if (emTransicao || vivo()) id = requestAnimationFrame(passo);
  };
  let transicao = true;
  const acordar = () => { transicao = true; if (!id) id = requestAnimationFrame(passo); };
  acordar();
  return { acordar, parar: () => { cancelAnimationFrame(id); id = 0; } };
}

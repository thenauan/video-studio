// Fundo animado dos cards do Estúdio e da conversão: o mesmo efeito do player em tela cheia do Audiobook Player. Cinco
// manchas desfocadas com tons da capa se movem e trocam de cor; por cima, a capa desfocada e uma camada de vidro
// (branca no tema claro, escura no escuro) para manter o texto legível. Tudo numa tela pequena só, ampliada: com
// desfoques do CSS, cada card custava cinco camadas grandes por quadro e as animações da lista travavam.
// O card pai precisa ser `relative isolate overflow-hidden`.
import { useEffect, useMemo, useRef } from 'react';
import { useInView, useReducedMotion } from 'motion/react';
import { useMotionPrefs } from '../../lib/motionPrefs';
import { getCoverAmbientTones } from '../../lib/covers';
import { desenharOrbs, lacoDeDesenho, type Orb } from '../../lib/orbCanvas';

const S = 1 / 8;

export function CoverAmbientBackground({ color, cover, isDark }: { color: string; cover?: string; isDark: boolean }) {
  const reduce = useReducedMotion();
  const { lite, paused } = useMotionPrefs();
  const caixa = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  const visivel = useInView(caixa, { margin: '120px' });
  const parado = useRef(false); parado.current = Boolean(reduce || paused || !visivel); // anima só o que está na tela, com a janela em foco
  const laco = useRef<ReturnType<typeof lacoDeDesenho> | null>(null);
  const t = useMemo(() => getCoverAmbientTones(color), [color]);

  useEffect(() => {
    const el = tela.current, ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const orbs: Orb[] = [
      // 1: tom principal e variações da capa
      { top: -0.6, left: -0.1, w: 0.55, alpha: 0.75, blur: 70, x: [-0.14, 0.24, -0.1, -0.14], y: [-0.12, 0.2, -0.16, -0.12], scale: [1, 1.3, 0.94, 1], dur: 20,
        colors: isDark ? [t.tonePrimary, t.toneLight, t.toneDeep, t.tonePrimary] : [t.tonePrimary, t.toneMedium, t.toneLight, t.tonePrimary] },
      // 2: luz e tons suaves
      { top: -0.4, right: -0.08, w: 0.48, alpha: isDark ? 0.25 : 0.75, blur: 80, x: [0.18, -0.22, 0.14, 0.18], y: [0.12, -0.18, 0.16, 0.12], scale: [1.12, 0.88, 1.24, 1.12], dur: 25,
        colors: isDark ? [t.toneVeryLight, '#ffffff', t.toneLight, t.toneVeryLight] : [t.toneLight, t.tonePastel, t.tonePrimary, t.toneLight] },
      // 3: no escuro, escuridão; no claro, tons médios
      { bottom: -0.7, left: 0.12, w: 0.52, alpha: isDark ? 0.85 : 0.8, blur: 70, x: [-0.1, 0.2, -0.18, -0.1], y: [0.18, -0.14, 0.12, 0.18], scale: [0.95, 1.25, 1.05, 0.95], dur: 22,
        colors: isDark ? ['#000000', t.toneVeryDark, t.toneDeep, '#000000'] : [t.toneMedium, t.tonePrimary, t.tonePastel, t.toneMedium] },
      // 4: tons escuros (escuro) ou médios e suaves (claro)
      { bottom: -0.5, right: -0.1, w: 0.5, alpha: 0.7, blur: 75, x: [0.14, -0.16, 0.1, 0.14], y: [-0.14, 0.18, -0.1, -0.14], scale: [1.06, 0.92, 1.2, 1.06], dur: 27,
        colors: isDark ? [t.toneDeep, t.tonePrimary, t.toneVeryDark, t.toneDeep] : [t.toneLight, t.tonePrimary, t.toneMedium, t.toneLight] },
      // 5: feixe central de luz
      { top: 0.1, left: 0.28, w: 0.38, alpha: isDark ? 0.2 : 0.65, blur: 85, x: [-0.18, 0.16, -0.08, -0.18], y: [0.14, -0.18, 0.12, 0.14], scale: [0.92, 1.18, 0.88, 0.92], dur: 30,
        colors: isDark ? ['rgba(255,255,255,0.75)', t.toneVeryLight, 'rgba(0,0,0,0.65)', 'rgba(255,255,255,0.75)'] : [t.tonePastel, t.toneVeryLight, t.toneWhiteTint, t.tonePastel] },
    ];
    // Textura sutil da capa, desfocada uma vez só
    let capa: HTMLCanvasElement | null = null;
    const img = cover ? new Image() : null;
    const l = lacoDeDesenho(tempo => {
      const w = el.offsetWidth, h = el.offsetHeight;
      const cw = Math.max(1, Math.round(w * S)), ch = Math.max(1, Math.round(h * S));
      if (el.width !== cw || el.height !== ch) { el.width = cw; el.height = ch; capa = null; }
      if (!capa && img?.complete && img.naturalWidth) {
        capa = Object.assign(document.createElement('canvas'), { width: cw, height: ch });
        const c = capa.getContext('2d');
        const e = Math.max(cw / img.naturalWidth, ch / img.naturalHeight) * 1.1, iw = img.naturalWidth * e, ih = img.naturalHeight * e;
        if (c) { c.filter = `blur(${60 * S}px)`; c.drawImage(img, (cw - iw) / 2, (ch - ih) / 2, iw, ih); }
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      ctx.fillStyle = isDark ? '#03060c' : '#ffffff'; ctx.fillRect(0, 0, cw, ch);
      desenharOrbs(ctx, orbs, w, h, S, tempo);
      if (capa) {
        ctx.globalCompositeOperation = isDark ? 'overlay' : 'source-over'; ctx.globalAlpha = isDark ? 0.15 : 0.2;
        ctx.drawImage(capa, 0, 0);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      }
      // Vidro: equilibra o contraste (branco no claro, escuro no escuro)
      ctx.fillStyle = isDark ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.4)'; ctx.fillRect(0, 0, cw, ch);
      return false;
    }, () => !parado.current);
    laco.current = l;
    if (img) { img.onload = l.acordar; img.src = cover!; }
    const ro = new ResizeObserver(l.acordar); ro.observe(el);
    return () => { ro.disconnect(); l.parar(); laco.current = null; if (img) img.onload = null; };
  }, [t, cover, isDark, lite]);
  useEffect(() => { laco.current?.acordar(); }, [visivel, paused]);

  // Modo leve: só um gradiente parado com os tons da capa
  if (lite) {
    return (
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 pointer-events-none rounded-[inherit]"
        style={{ background: isDark
          ? `linear-gradient(135deg, ${t.toneDeep} 0%, ${t.toneVeryDark} 55%, #05070c 100%)`
          : `linear-gradient(135deg, ${t.tonePastel} 0%, ${t.toneWhiteTint} 60%, #ffffff 100%)` }}
      />
    );
  }
  return (
    <div ref={caixa} aria-hidden="true" className={`absolute inset-0 -z-10 overflow-hidden pointer-events-none rounded-[inherit] ${isDark ? 'bg-[#03060c]' : 'bg-white'}`}>
      <canvas ref={tela} className="absolute inset-0 w-full h-full" />
    </div>
  );
}

export default CoverAmbientBackground;

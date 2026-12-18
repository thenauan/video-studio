// ===== Linhas de Ajustes que abrem pop-up =====
// Como no Audiobook Player: clicar em qualquer parte do destaque da linha faz o mesmo que o botão de pop-up dela
// (abre o pop-up ancorado no botão). Se o pop-up já está aberto, o clique só o fecha (o botão aberto fica sem
// pointer-events, e o clique fora fecha o pop-up). Vale para linhas com um único botão de pop-up.
const INTERATIVO = 'button, a, input, select, textarea, label, [role="button"], [role="switch"], [role="slider"], [data-popup-content]';

const gatilhoDa = (linha: Element): HTMLElement | null => {
  const botoes = [...linha.querySelectorAll<HTMLElement>('button[data-popup-trigger]')]
    .filter(b => !(b as HTMLButtonElement).disabled && b.getAttribute('aria-disabled') !== 'true' && b.offsetParent !== null);
  return botoes.length === 1 ? botoes[0] : null;
};

export function installRowPopupClick(): () => void {
  if (typeof document === 'undefined') return () => {};
  // Guardado no toque: se o pop-up desta linha estava aberto, o clique não reabre
  let estavaAberto = false;
  const naLinha = (e: Event) => {
    const alvo = e.target as HTMLElement | null;
    if (!alvo?.closest || alvo.closest(INTERATIVO)) return null;
    const linha = alvo.closest('.settings-list-row');
    return linha ? gatilhoDa(linha) : null;
  };
  const onDown = (e: PointerEvent) => {
    const g = naLinha(e);
    estavaAberto = Boolean(g && getComputedStyle(g).pointerEvents === 'none');
  };
  const onClick = (e: MouseEvent) => {
    const g = naLinha(e);
    if (!g || estavaAberto) return;
    g.click();
  };
  document.addEventListener('pointerdown', onDown, { capture: true, passive: true });
  document.addEventListener('click', onClick);
  return () => {
    document.removeEventListener('pointerdown', onDown, { capture: true });
    document.removeEventListener('click', onClick);
  };
}

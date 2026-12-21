// Pop-up da versão nova: nasce do botão do cabeçalho (o mesmo jeito do "Ordenar por")
import { useSyncExternalStore } from 'react';
import { clearButtonCoverAnchorCache } from '../components/Popovers';

let anchor: HTMLElement | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach(l => l());

export function openUpdatePopup(el: HTMLElement) { anchor = el; avisar(); }
export function closeUpdatePopup() {
  if (!anchor) return;
  clearButtonCoverAnchorCache(anchor);
  anchor = null;
  avisar();
}
export function useUpdatePopupAnchor(): HTMLElement | null {
  return useSyncExternalStore(l => { ouvintes.add(l); return () => { ouvintes.delete(l); }; }, () => anchor, () => null);
}

// Trocar de tela ou abrir outro pop-up fecha este
if (typeof window !== 'undefined') window.addEventListener('close-all-popups', closeUpdatePopup);

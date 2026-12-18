// ===== Fundo das páginas de livro na cor da capa (como no Audiobook Player) =====
// Enquanto a página está aberta, o fundo do app (e o véu do cabeçalho, que usa a mesma cor) vira uma cor sólida tirada
// da capa: tom escuro no tema escuro, claro no tema claro. A página também ganha a cor de destaque da capa.
import React, { useEffect, useState } from 'react';
import { extractCoverColor } from '../lib/coverColor';
import { getGenericCoverColor, hexToHsl, hslToHex } from '../lib/covers';
import { useApp } from '../app/AppContext';

/** Cor de destaque e cor do fundo a partir da cor da capa */
export function coverTheme(hex: string, dark: boolean) {
  const { h, s } = hexToHsl(hex);
  return {
    accent: dark ? hslToHex(h, Math.min(85, Math.max(45, s)), 62) : hslToHex(h, Math.min(85, Math.max(45, s)), 42),
    page: dark ? hslToHex(h, Math.min(55, s * 0.7), 13) : hslToHex(h, Math.min(60, s * 0.6), 90),
    hue: h, sat: s,
  };
}

/** A cor da capa (lida da imagem; sem acesso a ela, a cor genérica pelo título) */
export function useCoverColor(cover?: string, title?: string, author?: string, known?: string) {
  const [cor, setCor] = useState<string>(known || getGenericCoverColor(cover, title, author));
  useEffect(() => {
    if (known) { setCor(known); return; }
    let vivo = true;
    if (cover && !cover.startsWith('data:image/svg')) extractCoverColor(cover).then(c => { if (vivo && c) setCor(c); }).catch(() => undefined);
    return () => { vivo = false; };
  }, [cover, known]);
  return cor;
}

export function CoverPageTint({ color, children }: { color: string; children?: React.ReactNode }) {
  const { resolvedTheme } = useApp();
  const t = coverTheme(color, resolvedTheme === 'dark');
  useEffect(() => {
    // No casco do app (é ele que define o tema escuro): vale para o fundo e para o véu do cabeçalho
    const casco = (document.querySelector('.app-shell') as HTMLElement | null) || document.documentElement;
    casco.style.setProperty('--bg-mica', t.page);
    // Menu lateral: o destaque (item ativo, selos) fica na cor da capa enquanto a página está aberta
    // e o cabeçalho (o "Salvar" da edição e os outros botões de destaque), como no Player
    const alvos = [document.querySelector('aside.sidebar-safe'), document.querySelector('[data-app-header]')].filter(Boolean) as HTMLElement[];
    const rgb = [1, 3, 5].map(i => parseInt(t.accent.slice(i, i + 2), 16)).join(', ');
    for (const el of alvos) {
      el.style.setProperty('--winblue', t.accent);
      el.style.setProperty('--color-winblue', t.accent);
      el.style.setProperty('--winblue-rgb', rgb);
    }
    return () => {
      casco.style.removeProperty('--bg-mica');
      for (const el of alvos) ['--winblue', '--color-winblue', '--winblue-rgb'].forEach(v => el.style.removeProperty(v));
    };
  }, [t.page, t.accent]);
  return <div style={{ '--winblue': t.accent, '--color-winblue': t.accent, '--winblue-rgb': [1, 3, 5].map(i => parseInt(t.accent.slice(i, i + 2), 16)).join(', ') } as React.CSSProperties}>{children}</div>;
}

// Cor de destaque: só cores da paleta do próprio app (a do ícone: vermelhos, laranjas e roxos).
// hex: tema claro (legível sobre branco); dark: tema escuro; sober*: com "Aumentar contraste" do sistema
export const DEFAULT_ACCENT = 'red';
export const ACCENT_COLORS: Record<string, { name: string; hex: string; dark: string; soberLight: string; soberDark: string }> = {
  red: { name: 'Vermelho', hex: '#E60000', dark: '#FF2A1F', soberLight: '#B30000', soberDark: '#FF6A60' },
  crimson: { name: 'Carmim', hex: '#B8123A', dark: '#EE3A60', soberLight: '#8C0C2B', soberDark: '#F57F97' },
  orange: { name: 'Laranja', hex: '#C45A00', dark: '#FF9F0A', soberLight: '#C93400', soberDark: '#FFB340' },
  ember: { name: 'Laranja-avermelhado', hex: '#D14408', dark: '#FF6B2C', soberLight: '#9E3205', soberDark: '#FF9A6E' },
  purple: { name: 'Roxo', hex: '#7E22CE', dark: '#B56CF5', soberLight: '#5B179A', soberDark: '#CFA0FA' },
  violet: { name: 'Violeta', hex: '#5B3CC4', dark: '#9180F5', soberLight: '#432B96', soberDark: '#B7ABFA' },
};
// Cores que saíram da lista: cada uma vira a mais próxima das atuais
const ANTIGAS: Record<string, string> = { pink: 'crimson' };
/** A cor gravada, se ainda existe; senão a equivalente atual */
export const accentValida = (cor: string | null | undefined): string => {
  const c = cor || DEFAULT_ACCENT;
  return ACCENT_COLORS[c] ? c : ANTIGAS[c] || DEFAULT_ACCENT;
};

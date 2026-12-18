// Símbolo do app em 2D, sem fundo e numa cor só (a do texto, então acompanha o tema): claquete com a estrela de IA, recortada
// na forma. `size` é a altura; a largura acompanha a proporção do desenho
const VIEWBOX = '-3 -1.5 127 101.5';
const PATH = 'M-1.7 24.1A8 8 0 0 1 5.1 15.1L26.8 12.0A2 2 0 0 1 29.0 14.6L24.1 31.4A2 2 0 0 1 22.5 32.8L7.9 34.9A8 8 0 0 1 -1.1 28.1ZM41.4 11.2A2 2 0 0 1 43.1 9.8L68.4 6.2A2 2 0 0 1 70.6 8.7L65.7 25.6A2 2 0 0 1 64.1 27.0L38.7 30.6A2 2 0 0 1 36.5 28.0ZM83.0 5.3A2 2 0 0 1 84.7 3.9L112.1 0.1A8 8 0 0 1 121.1 6.9L121.7 10.8A8 8 0 0 1 114.9 19.9L80.3 24.7A2 2 0 0 1 78.1 22.2ZM16 42H108A16 16 0 0 1 124 58V84A16 16 0 0 1 108 100H16A16 16 0 0 1 0 84V58A16 16 0 0 1 16 42ZM59.9 48.1A2.1 2.1 0 0 1 64.1 48.1C64.1 62.0 71.0 68.9 84.9 68.9A2.1 2.1 0 0 1 84.9 73.1C71.0 73.1 64.1 80.0 64.1 93.9A2.1 2.1 0 0 1 59.9 93.9C59.9 80.0 53.0 73.1 39.1 73.1A2.1 2.1 0 0 1 39.1 68.9C53.0 68.9 59.9 62.0 59.9 48.1Z';

export function AppGlyph({ size, className }: { size?: number | string; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={VIEWBOX}
      style={{ height: size ?? 24, width: 'auto' }}
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d={PATH} fillRule="evenodd" />
    </svg>
  );
}

// Título do app: o símbolo e "Studio" colados e da mesma altura (o símbolo tem a altura das maiúsculas), na mesma
// letra do título do Audiobook Player (a do sistema, em peso 900). `size` é o tamanho da letra
export function AppTitle({ size, className = '' }: { size: number | string; className?: string }) {
  return (
    <span className={`inline-flex items-baseline gap-[2px] leading-none tracking-tight whitespace-nowrap ${className}`} style={{ fontSize: size }} aria-label="VideoStudio" translate="no">
      <AppGlyph size="0.72em" className="shrink-0" />
      <span className="brand-wordmark" aria-hidden="true">Studio</span>
    </span>
  );
}

export default AppGlyph;

// Só as estrelas de IA do símbolo (sem as ondas): ícone do Conversor e dos botões de converter
export function AiStarsIcon({ size = 18, className }: { size?: number; strokeWidth?: number; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M10 2.5Q11.2 8.8 17.5 10Q11.2 11.2 10 17.5Q8.8 11.2 2.5 10Q8.8 8.8 10 2.5Z" strokeWidth={1.8} />
      <path d="M18 14.5Q18.5 17 21 17.5Q18.5 18 18 20.5Q17.5 18 15 17.5Q17.5 17 18 14.5Z" strokeWidth={1.5} />
    </svg>
  );
}

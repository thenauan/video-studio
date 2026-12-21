// Novidades da versão (texto do GitHub Releases) em lista simples: títulos, itens e parágrafos
// Usado na tela da atualização (UpdatesScreen)

const SECOES: Record<string, string> = {
  added: 'Adicionado', changed: 'Alterado', fixed: 'Corrigido', removed: 'Removido',
  deprecated: 'Descontinuado', security: 'Segurança', improved: 'Melhorado', performance: 'Desempenho',
};

export function ReleaseNotes({ texto }: { texto: string }) {
  const corte = texto.search(/^##\s*⚙️/m);
  const linhas = (corte >= 0 ? texto.slice(0, corte) : texto).split(/\r?\n/)
    .filter(l => l.trim() && !/^#\s/.test(l.trim()) && !/^-{3,}$/.test(l.trim()));
  const limpar = (s: string) => s.replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim();
  return (
    <div className="text-sm text-[var(--text-main)] space-y-1.5">
      {linhas.map((l, i) => {
        const t = l.trim();
        if (/^#{2,}\s/.test(t)) {
          const titulo = limpar(t.replace(/^#+\s*/, ''));
          // Títulos padrão do changelog (em inglês no GitHub) no idioma do app; a camada de tradução leva aos outros
          return <p key={i} className="pt-2 first:pt-0 text-xs font-semibold text-[var(--text-muted)]">{SECOES[titulo.toLowerCase()] || titulo}</p>;
        }
        if (/^[-*]\s/.test(t)) return <p key={i} className={`flex gap-2 ${/^\s{2,}/.test(l) ? 'pl-4' : ''}`}><span className="text-winblue shrink-0">•</span><span>{limpar(t.slice(2))}</span></p>;
        return <p key={i} className="text-[var(--text-muted)]">{limpar(t)}</p>;
      })}
    </div>
  );
}

export default ReleaseNotes;

// ===== Dados salvos só do VideoStudio =====
// A interface veio do BookStudio e usa as mesmas chaves (audiobook_history, recent_searches...). No mesmo navegador
// ou perfil, os dados de um apareceriam no outro: aqui toda chave do localStorage ganha o prefixo do VideoStudio.
// Importado antes de tudo em main.tsx.
const PREFIXO = 'videostudio:';
try {
  const proto = Storage.prototype;
  const get = proto.getItem, set = proto.setItem, del = proto.removeItem;
  const chave = (k: string) => (String(k).startsWith(PREFIXO) ? String(k) : PREFIXO + k);
  proto.getItem = function (k: string) { return get.call(this, chave(k)); };
  proto.setItem = function (k: string, v: string) { return set.call(this, chave(k), v); };
  proto.removeItem = function (k: string) { return del.call(this, chave(k)); };
} catch { /* sem localStorage */ }
export {};

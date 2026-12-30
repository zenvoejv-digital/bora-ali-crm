/** Busca da equipe: nome (sem acento), código da reserva, CPF ou telefone, com ou sem pontuação. Puro. */

export const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const digitos = (t: string | null | undefined) => (t ?? "").replace(/\D/g, "");

export type AlvoBusca = {
  nomes?: (string | null | undefined)[];
  codigos?: (string | null | undefined)[];
  cpfs?: (string | null | undefined)[];
  telefones?: (string | null | undefined)[];
  /** cidade, e-mail, destino… */
  outros?: (string | null | undefined)[];
};

/** Pedaço do código da reserva digitado ("BA-ABC123", "ba abc123", "abc123"); "" se não parece um código. */
export function trechoDeCodigo(termo: string): string {
  const t = termo.trim().toUpperCase();
  const comPrefixo = /^BA[-\s]+([A-Z0-9]{2,8})$/.exec(t)?.[1];
  return comPrefixo ?? (/^BA[A-Z0-9]{6}$/.test(t) ? t.slice(2) : /^[A-Z0-9]{4,6}$/.test(t) ? t : "");
}

export function bateBusca(termo: string, alvo: AlvoBusca): boolean {
  const q = semAcento(termo);
  if (!q) return true;
  const codigo = trechoDeCodigo(termo);
  if (codigo && alvo.codigos?.some((c) => (c ?? "").toUpperCase().replace(/^BA-/, "").startsWith(codigo))) return true;
  // só números e pontuação: CPF ou telefone (+55 na frente não atrapalha)
  if (/^[\d\s().+\-/]+$/.test(q)) {
    const d = digitos(q);
    if (d.length < 4) return false;
    const fone = d.length >= 12 && d.startsWith("55") ? d.slice(2) : d;
    return !!alvo.cpfs?.some((c) => digitos(c).includes(d)) || !!alvo.telefones?.some((t) => digitos(t).includes(fone));
  }
  const partes = q.split(" ");
  const bate = (t: string | null | undefined) => {
    const s = semAcento(t ?? "");
    return partes.every((p) => s.includes(p));
  };
  return !!alvo.nomes?.some(bate) || !!alvo.outros?.some(bate);
}

/** Normaliza telefone brasileiro para o formato do wa.me (55 + DDD + número). */
export function telefoneWhatsApp(telefone: string | null | undefined): string | null {
  if (!telefone) return null;
  let d = telefone.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  if (!d.startsWith("55") || (d.length !== 12 && d.length !== 13)) return null;
  return d;
}

export function primeiroNome(nome: string | null | undefined): string {
  const p = (nome ?? "").trim().split(/\s+/)[0] ?? "";
  if (!p) return "";
  return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
}

/** Link wa.me com mensagem pronta. Devolve null se o telefone não for válido. */
export function linkWhatsApp(telefone: string | null | undefined, mensagem: string): string | null {
  const numero = telefoneWhatsApp(telefone);
  if (!numero) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}`;
}

export function mensagemLead(opts: { nome?: string | null; destino?: string | null; origem?: string | null; empresa?: string }) {
  const nome = primeiroNome(opts.nome);
  const empresa = opts.empresa ?? "Bora Ali Excursões";
  const ola = nome ? `Olá, ${nome}!` : "Olá!";
  if (opts.destino) {
    return `${ola} Aqui é da ${empresa}. Vi seu interesse em ${opts.destino} e queria te ajudar a montar essa viagem. Posso te passar os detalhes?`;
  }
  if (opts.origem === "indicacao") {
    return `${ola} Aqui é da ${empresa}. Foi muito bom ter você com a gente na última viagem! Temos novos roteiros chegando, quer que eu te mande as próximas datas?`;
  }
  return `${ola} Aqui é da ${empresa}. Temos novas excursões saindo da região e lembrei de você. Quer que eu te mande as próximas datas?`;
}

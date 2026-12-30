/** Cartões do funil cuja reserva foi excluída e o cliente ficou sem vaga. Puro. */
export type LinhaAtiva = { codigo: string; cliente_id: number | null; viagem_id: string | null; status: string | null };

export function semVaga(
  cartoes: { codigo: string; clienteId: number | null }[],
  reservas: LinhaAtiva[],
  excluidas: { codigo: string; viagem: string | null }[],
  /** false: o banco cortou a lista de reservas; aí só confia no registro de excluídas */
  completa = true,
): Set<string> {
  const existe = new Set(reservas.map((r) => r.codigo));
  const viagemDe = new Map(excluidas.map((e) => [e.codigo, e.viagem]));
  const naViagem = new Set(reservas.filter((r) => r.cliente_id && r.viagem_id && !["Cancelada", "Prazo vencido"].includes(r.status ?? "")).map((r) => `${r.cliente_id}|${r.viagem_id}`));
  return new Set(
    cartoes
      .filter((c) => !existe.has(c.codigo) && (completa || viagemDe.has(c.codigo)) && !naViagem.has(`${c.clienteId}|${viagemDe.get(c.codigo) ?? ""}`))
      .map((c) => c.codigo),
  );
}

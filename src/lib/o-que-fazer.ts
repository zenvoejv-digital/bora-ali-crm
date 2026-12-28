/** O que fazer na reserva, conforme a situação atual (puro). */

/**
 * "O que fazer" vem da planilha e pode ficar para trás quando a situação muda no CRM
 * (ex.: pagou depois do prazo pelo comprovante): tira o que não vale mais para a situação atual.
 */
export function oQueFazerAtual(txt: string, status: string, temComprovanteNoCrm = false, restante = ""): string {
  const partes = txt.split(/\s+·\s+/).map((x) => x.trim()).filter(Boolean);
  const pago = status === "Sinal pago" || status === "Pago";
  const fica = partes.filter((x) => {
    if (pago && /vencid|vaga liberada|aguardando (o )?sinal|pagar o sinal|cancelad/i.test(x)) return false;
    if (status === "Pago" && /restante|quitar/i.test(x)) return false;
    if (status === "Aguardando sinal" && /vencid|vaga liberada/i.test(x)) return false;
    // a planilha não vê o comprovante guardado no CRM
    if (temComprovanteNoCrm && /falta (o )?comprovante/i.test(x)) return false;
    return true;
  });
  // o valor do restante pode ter sido corrigido no CRM (a planilha guarda o antigo)
  return fica.map((x) => (restante ? x.replace(/(restante \()R\$\s?[\d.,]+/i, (_, a: string) => a + restante) : x)).join(" · ");
}

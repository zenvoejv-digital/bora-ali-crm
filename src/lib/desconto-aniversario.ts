/**
 * Desconto de aniversariante do mês (10%) numa reserva já feita: quem ganhou, quanto era e quanto ficou.
 * Confere pelo VALOR do passageiro, não só pela data: fazer aniversário no mês não garante que o desconto foi dado. Puro.
 */
import { DESCONTO_NIVER_PCT } from "@/lib/preco-passageiro";

export type LinhaComDesconto = { ordem: number; nome: string | null; status: string | null; valor_passageiro?: number | null; dados: Record<string, unknown> };

export type DescontoAniversario = {
  ordem: number;
  nome: string;
  /** dia do aniversário, "28/01" (vazio se não der para ler) */
  dia: string;
  /** aplicado: valor menor por causa dos 10% · nao: pagou o valor cheio · conferir: não dá para saber pelo valor */
  situacao: "aplicado" | "nao" | "conferir";
  cheio: number;
  valor: number;
  desconto: number;
};

const cent = (v: number) => Math.round(v * 100) / 100;
const igual = (a: number, b: number) => Math.abs(a - b) < 0.015;
const lerValor = (v: unknown) => {
  if (typeof v === "number") return v;
  const s = String(v ?? "").replace(/[^\d,.]/g, "");
  return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s) || 0;
};

/** valorViagem: preço atual da viagem; o preço guardado na hora da reserva (_crm_valor_viagem) vale mais. */
export function descontoAniversario(l: LinhaComDesconto, valorViagem?: number | null): DescontoAniversario | null {
  const texto = String(l.dados?.["Aniversariante do mês"] ?? "").trim();
  if (!/^sim/i.test(texto)) return null;
  const valor = lerValor(l.dados["Valor do passageiro"]) || Number(l.valor_passageiro ?? 0);
  if (!(valor > 0)) return null; // criança isenta: não há o que descontar
  const base = {
    ordem: l.ordem,
    nome: String(l.dados.Nome ?? l.nome ?? "").trim(),
    dia: /\((\d{1,2}\/\d{1,2})\)/.exec(texto)?.[1] ?? "",
    valor,
  };
  const fator = (100 - DESCONTO_NIVER_PCT) / 100;
  const viagem = lerValor(l.dados._crm_valor_viagem) || Number(valorViagem ?? 0);
  if (viagem > 0 && igual(valor, viagem * fator)) return { ...base, situacao: "aplicado", cheio: viagem, desconto: cent(viagem - valor) };
  if (viagem > 0 && igual(valor, viagem)) return { ...base, situacao: "nao", cheio: viagem, desconto: 0 };
  // valor corrigido à mão pelo gestor: não dá para concluir o desconto a partir dele
  // tarifa infantil ou preço da viagem que mudou depois: vale o que ficou anotado na reserva
  if (/j[aá] aplicado/i.test(texto) && l.dados._crm_valor_editado !== true) {
    const cheio = cent(valor / fator);
    return { ...base, situacao: "aplicado", cheio, desconto: cent(cheio - valor) };
  }
  return { ...base, situacao: "conferir", cheio: valor, desconto: 0 };
}

export function descontosDaReserva(linhas: LinhaComDesconto[], valorViagem?: number | null): DescontoAniversario[] {
  return linhas.filter((l) => l.status !== "Cancelada").flatMap((l) => descontoAniversario(l, valorViagem) ?? []);
}

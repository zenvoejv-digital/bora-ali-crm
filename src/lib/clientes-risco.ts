/** Situação do cliente pelo tempo sem viajar (sem dependências de servidor). */

/** Mesmas faixas do painel dos gestores na planilha. */
export const DIAS_ATIVO = 90;
export const DIAS_ATENCAO = 180;
export const DIAS_RISCO = 365;

export type Risco = "Novo" | "Ativo" | "Atenção" | "Em risco" | "Perdido" | "Sem viagens";

export function calcularRisco(dias: number | null, viagens: number): Risco {
  if (!viagens || dias === null) return "Sem viagens";
  if (dias <= DIAS_ATIVO) return viagens === 1 ? "Novo" : "Ativo";
  if (dias <= DIAS_ATENCAO) return "Atenção";
  if (dias <= DIAS_RISCO) return "Em risco";
  return "Perdido";
}

export const COR_RISCO: Record<Risco, string> = {
  Novo: "bg-sky-100 text-sky-800",
  Ativo: "bg-emerald-100 text-emerald-800",
  Atenção: "bg-amber-100 text-amber-800",
  "Em risco": "bg-orange-100 text-orange-800",
  Perdido: "bg-slate-200 text-slate-600",
  "Sem viagens": "bg-slate-100 text-slate-500",
};

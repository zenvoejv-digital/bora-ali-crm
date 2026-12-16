/** Lista de embarque (porta de gerarListaEmbarque da planilha). Puro. */
import { autorizacoesDaReserva } from "@/lib/autorizacao";
import { STATUS_SEM_VAGA } from "@/lib/viagens";
import type { LinhaReserva } from "@/lib/contrato";

export type Passageiro = {
  codigo: string; status: string; nome: string; rg: string; cpf: string; nascimento: string; idade: number | null; telefone: string;
  embarque: string; emergencia: string; menor: boolean; autorizacao: "nao_precisa" | "entregue" | "a_entregar" | "pendente" | null;
};

export function listaDeEmbarque(linhas: LinhaReserva[]): Passageiro[] {
  const porReserva = new Map<string, LinhaReserva[]>();
  for (const l of linhas) {
    if (STATUS_SEM_VAGA.includes(l.status ?? "")) continue;
    porReserva.set(l.codigo, [...(porReserva.get(l.codigo) ?? []), l]);
  }
  const out: Passageiro[] = [];
  for (const [, ls] of porReserva) {
    const aut = new Map(autorizacoesDaReserva(ls).map((a) => [a.ordem, a]));
    for (const l of ls) {
      const d = l.dados as Record<string, unknown>;
      const a = aut.get(l.ordem);
      out.push({
        codigo: l.codigo, status: l.status ?? "", nome: String(d.Nome ?? l.nome ?? ""), rg: String(d.RG ?? ""), cpf: String(d.CPF ?? ""),
        nascimento: String(d.Nascimento ?? ""), idade: a ? a.idade : d.Idade ? Number(d.Idade) : null, telefone: String(d.Telefone ?? ""),
        embarque: String(d.Embarque ?? ""), emergencia: [d["Emergência (nome)"], d["Emergência (tel.)"]].filter(Boolean).join(" - "),
        menor: !!a,
        autorizacao: !a ? null : !a.exigir ? "nao_precisa" : a.pendente.length ? "pendente" : a.entregue ? "entregue" : "a_entregar",
      });
    }
  }
  return out.sort((a, b) => a.embarque.localeCompare(b.embarque) || a.nome.localeCompare(b.nome));
}

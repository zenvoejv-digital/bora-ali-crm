/** Lista de embarque (porta de gerarListaEmbarque da planilha). Puro. */
import { autorizacoesDaReserva } from "@/lib/autorizacao";
import { STATUS_SEM_VAGA } from "@/lib/viagens";
import type { LinhaReserva } from "@/lib/contrato";

/** Idade hoje pela data "dd/mm/aaaa" (mais confiável que a coluna Idade, que às vezes vem errada). */
function idadePeloNascimento(br: string): number | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(br.trim());
  if (!m) return null;
  const h = new Date();
  let a = h.getFullYear() - +m[3];
  if (h.getMonth() + 1 < +m[2] || (h.getMonth() + 1 === +m[2] && h.getDate() < +m[1])) a--;
  return a >= 0 && a < 130 ? a : null;
}

export type Passageiro = {
  codigo: string; status: string; nome: string; rg: string; cpf: string; nascimento: string; idade: number | null; telefone: string;
  embarque: string; emergencia: string; menor: boolean; autorizacao: "nao_precisa" | "entregue" | "a_entregar" | "pendente" | null;
  /** organização por reserva: o contratante primeiro e os acompanhantes dele logo abaixo */
  contratante: boolean; ordem: number; nomeContratante: string; embarqueGrupo: string; tamanhoGrupo: number;
  /** anotações da lista (editáveis pelo gestor): assento e observação */
  assento: string; obs: string;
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
    const c = ls.find((l) => /^Contratante/.test(l.tipo ?? "")) ?? [...ls].sort((a, b) => a.ordem - b.ordem)[0];
    const dc = (c?.dados ?? {}) as Record<string, unknown>;
    const nomeContratante = String(dc.Nome ?? c?.nome ?? "");
    const embarqueGrupo = String(dc.Embarque ?? "");
    for (const l of ls) {
      const d = l.dados as Record<string, unknown>;
      const a = aut.get(l.ordem);
      out.push({
        codigo: l.codigo, status: l.status ?? "", nome: String(d.Nome ?? l.nome ?? ""), rg: String(d.RG ?? ""), cpf: String(d.CPF ?? ""),
        nascimento: String(d.Nascimento ?? ""), idade: a ? a.idade : idadePeloNascimento(String(d.Nascimento ?? "")) ?? (d.Idade && Number(d.Idade) < 130 ? Number(d.Idade) : null), telefone: String(d.Telefone ?? ""),
        embarque: String(d.Embarque ?? ""), emergencia: [d["Emergência (nome)"], d["Emergência (tel.)"]].filter(Boolean).join(" - "),
        menor: !!a,
        autorizacao: !a ? null : !a.exigir ? "nao_precisa" : a.pendente.length ? "pendente" : a.entregue ? "entregue" : "a_entregar",
        assento: String(d._crm_assento ?? ""), obs: String(d._crm_obs_lista ?? ""),
        contratante: l === c, ordem: l.ordem, nomeContratante, embarqueGrupo: embarqueGrupo || String(d.Embarque ?? ""), tamanhoGrupo: ls.length,
      });
    }
  }
  // por ponto de embarque do grupo → contratante (A-Z) → contratante primeiro, depois os acompanhantes na ordem da reserva
  return out.sort((a, b) =>
    a.embarqueGrupo.localeCompare(b.embarqueGrupo) || a.nomeContratante.localeCompare(b.nomeContratante) || a.codigo.localeCompare(b.codigo) ||
    Number(b.contratante) - Number(a.contratante) || a.ordem - b.ordem);
}

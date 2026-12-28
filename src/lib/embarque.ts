/** Lista de embarque (porta de gerarListaEmbarque da planilha). Puro. */
import { autorizacoesDaReserva, isoDe } from "@/lib/autorizacao";
import { STATUS_SEM_VAGA } from "@/lib/viagens";
import type { LinhaReserva } from "@/lib/contrato";
import { numeroBr } from "@/lib/contrato";
import { formatarCpf, soDigitos } from "@/lib/cpf";
import { idadeNaViagem, isentaAteDa, type ViagemPreco } from "@/lib/preco-passageiro";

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
  /** criança de colo: na idade isenta da viagem e sem pagar (quem pagou tem banco) */
  colo: boolean;
  /** incluído pelo CRM depois da reserva feita (só estes podem ser tirados por aqui) */
  adicionado: boolean;
};

export function listaDeEmbarque(linhas: LinhaReserva[], viagem?: ViagemPreco): Passageiro[] {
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
      const idadeViagem = viagem ? idadeNaViagem(isoDe(d.Nascimento), viagem) : null;
      const colo = d._crm_colo === true || (!!viagem && idadeViagem != null && idadeViagem >= 0 && idadeViagem <= isentaAteDa(viagem) && !(numeroBr(d["Valor do passageiro"]) > 0));
      out.push({
        codigo: l.codigo, status: l.status ?? "", nome: String(d.Nome ?? l.nome ?? ""), rg: String(d.RG ?? ""), cpf: String(d.CPF ?? ""),
        nascimento: String(d.Nascimento ?? ""), idade: a ? a.idade : idadePeloNascimento(String(d.Nascimento ?? "")) ?? (d.Idade && Number(d.Idade) < 130 ? Number(d.Idade) : null), telefone: String(d.Telefone ?? ""),
        embarque: String(d.Embarque ?? ""), emergencia: [d["Emergência (nome)"], d["Emergência (tel.)"]].filter(Boolean).join(" - "),
        menor: !!a,
        autorizacao: !a ? null : !a.exigir ? "nao_precisa" : a.pendente.length ? "pendente" : a.entregue ? "entregue" : "a_entregar",
        assento: String(d._crm_assento ?? ""), obs: String(d._crm_obs_lista ?? ""), colo, adicionado: d._crm_adicionado === true,
        contratante: l === c, ordem: l.ordem, nomeContratante, embarqueGrupo: embarqueGrupo || String(d.Embarque ?? ""), tamanhoGrupo: ls.length,
      });
    }
  }
  // por ponto de embarque do grupo → contratante (A-Z) → contratante primeiro, depois os acompanhantes na ordem da reserva
  return out.sort((a, b) =>
    a.embarqueGrupo.localeCompare(b.embarqueGrupo) || a.nomeContratante.localeCompare(b.nomeContratante) || a.codigo.localeCompare(b.codigo) ||
    Number(b.contratante) - Number(a.contratante) || a.ordem - b.ordem);
}

/** Valor digitado numa célula da lista: CPF completo ganha pontos e traço; assento fica "7", "12A" ou "COLO". */
export function arrumarCampoLista(campo: string, valor: string): string {
  const v = String(valor ?? "").slice(0, campo === "obs" ? 300 : 150).trim();
  if (campo === "assento") return v.toUpperCase().slice(0, 8).replace(/^0+(?=\d)/, "");
  return campo === "cpf" && /^[\d.\-\s]+$/.test(v) && soDigitos(v).length === 11 ? formatarCpf(v) : v;
}

type NoBanco = { assento: string; colo: boolean };
/** Criança de colo não ocupa banco, a não ser que o gestor dê um assento a ela. "COLO" no assento também não conta. */
export const ocupaBanco = (p: NoBanco) => (p.assento ? p.assento !== "COLO" : !p.colo);

/** Contas dos bancos: quantos são precisos, quem ainda está sem assento, quais estão vazios e quais se repetem. */
export function resumoBancos(lista: NoBanco[], bancos: number | null) {
  const usados: Record<string, number> = {};
  let precisa = 0, semAssento = 0;
  for (const p of lista) {
    if (!ocupaBanco(p)) continue;
    precisa++;
    if (p.assento) usados[p.assento] = (usados[p.assento] ?? 0) + 1;
    else semAssento++;
  }
  const vazios = Array.from({ length: bancos ?? 0 }, (_, i) => String(i + 1)).filter((b) => !usados[b]);
  return { precisa, colo: lista.length - precisa, semAssento, vazios, sobra: bancos == null ? null : bancos - precisa, repetidos: Object.keys(usados).filter((k) => usados[k] > 1) };
}

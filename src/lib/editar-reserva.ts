import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";
import { formatarCpf } from "@/lib/cpf";

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

/** Campos da reserva que a equipe pode corrigir (mesmos nomes das colunas da planilha). */
export const CAMPOS_EDITAVEIS = ["Nome", "Telefone", "E-mail", "CPF", "RG", "Nascimento", "Endereço", "Emergência (nome)", "Emergência (tel.)", "Embarque"] as const;
export type CampoEditavel = (typeof CAMPOS_EDITAVEIS)[number];
export type Edicao = Partial<Record<CampoEditavel, string>>;

const COLUNA: Partial<Record<CampoEditavel, "nome" | "telefone" | "email" | "cpf" | "nascimento" | "embarque">> = {
  Nome: "nome", Telefone: "telefone", "E-mail": "email", CPF: "cpf", Nascimento: "nascimento", Embarque: "embarque",
};

/**
 * Grava a correção numa linha da reserva (coluna + dados + dados._crm_editado). O _crm_editado vale por cima
 * da cópia da planilha, então o WhatsApp, o contrato e as mensagens passam a usar o dado novo e não voltam ao antigo.
 */
export async function editarLinha(admin: Admin, id: number, ed: Edicao): Promise<void> {
  const limpo: Record<string, string> = {};
  for (const [k, v] of Object.entries(ed)) if (v != null && CAMPOS_EDITAVEIS.includes(k as CampoEditavel)) limpo[k] = String(v).trim();
  if (k0(limpo)) return;
  const { data } = await admin.from("reservas").select("dados").eq("id", id).maybeSingle();
  const dados = { ...((data?.dados ?? {}) as Record<string, unknown>) };
  const anterior = (dados._crm_editado && typeof dados._crm_editado === "object" ? dados._crm_editado : {}) as Record<string, string>;
  Object.assign(dados, limpo, { _crm_editado: { ...anterior, ...limpo }, _crm_editado_em: new Date().toISOString() });
  const cols: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(limpo)) {
    const c = COLUNA[k as CampoEditavel];
    if (c) cols[c] = v || null;
  }
  await admin.from("reservas").update({ ...cols, dados }).eq("id", id);
}
const k0 = (o: object) => Object.keys(o).length === 0;

/**
 * Corrige um passageiro e mantém o resto da reserva igual: o telefone (e o contato de emergência) do contratante
 * também fica nas linhas dos acompanhantes, como a reserva grava.
 */
export async function editarPassageiro(admin: Admin, codigo: string, ordem: number, ed: Edicao): Promise<{ clienteId: number | null }> {
  const { data } = await admin.from("reservas").select("id, ordem, tipo, cliente_id").eq("codigo", codigo).order("ordem");
  const linhas = (data ?? []) as { id: number; ordem: number; tipo: string | null; cliente_id: number | null }[];
  const alvo = linhas.find((l) => l.ordem === ordem);
  if (!alvo) return { clienteId: null };
  await editarLinha(admin, alvo.id, ed);
  if (/^Contratante/.test(alvo.tipo ?? "")) {
    const repasse: Edicao = {};
    if (ed.Telefone != null) repasse.Telefone = ed.Telefone;
    if (ed["Emergência (nome)"] != null) repasse["Emergência (nome)"] = ed["Emergência (nome)"];
    if (ed["Emergência (tel.)"] != null) repasse["Emergência (tel.)"] = ed["Emergência (tel.)"];
    if (!k0(repasse)) for (const l of linhas) if (l.id !== alvo.id) await editarLinha(admin, l.id, repasse);
  }
  return { clienteId: alvo.cliente_id };
}

/** Cliente editado na ficha: leva telefone, e-mail, CPF, nascimento e nome para as reservas dele. */
export async function repassarClienteParaReservas(
  admin: Admin,
  clienteId: number,
  c: { nome?: string | null; telefone?: string | null; email?: string | null; cpf?: string | null; nascimento?: string | null },
): Promise<number> {
  const { data } = await admin.from("reservas").select("codigo, ordem, tipo, nome").eq("cliente_id", clienteId);
  let n = 0;
  for (const l of (data ?? []) as { codigo: string; ordem: number; tipo: string | null; nome: string | null }[]) {
    const contratante = /^Contratante/.test(l.tipo ?? "");
    const ed: Edicao = {};
    if (c.cpf) ed.CPF = formatarCpf(c.cpf);
    if (c.nascimento) ed.Nascimento = c.nascimento.split("-").reverse().join("/");
    // nome: só quando não é uma versão encurtada do nome completo da reserva (o contrato usa o nome completo)
    if (c.nome && c.nome.trim().split(/\s+/).length >= String(l.nome ?? "").trim().split(/\s+/).length) ed.Nome = c.nome.trim();
    if (contratante) {
      if (c.telefone) ed.Telefone = c.telefone;
      if (c.email != null) ed["E-mail"] = c.email ?? "";
    }
    await editarPassageiro(admin, l.codigo, l.ordem, ed);
    n++;
  }
  return n;
}

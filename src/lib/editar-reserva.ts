import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";
import { formatarCpf } from "@/lib/cpf";
import { brl } from "@/lib/contrato";
import type { ComprovanteGuardado, LinhaComId } from "@/lib/reserva-servidor";
import { calcularValores, reconferirComprovantes } from "@/lib/valores-reserva";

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

/**
 * Muda o valor dos passageiros e acerta total, sinal e restante. Fica em _crm_editado, como as outras correções,
 * para a cópia da planilha não voltar ao valor antigo. Não muda o status: quem confirma o pagamento é o gestor.
 */
export async function editarValores(admin: Admin, linhas: LinhaComId[], novos: Record<number, number>, por: string): Promise<{ ok: boolean; mensagem: string }> {
  const r = calcularValores(linhas, novos);
  if (!r.ok) return { ok: false, mensagem: r.erro };
  const em = new Date().toISOString();
  const c = linhas.find((l) => /^Contratante/.test(l.tipo ?? ""))!;
  const antes = Object.fromEntries(linhas.map((l) => [l.ordem, String(l.dados["Valor do passageiro"] ?? "")]));
  // o contratante (com o total) por último: se algo falhar antes, salvar de novo acerta tudo
  for (const l of [...linhas.filter((x) => x !== c), c]) {
    const ehC = l === c;
    if (!ehC && (r.valores[l.ordem] === undefined || novos[l.ordem] === undefined)) continue;
    const ed: Record<string, string> = { "Valor do passageiro": brl(r.valores[l.ordem]) };
    const crm: Record<string, unknown> = {};
    if (novos[l.ordem] !== undefined) crm._crm_valor_editado = true;
    if (ehC) {
      ed["Total da reserva"] = brl(r.total);
      ed["Sinal (50%)"] = brl(r.sinal);
      const historico = Array.isArray(l.dados._crm_valores_historico) ? l.dados._crm_valores_historico.slice(-19) : [];
      const depois = Object.fromEntries(Object.entries(r.valores).map(([o, v]) => [o, brl(v)]));
      crm._crm_valores_historico = [...historico, { em, por, antes, depois, total: brl(r.total) }];
      const comps = Array.isArray(l.dados._crm_comprovantes) ? (l.dados._crm_comprovantes as ComprovanteGuardado[]) : [];
      if (comps.length) {
        const re = reconferirComprovantes(comps, r, l.dados.Pagamento);
        crm._crm_comprovantes = re.lista;
        // viagem lotada: o aviso continua valendo, não é questão de valor
        if (re.ultimaMudou && l.dados._crm_decidir === "gestor" && !/lotada/i.test(String(l.dados._crm_decidir_texto ?? "")))
          crm._crm_decidir_texto = `Valores da reserva corrigidos: ${re.ultimaMudou}`;
      }
    }
    const anterior = (l.dados._crm_editado && typeof l.dados._crm_editado === "object" ? l.dados._crm_editado : {}) as Record<string, string>;
    const { error } = await admin
      .from("reservas")
      .update({
        valor_passageiro: r.valores[l.ordem],
        ...(ehC ? { total_reserva: r.total } : {}),
        dados: { ...l.dados, ...ed, ...crm, _crm_editado: { ...anterior, ...ed }, _crm_editado_em: em },
      })
      .eq("id", l.id);
    if (error) return { ok: false, mensagem: "Não foi possível salvar tudo. Tente de novo." };
  }
  const resto = c.status === "Sinal pago" ? ` Falta pagar: ${brl(r.total - r.sinal)}.` : c.status === "Pago" ? " A reserva continua como Pago: confira se há diferença a cobrar ou devolver." : ` Sinal: ${brl(r.sinal)}.`;
  const assinado = c.dados._crm_contrato_em || String(c.dados["Contrato assinado em"] ?? "") ? " O contrato já assinado continua com o valor antigo." : "";
  return { ok: true, mensagem: `Valores salvos. Total: ${brl(r.total)}.${resto}${assinado}` };
}

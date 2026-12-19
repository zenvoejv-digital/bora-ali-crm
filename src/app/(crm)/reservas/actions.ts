"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { exigirModulo } from "@/lib/sessao";
import { STATUS_RESERVA, type StatusReserva } from "@/lib/reserva-site";
import { anotar, linhasDaReserva, mudarStatus, receberComprovante } from "@/lib/reserva-servidor";
import { MAX_COMPROVANTE, TIPOS_COMPROVANTE, ehParte, NOME_PARTE } from "@/lib/comprovante";

/**
 * Muda o status da reserva no CRM (todos os passageiros) e leva para a planilha, que confirma a reserva
 * para o cliente, calcula o prazo de quitação e atualiza os grupos. Se a planilha não responder,
 * o CRM tenta de novo a cada 5 minutos e a cópia da planilha não desfaz a mudança.
 */
export async function mudarStatusReserva(codigo: string, status: string): Promise<{ ok: boolean; mensagem: string }> {
  const perfil = await exigirModulo("reservas");
  if (perfil.papel === "vendedor") return { ok: false, mensagem: "Só admin ou gestor muda o status da reserva." };
  if (!/^BA-[A-Z0-9]{4,8}$/.test(codigo)) return { ok: false, mensagem: "Reserva inválida." };
  if (!(STATUS_RESERVA as readonly string[]).includes(status)) return { ok: false, mensagem: "Status inválido." };
  const novo = status as StatusReserva;

  // confere que a pessoa logada enxerga a reserva (RLS) antes de usar a chave do servidor
  const supabase = await createClient();
  const { data: linhas } = await supabase.from("reservas").select("id").eq("codigo", codigo).limit(1);
  if (!linhas?.length) return { ok: false, mensagem: "Reserva não encontrada." };

  const admin = createAdminClient();
  if (!admin) return { ok: false, mensagem: "Servidor sem configuração." };
  await mudarStatus(admin, codigo, novo, perfil.nome);
  revalidatePath("/reservas");
  revalidatePath(`/reservas/${codigo}`);
  revalidatePath("/clientes/[id]", "page");
  revalidatePath("/pacotes");
  return {
    ok: true,
    mensagem: novo === "Sinal pago" || novo === "Pago" ? "Status salvo. Mande a confirmação ao cliente pelo WhatsApp." : "Status salvo.",
  };
}

const CODIGO = /^BA-[A-Z0-9]{4,8}$/;

async function contratanteDe(codigo: string) {
  const admin = createAdminClient();
  if (!admin) throw new Error("Servidor sem configuração.");
  const linhas = await linhasDaReserva(admin, codigo);
  return { admin, linhas, c: linhas.find((l) => /^Contratante/.test(l.tipo ?? "")) };
}

/** Gestor anexa o comprovante que chegou pelo WhatsApp (fica guardado no CRM). */
export async function anexarComprovante(_: { ok: boolean; mensagem: string } | null, dados: FormData): Promise<{ ok: boolean; mensagem: string }> {
  const perfil = await exigirModulo("reservas");
  const codigo = String(dados.get("codigo") ?? "");
  const arq = dados.get("arquivo");
  if (!CODIGO.test(codigo)) return { ok: false, mensagem: "Reserva inválida." };
  if (!(arq instanceof File) || !arq.size) return { ok: false, mensagem: "Escolha a foto ou o PDF do comprovante." };
  const ext = TIPOS_COMPROVANTE[arq.type];
  if (!ext) return { ok: false, mensagem: "Envie foto (JPG, PNG, WEBP) ou PDF." };
  if (arq.size > MAX_COMPROVANTE) return { ok: false, mensagem: "Arquivo grande demais (máximo 8 MB)." };
  const supabase = await createClient();
  const { data: vis } = await supabase.from("reservas").select("id").eq("codigo", codigo).limit(1);
  if (!vis?.length) return { ok: false, mensagem: "Reserva não encontrada." };
  const admin = createAdminClient();
  if (!admin) return { ok: false, mensagem: "Servidor sem configuração." };
  const parteTxt = String(dados.get("parte") ?? "");
  const r = await receberComprovante(admin, codigo, new Uint8Array(await arq.arrayBuffer()), arq.type, ext, perfil.nome, "crm", ehParte(parteTxt) ? parteTxt : undefined);
  revalidatePath(`/reservas/${codigo}`);
  revalidatePath("/reservas");
  revalidatePath("/clientes/[id]", "page");
  if (!r.ok) return { ok: false, mensagem: "Não foi possível guardar o comprovante." };
  return { ok: true, mensagem: `Comprovante do ${NOME_PARTE[r.parte]} guardado. Reserva: ${r.status}. O valor é conferido em instantes.` };
}

/** Gestor conferiu o Pix no Bradesco. */
export async function marcarPixConferido(codigo: string, conferido: boolean, parte: "sinal" | "restante" = "sinal"): Promise<void> {
  const perfil = await exigirModulo("reservas");
  if (perfil.papel === "vendedor" || !CODIGO.test(codigo)) return;
  const { admin, c } = await contratanteDe(codigo);
  const em = new Date().toISOString();
  if (c) await anotar(admin, c.id, parte === "restante"
    ? { _crm_restante_conferido: conferido, _crm_restante_conferido_por: perfil.nome, _crm_restante_conferido_em: em }
    : { _crm_pix_conferido: conferido, _crm_pix_conferido_por: perfil.nome, _crm_pix_conferido_em: em });
  revalidatePath(`/reservas/${codigo}`);
}

/** Pedir ou não a autorização de um menor (sim, não ou automático pela regra). */
export async function escolherAutorizacao(codigo: string, ordem: number, escolha: "sim" | "nao" | "auto"): Promise<void> {
  const perfil = await exigirModulo("reservas");
  if (perfil.papel === "vendedor" || !CODIGO.test(codigo)) return;
  const { admin, linhas } = await contratanteDe(codigo);
  const l = linhas.find((x) => x.ordem === ordem);
  if (!l) return;
  if (escolha === "auto") await anotar(admin, l.id, { _crm_autorizacao_por: perfil.nome }, ["_crm_autorizacao_exigir"]);
  else await anotar(admin, l.id, { _crm_autorizacao_exigir: escolha, _crm_autorizacao_por: perfil.nome });
  revalidatePath(`/reservas/${codigo}`);
}

export async function marcarAutorizacaoEntregue(codigo: string, ordem: number, entregue: boolean): Promise<void> {
  await exigirModulo("reservas");
  if (!CODIGO.test(codigo)) return;
  const { admin, linhas } = await contratanteDe(codigo);
  const l = linhas.find((x) => x.ordem === ordem);
  if (l) await anotar(admin, l.id, { _crm_autorizacao_entregue: entregue });
  revalidatePath(`/reservas/${codigo}`);
}

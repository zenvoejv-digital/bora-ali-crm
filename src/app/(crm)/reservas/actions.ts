"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { exigirModulo } from "@/lib/sessao";
import { STATUS_RESERVA, type StatusReserva } from "@/lib/reserva-site";
import { anotar, excluirReservaPerdida, linhasDaReserva, mudarStatus, novoPrazo, receberComprovante } from "@/lib/reserva-servidor";
import { MAX_COMPROVANTE, TIPOS_COMPROVANTE, ehParte, NOME_PARTE, tipoDoComprovante } from "@/lib/comprovante";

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
  if (arq.size > MAX_COMPROVANTE) return { ok: false, mensagem: "Arquivo grande demais (máximo 8 MB)." };
  const bytesArq = new Uint8Array(await arq.arrayBuffer());
  // JPG, JPEG, PNG ou PDF: o tipo vem do conteúdo (celular às vezes manda o tipo errado)
  const tipo = tipoDoComprovante(arq.type, bytesArq);
  const ext = TIPOS_COMPROVANTE[tipo];
  if (!ext) return { ok: false, mensagem: "Envie foto (JPG, JPEG, PNG) ou PDF." };
  const supabase = await createClient();
  const { data: vis } = await supabase.from("reservas").select("id").eq("codigo", codigo).limit(1);
  if (!vis?.length) return { ok: false, mensagem: "Reserva não encontrada." };
  const admin = createAdminClient();
  if (!admin) return { ok: false, mensagem: "Servidor sem configuração." };
  const parteTxt = String(dados.get("parte") ?? "");
  const r = await receberComprovante(admin, codigo, bytesArq, tipo, ext, perfil.nome, "crm", ehParte(parteTxt) ? parteTxt : undefined);
  revalidatePath(`/reservas/${codigo}`);
  revalidatePath("/reservas");
  revalidatePath("/clientes/[id]", "page");
  if (!r.ok) return { ok: false, mensagem: "Não foi possível guardar o comprovante." };
  if (!r.parte) return { ok: true, mensagem: `Comprovante guardado na reserva. ${r.leitura} A situação não mudou: escolha o que fazer.` };
  return { ok: true, mensagem: `Comprovante do ${NOME_PARTE[r.parte]} guardado na reserva. ${r.leitura} Situação: ${r.status}.` };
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

async function podeMexer(codigo: string) {
  const perfil = await exigirModulo("reservas");
  if (perfil.papel === "vendedor") return { erro: "Só admin ou gestor muda prazos e exclui reservas." } as const;
  if (!CODIGO.test(codigo)) return { erro: "Reserva inválida." } as const;
  const supabase = await createClient();
  const { data } = await supabase.from("reservas").select("id").eq("codigo", codigo).limit(1);
  if (!data?.length) return { erro: "Reserva não encontrada." } as const;
  const admin = createAdminClient();
  if (!admin) return { erro: "Servidor sem configuração." } as const;
  return { perfil, admin } as const;
}

function revalidarReserva(codigo: string) {
  revalidatePath("/reservas");
  revalidatePath(`/reservas/${codigo}`);
  revalidatePath("/clientes/[id]", "page");
  revalidatePath("/pacotes");
  revalidatePath("/", "layout");
}

/** Prazo vencido (ou perto de vencer): o gestor dá um novo prazo e a reserva volta a ficar em andamento. */
export async function darNovoPrazo(codigo: string, data: string): Promise<{ ok: boolean; mensagem: string }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { ok: false, mensagem: "Escolha a nova data." };
  const p = await podeMexer(codigo);
  if ("erro" in p) return { ok: false, mensagem: p.erro ?? "Erro." };
  const r = await novoPrazo(p.admin, codigo, data, p.perfil.nome);
  revalidarReserva(codigo);
  return r;
}

/** Reserva perdida: exclui do CRM (a planilha guarda como Cancelada). */
export async function marcarPerdida(codigo: string): Promise<{ ok: boolean; mensagem: string }> {
  const p = await podeMexer(codigo);
  if ("erro" in p) return { ok: false, mensagem: p.erro ?? "Erro." };
  const r = await excluirReservaPerdida(p.admin, codigo, p.perfil.nome);
  revalidarReserva(codigo);
  return r;
}

/** Gestor mandou o contrato pelo WhatsApp: guarda a hora (o botão fica travado por 2 horas, para não mandar duas vezes). */
export async function registrarEnvioContrato(codigo: string): Promise<{ ok: boolean; em?: string }> {
  await exigirModulo("reservas");
  if (!CODIGO.test(codigo)) return { ok: false };
  const supabase = await createClient();
  const { data } = await supabase.from("reservas").select("id").eq("codigo", codigo).limit(1);
  if (!data?.length) return { ok: false };
  const { admin, c } = await contratanteDe(codigo);
  if (!c) return { ok: false };
  const em = new Date().toISOString();
  await anotar(admin, c.id, { _crm_contrato_enviado_em: em });
  revalidatePath("/reservas");
  revalidatePath(`/reservas/${codigo}`);
  return { ok: true, em };
}

/**
 * Cobrança mandada pelo botão (restante, valor inteiro ou vencida): a reserva vai para a aba "A resolver"
 * até a situação mudar (comprovante lido, pago, cancelada) ou o gestor marcar como resolvida.
 */
export async function registrarCobranca(codigo: string, tipo: "restante" | "total" | "sinal" | "vencida"): Promise<{ ok: boolean }> {
  const perfil = await exigirModulo("reservas");
  if (!CODIGO.test(codigo) || !["restante", "total", "sinal", "vencida"].includes(tipo)) return { ok: false };
  const supabase = await createClient();
  const { data } = await supabase.from("reservas").select("id").eq("codigo", codigo).limit(1);
  if (!data?.length) return { ok: false };
  const { admin, c } = await contratanteDe(codigo);
  if (!c) return { ok: false };
  const anteriores = Array.isArray(c.dados?._crm_cobrancas) ? (c.dados._crm_cobrancas as unknown[]).slice(-19) : [];
  const nova = { em: new Date().toISOString(), tipo, status: c.status ?? "", por: perfil.nome };
  await anotar(admin, c.id, { _crm_cobranca: nova, _crm_cobrancas: [...anteriores, nova] });
  revalidatePath("/reservas");
  revalidatePath(`/reservas/${codigo}`);
  revalidatePath("/clientes/[id]", "page");
  return { ok: true };
}

/** Tira a reserva da aba "A resolver" (o histórico de cobranças continua guardado). */
export async function marcarCobrancaResolvida(codigo: string): Promise<{ ok: boolean }> {
  await exigirModulo("reservas");
  if (!CODIGO.test(codigo)) return { ok: false };
  const supabase = await createClient();
  const { data } = await supabase.from("reservas").select("id").eq("codigo", codigo).limit(1);
  if (!data?.length) return { ok: false };
  const { admin, c } = await contratanteDe(codigo);
  if (!c) return { ok: false };
  await anotar(admin, c.id, {}, ["_crm_cobranca"]);
  revalidatePath("/reservas");
  revalidatePath(`/reservas/${codigo}`);
  return { ok: true };
}

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { createAdminClient } from "@/lib/supabase/admin";
import { formatarCpf, soDigitos } from "@/lib/cpf";
import { semVaga, type LinhaAtiva } from "@/lib/sem-vaga";

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
export type RefazerInicial = { cartao: number; cliente: string; cpf: string; viagemId: string; codigo: string; outros: string[] };

/**
 * Códigos de reserva que estão em cartões do funil mas não existem mais (excluídas como perdidas) e cujo cliente
 * continua sem vaga: quem já tem outra reserva ativa na mesma viagem fica de fora.
 */
export async function codigosSemReserva(admin: Admin, cartoes: { codigo: string; clienteId: number | null }[]): Promise<Set<string>> {
  if (!cartoes.length) return new Set();
  const [ativas, excluidas] = await Promise.all([
    admin.from("reservas").select("codigo, cliente_id, viagem_id, status", { count: "exact" }),
    admin.from("reservas_excluidas").select("codigo, viagem:resumo->>viagem").order("excluida_em", { ascending: false }).limit(1000),
  ]);
  if (ativas.error || excluidas.error) return new Set();
  return semVaga(cartoes, (ativas.data ?? []) as LinhaAtiva[], (excluidas.data ?? []) as { codigo: string; viagem: string | null }[], (ativas.count ?? 0) <= (ativas.data ?? []).length);
}

type Cartao = { id: number; reserva_codigo: string; etapa_id: number; titulo: string; cliente_id: number | null; cliente: { nome: string; cpf: string | null } | null };

/** Cartão do funil cuja reserva foi excluída. `db` é o acesso de quem está logado: só vê os cartões que pode. */
async function cartaoSemReserva(db: SupabaseClient, admin: Admin, id: number): Promise<Cartao | null> {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const { data } = await db.from("negociacoes").select("id, reserva_codigo, etapa_id, titulo, cliente_id, cliente:clientes(nome, cpf)").eq("id", id).maybeSingle();
  const c = data as unknown as Cartao | null;
  if (!c?.reserva_codigo) return null;
  return (await codigosSemReserva(admin, [{ codigo: c.reserva_codigo, clienteId: c.cliente_id }])).size ? c : null;
}

/** Dados para abrir a Nova reserva já preenchida. */
export async function dadosParaRefazer(db: SupabaseClient, admin: Admin, id: number): Promise<RefazerInicial | null> {
  const c = await cartaoSemReserva(db, admin, id);
  if (!c) return null;
  const { data } = await admin.from("reservas_excluidas").select("resumo").eq("codigo", c.reserva_codigo).maybeSingle();
  const resumo = (data?.resumo ?? {}) as { viagem?: string | null; passageiros?: (string | null)[] };
  const cliente = c.cliente?.nome ?? "";
  const igual = (a: string) => a.trim().toLowerCase() === cliente.trim().toLowerCase();
  return {
    cartao: c.id, cliente, cpf: formatarCpf(c.cliente?.cpf ?? ""), viagemId: resumo.viagem ?? "", codigo: c.reserva_codigo,
    outros: (resumo.passageiros ?? []).map((p) => String(p ?? "").trim()).filter((p) => p && !igual(p)),
  };
}

/**
 * Liga o cartão antigo ao código novo antes de gravar a reserva: o banco reaproveita o cartão em vez de criar outro
 * (a venda não conta duas vezes). Devolve o que desfaz a troca se a reserva não for salva.
 */
export async function religarCartao(db: SupabaseClient, admin: Admin, id: number, codigoNovo: string, cpf: string, por: string): Promise<{ desfazer: () => Promise<void>; anotar: () => Promise<void> } | null> {
  const c = await cartaoSemReserva(db, admin, id);
  // trocaram a pessoa no formulário: é outra venda, ganha cartão próprio
  if (!c || !c.cliente?.cpf || soDigitos(c.cliente.cpf) !== soDigitos(cpf)) return null;
  const { data: etapa } = await admin.from("funil_etapas").select("id").eq("tipo", "aberta").order("ordem", { ascending: false }).limit(1).maybeSingle();
  const titulo = c.titulo.replace(c.reserva_codigo, codigoNovo);
  const { data: ok } = await admin.from("negociacoes")
    .update({ reserva_codigo: codigoNovo, titulo, ...(etapa ? { etapa_id: etapa.id } : {}) })
    .eq("id", c.id).eq("reserva_codigo", c.reserva_codigo).select("id");
  if (!ok?.length) return null;
  return {
    desfazer: async () => {
      // se a reserva chegou a ser gravada, o cartão fica com ela
      const { data: gravada } = await admin.from("reservas").select("id").eq("codigo", codigoNovo).limit(1);
      if (gravada?.length) return;
      await admin.from("negociacoes").update({ reserva_codigo: c.reserva_codigo, titulo: c.titulo, etapa_id: c.etapa_id }).eq("id", c.id).eq("reserva_codigo", codigoNovo);
    },
    anotar: async () => {
      await admin.from("negociacao_historico").insert({ negociacao_id: c.id, tipo: "nota", descricao: `Reserva refeita por ${por}: ${codigoNovo} no lugar da ${c.reserva_codigo}, que tinha sido excluída.` });
    },
  };
}

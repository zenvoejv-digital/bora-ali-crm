"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { exigirModulo } from "@/lib/sessao";
import { listaDeEmbarque } from "@/lib/embarque";
import { distribuir, lerLugares, type Lugares, type Onibus } from "@/lib/onibus";
import { buscarViagemAgenda } from "@/lib/viagens-servidor";
import { paraSite } from "@/lib/viagens";
import type { LinhaReserva } from "@/lib/contrato";

type Resposta = { ok: true; quantidade: Onibus; lugares: Lugares } | { ok: false; mensagem: string };
const erro = (mensagem: string): Resposta => ({ ok: false, mensagem });

/** 1 ônibus: lista normal. 2 ônibus: separa quem ainda não tem ônibus (46 lugares cada). A divisão fica guardada se voltar para 1. */
export async function definirOnibus(viagemId: string, quantidade: Onibus): Promise<Resposta> {
  const perfil = await exigirModulo("reservas");
  if (perfil.papel === "vendedor") return erro("Só a gestão muda os ônibus da viagem.");
  if (quantidade !== 1 && quantidade !== 2) return erro("Escolha 1 ou 2 ônibus.");
  const admin = createAdminClient();
  const v = await buscarViagemAgenda(viagemId);
  if (!admin || !v) return erro("Viagem não encontrada.");
  const { data: atual, error: e1 } = await admin.from("viagem_onibus").select("lugares").eq("viagem_id", viagemId).maybeSingle();
  if (e1) return erro("Não foi possível ler os ônibus agora.");
  let lugares = lerLugares(atual?.lugares);
  if (quantidade === 2) {
    const supabase = await createClient();
    const { data, error } = await supabase.from("reservas").select("codigo, ordem, status, tipo, nome, viagem_id, total_reserva, dados").eq("viagem_id", viagemId).order("codigo").order("ordem");
    if (error) return erro("Não foi possível ler os passageiros agora.");
    lugares = distribuir(listaDeEmbarque((data ?? []) as LinhaReserva[], paraSite(v)), lugares);
  }
  const { error } = await admin.from("viagem_onibus").upsert({ viagem_id: viagemId, quantidade, lugares, atualizado_em: new Date().toISOString() });
  if (error) return erro("Não foi possível salvar agora. Tente de novo.");
  revalidatePath(`/pacotes/${encodeURIComponent(viagemId)}/embarque`);
  return { ok: true, quantidade, lugares };
}

/** Muda passageiros de ônibus: { "BA-ABC123-1": 2, … }. */
export async function mudarDeOnibus(viagemId: string, mudancas: Lugares): Promise<Resposta> {
  await exigirModulo("reservas");
  const novos = lerLugares(mudancas);
  const chaves = Object.keys(novos);
  if (!chaves.length || chaves.length > 300 || chaves.length !== Object.keys(mudancas).length || chaves.some((c) => !/^BA-[A-Z0-9]{4,8}-\d{1,3}$/.test(c))) return erro("Dado inválido.");
  const admin = createAdminClient();
  if (!admin) return erro("Servidor sem configuração.");
  const { data, error: e1 } = await admin.from("viagem_onibus").select("quantidade, lugares").eq("viagem_id", viagemId).maybeSingle();
  if (e1 || data?.quantidade !== 2) return erro("Esta viagem está com 1 ônibus. Atualize a página.");
  const lugares: Lugares = { ...lerLugares(data.lugares), ...novos };
  const { error } = await admin.from("viagem_onibus").update({ lugares, atualizado_em: new Date().toISOString() }).eq("viagem_id", viagemId);
  if (error) return erro("Não foi possível salvar agora. Tente de novo.");
  revalidatePath(`/pacotes/${encodeURIComponent(viagemId)}/embarque`);
  return { ok: true, quantidade: 2, lugares };
}

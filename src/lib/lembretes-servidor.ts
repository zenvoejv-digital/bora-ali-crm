import "server-only";

import { createClient } from "@/lib/supabase/server";
import { classificar, DIAS_AVISO_QUITAR, type Lembrete, type Quitacao, type ResumoLembretes } from "@/lib/lembretes";
import { prazoDeQuitar } from "@/lib/reservas";

type ClienteSupa = Awaited<ReturnType<typeof createClient>>;
type LeitorReservas = Pick<ClienteSupa, "from">;

/** Reservas com sinal pago cujo prazo de quitar vence em até 5 dias (ou já venceu). */
export async function quitacoesProximas(db: LeitorReservas, agora = new Date()): Promise<Quitacao[]> {
  const { data } = await db.from("reservas").select("codigo, nome, destino, data_viagem, total_reserva, status, dados").eq("ordem", 1).eq("status", "Sinal pago").limit(500);
  const out: Quitacao[] = [];
  for (const r of (data ?? []) as { codigo: string; nome: string | null; destino: string | null; data_viagem: string | null; total_reserva: number | null; status: string; dados: Record<string, string> | null }[]) {
    const p = prazoDeQuitar(r.status, r.dados ?? {}, Number(r.total_reserva ?? 0), agora);
    if (p.diasParaQuitar === null || p.diasParaQuitar > DIAS_AVISO_QUITAR || p.restante <= 0) continue;
    out.push({ codigo: r.codigo, nome: r.nome ?? "", destino: r.destino ?? "", data: r.data_viagem ?? "", restante: p.restante, dias: p.diasParaQuitar, quitarAte: p.quitarAteData });
  }
  return out.sort((a, b) => a.dias - b.dias);
}

/**
 * Lembretes abertos até o fim de hoje. O RLS já filtra: vendedor vê os dele,
 * admin e gestor veem os da equipe toda.
 */
export async function carregarLembretes(userId: string): Promise<ResumoLembretes> {
  const agora = new Date();
  const fimDeHoje = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora)}T23:59:59-03:00`);
  const supabase = await createClient();
  const { data } = await supabase
    .from("agenda_itens")
    .select("id, titulo, quando, atendimento_id, responsavel_id, cliente:clientes ( nome ), responsavel:crm_usuarios!agenda_itens_responsavel_id_fkey ( nome )")
    .is("concluido_em", null)
    .lte("quando", fimDeHoje.toISOString())
    .order("quando")
    .limit(200);
  type Linha = {
    id: number;
    titulo: string;
    quando: string;
    atendimento_id: number | null;
    responsavel_id: string;
    cliente: { nome: string } | null;
    responsavel: { nome: string } | null;
  };
  const itens: Lembrete[] = ((data ?? []) as unknown as Linha[]).map((l) => ({
    id: l.id,
    titulo: l.titulo,
    quando: l.quando,
    atendimentoId: l.atendimento_id,
    cliente: l.cliente?.nome ?? null,
    responsavel: l.responsavel?.nome ?? null,
    meu: l.responsavel_id === userId,
  }));
  const resumo = classificar(itens, agora);
  // gestão (admin/gestor) também é avisada dos restantes a receber que vencem em até 5 dias
  const { data: eu } = await supabase.from("crm_usuarios").select("papel").eq("user_id", userId).maybeSingle();
  if (eu && eu.papel !== "vendedor") resumo.quitacoes = await quitacoesProximas(supabase, agora);
  return resumo;
}

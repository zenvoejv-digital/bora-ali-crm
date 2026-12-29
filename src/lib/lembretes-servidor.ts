import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getPerfil } from "@/lib/sessao";
import { classificar, DIAS_AVISO_QUITAR, type Lembrete, type Lotada, type Quitacao, type ResumoLembretes } from "@/lib/lembretes";
import { contarOcupadas, lerLinhasVaga, dataTextoAuto } from "@/lib/viagens";
import { prazoDeQuitar } from "@/lib/reservas";
import { formatoData } from "@/lib/intl";

type ClienteSupa = Awaited<ReturnType<typeof createClient>>;
type LeitorReservas = Pick<ClienteSupa, "from">;

/** Viagens ativas e futuras em que as reservas já ocupam todas as vagas. */
export async function viagensLotadas(db: LeitorReservas, agora = new Date()): Promise<Lotada[]> {
  const hoje = formatoData("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
  const [v, r] = await Promise.all([
    db.from("viagens").select("id, destino, data_ida, data_volta, data_texto, vagas").eq("ativo", true).not("vagas", "is", null).gte("data_ida", hoje).limit(500),
    lerLinhasVaga(
      (campos) => db.from("reservas").select(campos).not("viagem_id", "is", null).limit(20000),
      (campos) => db.from("viagens").select(campos).limit(2000),
    ),
  ]);
  const ocup = contarOcupadas(r);
  return ((v.data ?? []) as { id: string; destino: string; data_ida: string; data_volta: string | null; data_texto: string | null; vagas: number }[])
    .filter((x) => x.vagas > 0 && (ocup[x.id] ?? 0) >= x.vagas)
    .map((x) => ({ id: x.id, destino: x.destino, data: x.data_texto?.trim() || dataTextoAuto(x.data_ida, x.data_volta), vagas: x.vagas, ocupadas: ocup[x.id] ?? 0 }));
}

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
 * admin e gestor veem os da equipe toda. Memorizado: o menu e a página usam o mesmo resultado.
 */
export const carregarLembretes = cache(async (userId: string): Promise<ResumoLembretes> => {
  const agora = new Date();
  const fimDeHoje = new Date(`${formatoData("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora)}T23:59:59-03:00`);
  const supabase = await createClient();
  const eu = await getPerfil();
  const gestao = !!eu && eu.papel !== "vendedor";
  const [{ data }, quitacoes, lotadas] = await Promise.all([
    supabase
    .from("agenda_itens")
    .select("id, titulo, quando, atendimento_id, responsavel_id, cliente:clientes ( nome ), responsavel:crm_usuarios!agenda_itens_responsavel_id_fkey ( nome )")
    .is("concluido_em", null)
    .lte("quando", fimDeHoje.toISOString())
    .order("quando")
    .limit(200),
    // gestão (admin/gestor) também é avisada dos restantes a receber que vencem em até 5 dias
    gestao ? quitacoesProximas(supabase, agora) : undefined,
    gestao ? viagensLotadas(supabase, agora) : undefined,
  ]);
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
  if (quitacoes) resumo.quitacoes = quitacoes;
  if (lotadas) resumo.lotadas = lotadas;
  return resumo;
});

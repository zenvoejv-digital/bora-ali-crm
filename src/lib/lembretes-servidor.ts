import "server-only";

import { createClient } from "@/lib/supabase/server";
import { classificar, type Lembrete, type ResumoLembretes } from "@/lib/lembretes";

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
  return classificar(itens, agora);
}

import "server-only";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { contarOcupadas, type ViagemAgenda } from "@/lib/viagens";

const CAMPOS =
  "id, data_ida, data_volta, data_texto, dia, destino, categoria, valor, obs, selo, mes, cena, vagas, ativo, local, embarques, criancas_isenta_ate, criancas_faixas, criancas_aviso, fotos, descricao, inclusos, nao_inclusos, grupo_minimo, horario_saida, horario_retorno, curiosidades";

/** Para as telas do CRM (RLS: equipe logada). */
export async function listarViagensAgenda(): Promise<ViagemAgenda[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("viagens").select(CAMPOS).order("data_ida").limit(2000);
  if (error) throw new Error(`Erro ao carregar a agenda: ${error.message}`);
  return (data ?? []) as unknown as ViagemAgenda[];
}

export async function buscarViagemAgenda(id: string): Promise<ViagemAgenda | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("viagens").select(CAMPOS).eq("id", id).maybeSingle();
  return (data as unknown as ViagemAgenda) ?? null;
}

/** Lugares ocupados por viagem, a partir das reservas no banco. */
export async function ocupadasPorViagem(cliente?: ReturnType<typeof createAdminClient>): Promise<Record<string, number>> {
  const db = cliente ?? (await createClient());
  if (!db) return {};
  const { data } = await db.from("reservas").select("viagem_id, status").not("viagem_id", "is", null).limit(20000);
  return contarOcupadas((data ?? []) as { viagem_id: string | null; status: string | null }[]);
}

/** Para o site (sem login): só viagens ativas e futuras, com a chave secreta no servidor. */
export async function agendaPublica(hoje: string) {
  const admin = createAdminClient();
  if (!admin) return null;
  const [v, ocupadas] = await Promise.all([
    admin.from("viagens").select(CAMPOS).eq("ativo", true).gte("data_ida", addDias(hoje, -7)).order("data_ida").limit(500),
    ocupadasPorViagem(admin),
  ]);
  if (v.error) return null;
  const viagens = ((v.data ?? []) as unknown as ViagemAgenda[]).filter((x) => (x.data_volta ?? x.data_ida) >= hoje);
  return { viagens, ocupadas };
}

function addDias(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

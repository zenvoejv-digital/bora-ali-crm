"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { exigirModulo } from "@/lib/sessao";

const moverSchema = z.object({
  negociacaoId: z.number().int().positive(),
  etapaId: z.number().int().positive().max(32767),
});

export type ResultadoMover = { ok: true } | { ok: false; erro: string };

export async function moverNegociacao(entrada: { negociacaoId: number; etapaId: number }): Promise<ResultadoMover> {
  await exigirModulo("funil");
  const r = moverSchema.safeParse(entrada);
  if (!r.success) return { ok: false, erro: "Dados inválidos." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("negociacoes")
    .update({ etapa_id: r.data.etapaId })
    .eq("id", r.data.negociacaoId)
    .select("id");

  if (error) return { ok: false, erro: "Não foi possível mover. Tente de novo." };
  // RLS: 0 linhas = sem permissão (ex.: vendedor tentando mover negociação de outra pessoa)
  if (!data || data.length === 0) return { ok: false, erro: "Você não tem permissão para mover esta negociação." };

  revalidatePath("/funil");
  revalidatePath("/leads");
  revalidatePath("/");
  return { ok: true };
}

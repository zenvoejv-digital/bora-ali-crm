"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { exigirModulo } from "@/lib/sessao";
import type { EstadoAcao } from "@/components/form-acao";
import { normalizarNome } from "@/lib/duplicados";

function atualizar() {
  // "layout" também atualiza o sino e os números do menu em todas as páginas.
  revalidatePath("/", "layout");
}

const itemSchema = z.object({
  titulo: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().min(2, "Escreva o lembrete.").max(150)),
  descricao: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().max(2000)).transform((v) => v || null),
  dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Escolha o dia."),
  hora: z.string().regex(/^\d{2}:\d{2}$/).optional().or(z.literal("")),
  cliente_id: z.string().optional().transform((v) => (v && /^\d+$/.test(v) ? Number(v) : null)),
  responsavel_id: z.string().uuid().optional().or(z.literal("")),
});

export async function criarItem(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const perfil = await exigirModulo("agenda");
  const r = itemSchema.safeParse(Object.fromEntries(dados));
  if (!r.success) return { ok: false, mensagem: r.error.issues[0]?.message ?? "Confira os dados." };
  const { dia, hora, responsavel_id, ...resto } = r.data;
  // Vendedor só cria lembrete para si; gestor/admin pode escolher a pessoa (o banco confere).
  const responsavel = perfil.papel === "vendedor" || !responsavel_id ? perfil.userId : responsavel_id;
  const supabase = await createClient();
  const { data: doDia } = await supabase
    .from("agenda_itens")
    .select("titulo, cliente_id")
    .eq("responsavel_id", responsavel)
    .is("concluido_em", null)
    .gte("quando", `${dia}T00:00:00-03:00`)
    .lte("quando", `${dia}T23:59:59-03:00`);
  const repetido = (doDia ?? []).some((i) => normalizarNome(i.titulo) === normalizarNome(resto.titulo) && (i.cliente_id ?? null) === resto.cliente_id);
  if (repetido) return { ok: false, mensagem: "Esse lembrete já está na agenda desse dia (ainda aberto)." };
  const { error } = await supabase.from("agenda_itens").insert({
    ...resto,
    quando: `${dia}T${hora || "09:00"}:00-03:00`,
    responsavel_id: responsavel,
  });
  if (error) return { ok: false, mensagem: "Não foi possível salvar o lembrete." };
  atualizar();
  return { ok: true, mensagem: "Lembrete criado." };
}

export async function concluirItem(dados: FormData): Promise<void> {
  await exigirModulo("agenda");
  const id = Number(dados.get("id"));
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("agenda_itens").update({ concluido_em: new Date().toISOString() }).eq("id", id);
  atualizar();
}

export async function reabrirItem(dados: FormData): Promise<void> {
  await exigirModulo("agenda");
  const id = Number(dados.get("id"));
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("agenda_itens").update({ concluido_em: null }).eq("id", id);
  atualizar();
}

export async function apagarItem(dados: FormData): Promise<void> {
  await exigirModulo("agenda");
  const id = Number(dados.get("id"));
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("agenda_itens").delete().eq("id", id);
  atualizar();
}

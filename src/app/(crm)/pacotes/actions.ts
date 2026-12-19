"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { normalizarEmbarques } from "@/lib/embarques";
import { createClient } from "@/lib/supabase/server";
import { exigirModulo } from "@/lib/sessao";
import type { EstadoAcao } from "@/components/form-acao";
import { destinoComparavel } from "@/lib/duplicados";
import { CATEGORIAS, deViagemDaPlanilha, idSugerido, lerFaixas, slugTexto, type ViagemSite } from "@/lib/viagens";

async function exigirGestao() {
  const perfil = await exigirModulo("pacotes");
  if (perfil.papel === "vendedor") throw new Error("Só admin ou gestor muda a agenda.");
  return perfil;
}

function atualizar(id?: string) {
  revalidatePath("/pacotes");
  if (id) revalidatePath(`/pacotes/${encodeURIComponent(id)}`);
  revalidatePath("/clientes/campanhas");
}

const texto = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().max(max).optional()).transform((v) => (v ? v : null));
const inteiro = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(min).max(max).nullable());
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Escolha a data da viagem.");

const viagemSchema = z
  .object({
    id_original: z.string().optional(),
    id: z.string().optional(),
    destino: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().min(2, "Informe o destino.").max(120)),
    data_ida: data,
    data_volta: z.string().optional().transform((v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)),
    data_texto: texto(40),
    dia: texto(40),
    categoria: z.enum(CATEGORIAS),
    valor: z.preprocess((v) => Number(String(v ?? "").replace(/\./g, "").replace(",", ".")), z.number({ message: "Informe o preço." }).min(0).max(100000)),
    obs: texto(80),
    selo: texto(40),
    mes: texto(40),
    cena: texto(40),
    vagas: inteiro(1, 500),
    local: texto(120),
    // cada linha vira "Cidade · Ponto · Rua, número · horário" (igual a todas as viagens), venha como vier
    embarques: z.string().optional().transform((v) => normalizarEmbarques((v ?? "").split(/\n/).map((x) => x.trim()).filter(Boolean)).slice(0, 20)),
    criancas_isenta_ate: inteiro(0, 17),
    criancas_faixas_texto: z.string().max(1000).optional(),
    criancas_aviso: texto(300),
    fotos: z.string().optional().transform((v) => (v ?? "").split("\n").map((x) => x.trim()).filter((u) => /^https:\/\/\S+$/i.test(u)).slice(0, 5)),
    descricao: texto(4000),
    inclusos: texto(1000),
    nao_inclusos: texto(1000),
    grupo_minimo: inteiro(1, 500),
    horario_saida: texto(120),
    horario_retorno: texto(120),
    curiosidades: texto(2000),
    ativo: z.string().optional().transform((v) => v === "on"),
  })
  .refine((v) => !v.data_volta || v.data_volta >= v.data_ida, { message: "A volta não pode ser antes da ida.", path: ["data_volta"] });

export type ViagemParecida = { id: string; destino: string; data_ida: string; ativo: boolean };

async function buscarParecidas(supabase: Awaited<ReturnType<typeof createClient>>, destino: string, ida: string, exceto?: string): Promise<ViagemParecida[]> {
  const d = destinoComparavel(destino);
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(ida)) return [];
  const { data } = await supabase.from("viagens").select("id, destino, data_ida, ativo").eq("data_ida", ida).limit(50);
  return ((data ?? []) as ViagemParecida[]).filter((v) => v.id !== exceto && destinoComparavel(v.destino) === d);
}

/** Viagem já cadastrada com o mesmo destino e a mesma data de ida (para avisar antes de repetir). */
export async function viagensParecidas(destino: string, ida: string, exceto?: string): Promise<ViagemParecida[]> {
  await exigirModulo("pacotes");
  const supabase = await createClient();
  return buscarParecidas(supabase, String(destino).slice(0, 120), String(ida), exceto ? String(exceto) : undefined);
}

export async function salvarViagem(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const perfil = await exigirGestao();
  const r = viagemSchema.safeParse(Object.fromEntries(dados));
  if (!r.success) return { ok: false, mensagem: r.error.issues[0]?.message ?? "Confira os dados." };
  const { id_original, criancas_faixas_texto, ...v } = r.data;
  // Viagem já existente mantém o código como está (pode ter vindo da planilha com maiúscula/acento).
  const id = id_original ? id_original : slugTexto(v.id || idSugerido(v.destino, v.data_ida)).slice(0, 80);
  if (id.length < 2) return { ok: false, mensagem: "Código da viagem inválido." };
  const linha = { ...v, id, criancas_faixas: lerFaixas(criancas_faixas_texto ?? "", v.valor) };

  const supabase = await createClient();
  if (dados.get("confirmar_repetida") !== "1") {
    const repetidas = await buscarParecidas(supabase, v.destino, v.data_ida, id_original || undefined);
    if (repetidas.length) {
      return { ok: false, mensagem: `Já existe ${v.destino} nessa data (código ${repetidas.map((x) => x.id).join(", ")}). Se for mesmo outra viagem, marque "É outra viagem" e salve de novo.` };
    }
  }
  if (id_original) {
    if (id_original !== id) return { ok: false, mensagem: "O código de uma viagem já cadastrada não muda (ele liga as reservas)." };
    const { error } = await supabase.from("viagens").update(linha).eq("id", id_original);
    if (error) return { ok: false, mensagem: `Não foi possível salvar: ${error.message}` };
    atualizar(id);
    return { ok: true, mensagem: "Viagem salva. O site mostra a mudança em até 1 minuto." };
  }
  const { error } = await supabase.from("viagens").insert({ ...linha, criado_por: perfil.userId });
  if (error) {
    if (error.code === "23505") return { ok: false, mensagem: `Já existe uma viagem com o código "${id}". Mude o código ou a data.` };
    return { ok: false, mensagem: `Não foi possível salvar: ${error.message}` };
  }
  atualizar(id);
  redirect(`/pacotes/${encodeURIComponent(id)}?nova=1`);
}

/** Copia a viagem para outra data (mesmo preço, fotos, regras). */
export async function duplicarViagem(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const perfil = await exigirGestao();
  const origem = String(dados.get("id") ?? "");
  const ida = String(dados.get("data_ida") ?? "");
  const volta = String(dados.get("data_volta") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ida)) return { ok: false, mensagem: "Escolha a nova data." };
  const supabase = await createClient();
  const { data: v } = await supabase.from("viagens").select("*").eq("id", origem).maybeSingle();
  if (!v) return { ok: false, mensagem: "Viagem não encontrada." };
  const duracao = v.data_volta ? Math.round((Date.parse(v.data_volta) - Date.parse(v.data_ida)) / 86400000) : 0;
  let novaVolta: string | null = /^\d{4}-\d{2}-\d{2}$/.test(volta) ? volta : null;
  if (!novaVolta && duracao > 0) {
    const d = new Date(`${ida}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + duracao);
    novaVolta = d.toISOString().slice(0, 10);
  }
  const repetidas = await buscarParecidas(supabase, v.destino, ida);
  if (repetidas.length) return { ok: false, mensagem: `Já existe ${v.destino} nessa data (código ${repetidas.map((x) => x.id).join(", ")}).` };
  const id = idSugerido(v.destino, ida);
  const { criado_em: _c, atualizado_em: _a, ...resto } = v;
  void _c;
  void _a;
  const { error } = await supabase
    .from("viagens")
    .insert({ ...resto, id, data_ida: ida, data_volta: novaVolta, data_texto: null, dia: null, mes: null, ativo: true, criado_por: perfil.userId });
  if (error) {
    if (error.code === "23505") return { ok: false, mensagem: `Já existe a viagem "${id}" nessa data.` };
    return { ok: false, mensagem: `Não foi possível duplicar: ${error.message}` };
  }
  atualizar(id);
  redirect(`/pacotes/${encodeURIComponent(id)}?nova=1`);
}

export async function alternarAtivo(dados: FormData): Promise<void> {
  await exigirGestao();
  const id = String(dados.get("id") ?? "");
  const ativo = dados.get("ativo") === "1";
  const supabase = await createClient();
  await supabase.from("viagens").update({ ativo }).eq("id", id);
  atualizar(id);
}

/** Apaga só viagem sem nenhuma reserva (as com reserva são desativadas, para manter o histórico). */
export async function apagarViagem(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  await exigirGestao();
  const id = String(dados.get("id") ?? "");
  const supabase = await createClient();
  const { count } = await supabase.from("reservas").select("codigo", { count: "exact", head: true }).eq("viagem_id", id);
  if (count) return { ok: false, mensagem: `Esta viagem tem ${count} passageiro(s) reservado(s). Desative em vez de apagar.` };
  const { error } = await supabase.from("viagens").delete().eq("id", id);
  if (error) return { ok: false, mensagem: `Não foi possível apagar: ${error.message}` };
  atualizar();
  redirect("/pacotes?apagada=1");
}

/** Traz a agenda atual da planilha (uma vez). Não muda viagens que já existem no CRM. */
export async function importarDaPlanilha(_: EstadoAcao, _dados?: FormData): Promise<EstadoAcao> {
  void _dados;
  const perfil = await exigirGestao();
  const url =
    (process.env.AGENDA_PLANILHA_URL ?? "https://script.google.com/macros/s/AKfycbxc8vTkj2fgipQoBu_R_DjonauV-8KmSXYLSwz6M9lfm1_3h4QNbC7-02L4H7DovIWM7A/exec") +
    "?acao=agenda";
  let lista: ViagemSite[] = [];
  try {
    const r = await fetch(url, { cache: "no-store", redirect: "follow" });
    const d = (await r.json()) as { ok?: boolean; viagens?: ViagemSite[] };
    if (!d?.ok || !Array.isArray(d.viagens)) return { ok: false, mensagem: "A planilha não respondeu. Tente de novo em 1 minuto." };
    lista = d.viagens;
  } catch {
    return { ok: false, mensagem: "Não consegui ler a planilha. Tente de novo em 1 minuto." };
  }
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const linhas = lista
    .map((v) => deViagemDaPlanilha(v, hoje))
    .filter((v): v is NonNullable<typeof v> => !!v)
    .map((v) => ({ ...v, ativo: true, criado_por: perfil.userId }));
  if (!linhas.length) return { ok: false, mensagem: "A planilha não tem viagens futuras para trazer." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("viagens").upsert(linhas, { onConflict: "id", ignoreDuplicates: true }).select("id");
  if (error) return { ok: false, mensagem: `Não foi possível importar: ${error.message}` };
  atualizar();
  const novas = data?.length ?? 0;
  return { ok: true, mensagem: `${novas} viagem(ns) trazida(s) da planilha${linhas.length - novas ? `; ${linhas.length - novas} já estavam no CRM` : ""}.` };
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { exigirModulo, exigirPerfil } from "@/lib/sessao";
import type { EstadoAcao } from "@/components/form-acao";

const texto = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().max(max)).transform((v) => (v ? v : null));

function cpfValido(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const dv = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(cpf[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(cpf[9]) && dv(10) === Number(cpf[10]);
}

const dataISO = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .or(z.literal(""))
  .transform((v) => (v ? v : null));

const valor = z
  .string()
  .optional()
  .transform((v) => {
    if (!v) return null;
    const n = Number(v.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
  });

const clienteSchema = z.object({
  nome: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().min(3, "Informe o nome completo.").max(150)),
  cpf: z.string().optional().transform((v) => (v ?? "").replace(/\D/g, "") || null),
  nascimento: dataISO,
  telefone: texto(30),
  email: texto(150),
  cidade: texto(100),
  observacoes: texto(2000),
  aceita_novidades: z.string().optional().transform((v) => v === "on"),
});

/** Novo cliente (ex.: cliente antigo da Bora Ali), com as viagens que já fez. */
export async function criarCliente(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const perfil = await exigirModulo("clientes");
  const r = clienteSchema.safeParse(Object.fromEntries(dados));
  if (!r.success) return { ok: false, mensagem: r.error.issues[0]?.message ?? "Confira os dados." };
  if (r.data.cpf && !cpfValido(r.data.cpf)) return { ok: false, mensagem: "CPF inválido. Confira ou deixe em branco." };

  const viagens: { destino: string; data_viagem: string | null; valor: number | null }[] = [];
  for (let i = 0; i < 8; i++) {
    const destino = String(dados.get(`v_destino_${i}`) ?? "").trim();
    if (!destino) continue;
    const data = dataISO.safeParse(String(dados.get(`v_data_${i}`) ?? ""));
    viagens.push({ destino: destino.slice(0, 150), data_viagem: data.success ? data.data : null, valor: valor.parse(String(dados.get(`v_valor_${i}`) ?? "")) });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clientes")
    .insert({ ...r.data, origem: "cadastro", criado_por: perfil.userId })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return { ok: false, mensagem: "Já existe um cliente com esse CPF. Procure pelo nome ou CPF na lista." };
    return { ok: false, mensagem: "Não foi possível salvar. Tente de novo." };
  }
  if (viagens.length) {
    const { error: ev } = await supabase.from("viagens_anteriores").insert(viagens.map((v) => ({ ...v, cliente_id: data.id })));
    if (ev) return { ok: false, mensagem: "Cliente salvo, mas as viagens não. Adicione na ficha do cliente." };
  }
  revalidatePath("/clientes");
  revalidatePath("/leads");
  redirect(`/clientes/${data.id}?novo=1`);
}

const viagemSchema = z.object({
  cliente_id: z.coerce.number().int().positive(),
  destino: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().min(2, "Informe o destino.").max(150)),
  data_viagem: dataISO,
  valor,
  observacoes: texto(500),
});

export async function adicionarViagemAntiga(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  await exigirModulo("clientes");
  const r = viagemSchema.safeParse(Object.fromEntries(dados));
  if (!r.success) return { ok: false, mensagem: r.error.issues[0]?.message ?? "Confira os dados." };
  const supabase = await createClient();
  const { error } = await supabase.from("viagens_anteriores").insert(r.data);
  if (error) return { ok: false, mensagem: "Não foi possível salvar a viagem." };
  revalidatePath(`/clientes/${r.data.cliente_id}`);
  revalidatePath("/clientes");
  return { ok: true, mensagem: "Viagem adicionada." };
}

export async function apagarViagemAntiga(dados: FormData): Promise<void> {
  await exigirModulo("clientes");
  const id = Number(dados.get("id"));
  const clienteId = Number(dados.get("cliente_id"));
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("viagens_anteriores").delete().eq("id", id);
  revalidatePath(`/clientes/${clienteId}`);
  revalidatePath("/clientes");
}

const edicaoSchema = clienteSchema.extend({ id: z.coerce.number().int().positive() });

export async function editarCliente(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  await exigirModulo("clientes");
  const r = edicaoSchema.safeParse(Object.fromEntries(dados));
  if (!r.success) return { ok: false, mensagem: r.error.issues[0]?.message ?? "Confira os dados." };
  if (r.data.cpf && !cpfValido(r.data.cpf)) return { ok: false, mensagem: "CPF inválido. Confira ou deixe em branco." };
  const { id, ...campos } = r.data;
  const supabase = await createClient();
  const { data, error } = await supabase.from("clientes").update(campos).eq("id", id).select("id");
  if (error) return { ok: false, mensagem: error.code === "23505" ? "Outro cliente já usa esse CPF." : "Não foi possível salvar." };
  if (!data?.length) return { ok: false, mensagem: "Você não tem permissão para editar este cliente." };
  revalidatePath(`/clientes/${id}`);
  revalidatePath("/clientes");
  return { ok: true, mensagem: "Dados salvos." };
}

// ---------- atendimentos ----------
const atendimentoSchema = z.object({
  cliente_id: z.coerce.number().int().positive(),
  negociacao_id: z.string().optional().transform((v) => (v && /^\d+$/.test(v) ? Number(v) : null)),
  canal: z.enum(["whatsapp", "ligacao", "presencial", "email", "instagram", "outro"]),
  resumo: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().min(2, "Escreva o que foi conversado.").max(4000)),
  proximo_passo: texto(500),
  retorno_em: dataISO,
});

/** Registra o contato e, se tiver data de retorno, já cria o lembrete na agenda de quem atendeu. */
export async function registrarAtendimento(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const perfil = await exigirPerfil();
  const r = atendimentoSchema.safeParse(Object.fromEntries(dados));
  if (!r.success) return { ok: false, mensagem: r.error.issues[0]?.message ?? "Confira os dados." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("atendimentos")
    .insert({ ...r.data, autor_id: perfil.userId })
    .select("id")
    .single();
  if (error) return { ok: false, mensagem: "Não foi possível registrar o atendimento." };
  if (r.data.retorno_em) {
    const { data: c } = await supabase.from("clientes").select("nome").eq("id", r.data.cliente_id).maybeSingle();
    await supabase.from("agenda_itens").insert({
      titulo: `Retornar para ${c?.nome ?? "cliente"}`.slice(0, 150),
      descricao: r.data.proximo_passo ?? r.data.resumo.slice(0, 500),
      quando: `${r.data.retorno_em}T09:00:00-03:00`,
      cliente_id: r.data.cliente_id,
      negociacao_id: r.data.negociacao_id,
      atendimento_id: data.id,
      responsavel_id: perfil.userId,
    });
  }
  revalidatePath(`/clientes/${r.data.cliente_id}`);
  revalidatePath("/atendimentos");
  revalidatePath("/agenda");
  return { ok: true, mensagem: r.data.retorno_em ? "Atendimento registrado e retorno colocado na agenda." : "Atendimento registrado." };
}

const envioSchema = z.object({
  clienteId: z.number().int().positive(),
  tipo: z.enum(["aniversario", "recomendacao"]),
  detalhe: z.string().trim().max(300).optional(),
});

/** Anota no histórico do cliente que um cartão/recomendação foi enviado pelo WhatsApp. */
export async function registrarEnvioWhatsApp(entrada: { clienteId: number; tipo: "aniversario" | "recomendacao"; detalhe?: string }): Promise<{ ok: boolean }> {
  const perfil = await exigirModulo("clientes");
  const r = envioSchema.safeParse(entrada);
  if (!r.success) return { ok: false };
  const resumo =
    r.data.tipo === "aniversario"
      ? "Cartão de aniversário enviado pelo WhatsApp."
      : `Recomendação de viagem enviada pelo WhatsApp${r.data.detalhe ? `: ${r.data.detalhe}` : ""}.`;
  const supabase = await createClient();
  const { error } = await supabase
    .from("atendimentos")
    .insert({ cliente_id: r.data.clienteId, canal: "whatsapp", resumo, autor_id: perfil.userId });
  if (error) return { ok: false };
  revalidatePath(`/clientes/${r.data.clienteId}`);
  revalidatePath("/atendimentos");
  return { ok: true };
}

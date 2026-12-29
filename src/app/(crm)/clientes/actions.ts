"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { repassarClienteParaReservas } from "@/lib/editar-reserva";
import { createAdminClient } from "@/lib/supabase/admin";
import { exigirModulo, exigirPerfil } from "@/lib/sessao";
import type { EstadoAcao } from "@/components/form-acao";
import { cpfValido, diagnosticoCpf } from "@/lib/cpf";
import { destinoComparavel, possiveisDuplicados, viagensRepetidasNaLista, type ClienteParaComparar } from "@/lib/duplicados";

const texto = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().max(max)).transform((v) => (v ? v : null));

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
export type ClienteSalvo = {
  id: number;
  nome: string;
  cpf: string | null;
  nascimento: string | null;
  telefone: string | null;
  viagens: number;
  salvoEm: string;
};

export type DuplicadoEncontrado = { id: number; nome: string; motivo: string; cpfFinal: string | null; nascimento: string | null };

export type EstadoCadastro = {
  ok: boolean;
  mensagem?: string;
  campo?: "cpf" | "nome";
  cliente?: ClienteSalvo;
  duplicados?: DuplicadoEncontrado[];
  /** Muda a cada resposta, para o formulário saber que é uma resposta nova. */
  n?: number;
} | null;

/** Procura clientes que parecem ser a mesma pessoa (mesmo CPF, ou mesmo nome com nascimento/telefone). */
async function buscarParecidos(
  supabase: Awaited<ReturnType<typeof createClient>>,
  novo: Omit<ClienteParaComparar, "id">,
): Promise<DuplicadoEncontrado[]> {
  const primeiro = novo.nome.trim().split(/\s+/)[0]?.replace(/[%,()*]/g, "") ?? "";
  const filtros = [primeiro.length >= 2 ? `nome.ilike.${primeiro}%` : null, novo.cpf ? `cpf.eq.${novo.cpf}` : null, novo.nascimento ? `nascimento.eq.${novo.nascimento}` : null].filter(Boolean);
  if (!filtros.length) return [];
  const { data } = await supabase.from("clientes").select("id, nome, cpf, nascimento, telefone").or(filtros.join(",")).limit(200);
  return possiveisDuplicados(novo, (data ?? []) as ClienteParaComparar[]).slice(0, 5).map(({ cliente, motivo }) => ({
    id: cliente.id,
    nome: cliente.nome,
    motivo,
    cpfFinal: cliente.cpf ? cliente.cpf.slice(-2) : null,
    nascimento: cliente.nascimento,
  }));
}

/** Campo de busca de cliente: o CPF completo identifica a pessoa sem mandar os CPFs de todos para o navegador. */
export async function idDoClientePorCpf(cpf: string): Promise<number | null> {
  await exigirPerfil();
  if (!cpfValido(cpf)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("clientes").select("id").eq("cpf", cpf.replace(/\D/g, "")).order("criado_em").limit(1);
  if (error) throw new Error("Não foi possível procurar o CPF.");
  return (data?.[0]?.id as number | undefined) ?? null;
}

export type ClienteMesmaData = { id: number; nome: string; cpfFinal: string | null; telefone: string | null; cidade: string | null; viagens: number };

/** Quem já está cadastrado com esta data de nascimento (para achar o cliente antes de cadastrar de novo). */
export async function clientesPorNascimento(nascimento: string): Promise<ClienteMesmaData[]> {
  await exigirModulo("clientes");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nascimento)) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("clientes")
    .select("id, nome, cpf, telefone, cidade, viagens_anteriores(count)")
    .eq("nascimento", nascimento)
    .order("nome")
    .limit(30);
  return (data ?? []).map((c) => ({
    id: c.id as number,
    nome: c.nome as string,
    cpfFinal: c.cpf ? String(c.cpf).slice(-2) : null,
    telefone: (c.telefone as string | null) ?? null,
    cidade: (c.cidade as string | null) ?? null,
    viagens: Number((c.viagens_anteriores as unknown as { count: number }[] | null)?.[0]?.count ?? 0),
  }));
}

/** Conferência enquanto digita (ao sair do campo): já existe alguém assim? */
export async function verificarCliente(dados: { nome: string; cpf: string; nascimento: string; telefone: string }): Promise<DuplicadoEncontrado[]> {
  await exigirModulo("clientes");
  const cpf = dados.cpf.replace(/\D/g, "");
  if (dados.nome.trim().length < 3 && cpf.length !== 11) return [];
  const supabase = await createClient();
  return buscarParecidos(supabase, {
    nome: dados.nome.slice(0, 150),
    cpf: cpf.length === 11 ? cpf : null,
    nascimento: /^\d{4}-\d{2}-\d{2}$/.test(dados.nascimento) ? dados.nascimento : null,
    telefone: dados.telefone.slice(0, 30) || null,
  });
}

export async function criarCliente(_: EstadoCadastro, dados: FormData): Promise<EstadoCadastro> {
  const n = Date.now();
  const perfil = await exigirModulo("clientes");
  const r = clienteSchema.safeParse(Object.fromEntries(dados));
  if (!r.success) return { ok: false, n, mensagem: r.error.issues[0]?.message ?? "Confira os dados.", campo: "nome" };
  if (r.data.cpf && !cpfValido(r.data.cpf)) {
    return { ok: false, n, campo: "cpf", mensagem: `${diagnosticoCpf(r.data.cpf).mensagem} Corrija o CPF ou apague o campo para salvar sem ele.` };
  }

  const viagens: { destino: string; data_viagem: string | null; valor: number | null }[] = [];
  for (let i = 0; i < 8; i++) {
    const destino = String(dados.get(`v_destino_${i}`) ?? "").trim();
    if (!destino) continue;
    const data = dataISO.safeParse(String(dados.get(`v_data_${i}`) ?? ""));
    viagens.push({ destino: destino.slice(0, 150), data_viagem: data.success ? data.data : null, valor: valor.parse(String(dados.get(`v_valor_${i}`) ?? "")) });
  }

  const repetidasNaLista = viagensRepetidasNaLista(viagens.map((v) => ({ destino: v.destino, data: v.data_viagem })));
  if (repetidasNaLista.length) {
    const v = viagens[repetidasNaLista[0]];
    return { ok: false, n, mensagem: `A viagem "${v.destino}"${v.data_viagem ? ` de ${v.data_viagem.split("-").reverse().join("/")}` : ""} foi colocada duas vezes. Apague a repetida.` };
  }

  const supabase = await createClient();
  if (dados.get("confirmar_duplicado") !== "1") {
    const parecidos = await buscarParecidos(supabase, r.data);
    if (parecidos.length) {
      return {
        ok: false,
        n,
        duplicados: parecidos,
        mensagem: "Parece que esta pessoa já está cadastrada. Confira antes de salvar de novo.",
      };
    }
  }

  const { data, error } = await supabase
    .from("clientes")
    .insert({ ...r.data, origem: "cadastro", criado_por: perfil.userId })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return { ok: false, n, campo: "cpf", mensagem: "Já existe um cliente com esse CPF. Procure pelo nome ou CPF na lista." };
    return { ok: false, n, mensagem: "Não foi possível salvar. Tente de novo." };
  }
  let mensagem = "Cliente salvo.";
  if (viagens.length) {
    const { error: ev } = await supabase.from("viagens_anteriores").insert(viagens.map((v) => ({ ...v, cliente_id: data.id })));
    if (ev) mensagem = "Cliente salvo, mas as viagens não. Adicione na ficha do cliente.";
  }
  revalidatePath("/clientes");
  revalidatePath("/leads");
  if (dados.get("depois") === "ficha") redirect(`/clientes/${data.id}?novo=1`);
  return {
    ok: true,
    n,
    mensagem,
    cliente: {
      id: data.id,
      nome: r.data.nome,
      cpf: r.data.cpf,
      nascimento: r.data.nascimento,
      telefone: r.data.telefone,
      viagens: viagens.length,
      salvoEm: new Date(n).toISOString(),
    },
  };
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
  const { data: ja } = await supabase.from("viagens_anteriores").select("destino, data_viagem").eq("cliente_id", r.data.cliente_id);
  const repetida = (ja ?? []).find((v) => destinoComparavel(v.destino) === destinoComparavel(r.data.destino) && (v.data_viagem ?? null) === (r.data.data_viagem ?? null));
  if (repetida) return { ok: false, mensagem: `Essa viagem já está na ficha (${repetida.destino}${repetida.data_viagem ? `, ${repetida.data_viagem.split("-").reverse().join("/")}` : ""}).` };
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

export type FichaParaEditar = {
  id: number;
  nome: string;
  cpf: string | null;
  nascimento: string | null;
  telefone: string | null;
  email: string | null;
  cidade: string | null;
  observacoes: string | null;
  aceita_novidades: boolean;
  origem: string | null;
};

/** Dados da ficha para editar direto na tela de cadastro. */
export async function fichaParaEditar(id: number): Promise<FichaParaEditar | null> {
  await exigirModulo("clientes");
  if (!Number.isInteger(id) || id <= 0) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("clientes")
    .select("id, nome, cpf, nascimento, telefone, email, cidade, observacoes, aceita_novidades, origem")
    .eq("id", id)
    .maybeSingle();
  return (data as FichaParaEditar | null) ?? null;
}

const edicaoSchema = clienteSchema.extend({ id: z.coerce.number().int().positive() });

export async function editarCliente(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  await exigirModulo("clientes");
  const r = edicaoSchema.safeParse(Object.fromEntries(dados));
  if (!r.success) return { ok: false, mensagem: r.error.issues[0]?.message ?? "Confira os dados." };
  if (r.data.cpf && !cpfValido(r.data.cpf)) return { ok: false, mensagem: `${diagnosticoCpf(r.data.cpf).mensagem} Corrija o CPF ou apague o campo.` };
  const { id, ...campos } = r.data;
  const supabase = await createClient();
  const { data, error } = await supabase.from("clientes").update(campos).eq("id", id).select("id");
  if (error) return { ok: false, mensagem: error.code === "23505" ? "Outro cliente já usa esse CPF." : "Não foi possível salvar." };
  if (!data?.length) return { ok: false, mensagem: "Você não tem permissão para editar este cliente." };
  // as reservas dele (WhatsApp, contrato, mensagens) passam a usar os dados novos
  let reservas = 0;
  const admin = createAdminClient();
  if (admin) reservas = await repassarClienteParaReservas(admin, id, campos).catch(() => 0);
  revalidatePath(`/clientes/${id}`);
  revalidatePath("/clientes");
  revalidatePath("/reservas");
  return { ok: true, mensagem: reservas ? "Dados salvos e atualizados também nas reservas (WhatsApp e contrato)." : "Dados salvos." };
}

// ---------- atendimentos ----------
const atendimentoSchema = z.object({
  cliente_id: z.coerce.number({ message: "Escolha o cliente na lista." }).int().positive("Escolha o cliente na lista."),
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

/** Junta grupos de clientes repetidos: fica o cadastro mais antigo, os outros são apagados (dados passam para o mantido). */
export async function juntarRepetidos(grupos: number[][]): Promise<{ ok: boolean; mensagem: string }> {
  const perfil = await exigirModulo("clientes");
  if (!["admin", "gestor"].includes(perfil.papel)) return { ok: false, mensagem: "Só admin ou gestor pode juntar cadastros." };
  const validos = grupos.filter((g) => Array.isArray(g) && g.length >= 2 && g.every((id) => Number.isInteger(id) && id > 0)).slice(0, 200);
  if (!validos.length) return { ok: false, mensagem: "Nenhum grupo para juntar." };
  const supabase = await createClient();
  let apagados = 0;
  for (const g of validos) {
    const { error } = await supabase.rpc("juntar_clientes_repetidos", { p_ids: g });
    if (error) return { ok: false, mensagem: `Parei no meio: ${apagados} repetido(s) apagado(s). Erro: ${error.message}` };
    apagados += g.length - 1;
  }
  revalidatePath("/clientes");
  revalidatePath("/clientes/novo");
  revalidatePath("/leads");
  return { ok: true, mensagem: `${apagados} cadastro(s) repetido(s) apagado(s). Ficou o mais antigo de cada pessoa.` };
}

/** "Juntar com…" na ficha: junta dois cadastros e diz qual ficou (sempre o mais antigo). */
export async function juntarCom(atual: number, outro: number): Promise<{ ok: boolean; mensagem: string; manteve?: number }> {
  const perfil = await exigirModulo("clientes");
  if (!["admin", "gestor"].includes(perfil.papel)) return { ok: false, mensagem: "Só admin ou gestor pode juntar cadastros." };
  if (!Number.isInteger(atual) || !Number.isInteger(outro) || atual <= 0 || outro <= 0 || atual === outro) {
    return { ok: false, mensagem: "Escolha outro cliente." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("juntar_clientes_repetidos", { p_ids: [atual, outro] });
  if (error) return { ok: false, mensagem: `Não consegui juntar: ${error.message}` };
  revalidatePath("/clientes");
  revalidatePath("/clientes/novo");
  revalidatePath("/leads");
  return { ok: true, mensagem: "Cadastros juntados.", manteve: Number(data) };
}

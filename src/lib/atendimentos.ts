import "server-only";

import { createClient } from "@/lib/supabase/server";
import { formatoData } from "@/lib/intl";

export const CANAIS = ["whatsapp", "ligacao", "presencial", "email", "instagram", "outro"] as const;
export type Canal = (typeof CANAIS)[number];
export const NOME_CANAL: Record<Canal, string> = {
  whatsapp: "WhatsApp",
  ligacao: "Ligação",
  presencial: "Presencial",
  email: "E-mail",
  instagram: "Instagram",
  outro: "Outro",
};

export type Atendimento = {
  id: number;
  canal: Canal;
  resumo: string;
  proximo_passo: string | null;
  retorno_em: string | null;
  criado_em: string;
  autor_id: string;
  negociacao_id: number | null;
  cliente: { id: number; nome: string; telefone: string | null } | null;
  autor: { nome: string } | null;
};

const SELECT_ATENDIMENTO = `
  id, canal, resumo, proximo_passo, retorno_em, criado_em, autor_id, negociacao_id,
  cliente:clientes ( id, nome, telefone ),
  autor:crm_usuarios!atendimentos_autor_id_fkey ( nome )
`;

export async function listarAtendimentos(filtro?: { clienteId?: number; canal?: Canal; limite?: number }): Promise<Atendimento[]> {
  const supabase = await createClient();
  let q = supabase.from("atendimentos").select(SELECT_ATENDIMENTO).order("criado_em", { ascending: false });
  if (filtro?.clienteId) q = q.eq("cliente_id", filtro.clienteId);
  if (filtro?.canal) q = q.eq("canal", filtro.canal);
  const { data, error } = await q.limit(filtro?.limite ?? 300);
  if (error) throw new Error(`Erro ao carregar atendimentos: ${error.message}`);
  return (data ?? []) as unknown as Atendimento[];
}

export type ItemAgenda = {
  id: number;
  titulo: string;
  descricao: string | null;
  quando: string;
  concluido_em: string | null;
  responsavel_id: string;
  cliente: { id: number; nome: string; telefone: string | null } | null;
  responsavel: { nome: string } | null;
  /** lembrete criado sozinho pelo CRM (cobrar restante, decidir prazo, conferir comprovante) */
  chave: string | null;
};

const SELECT_AGENDA = `
  id, titulo, descricao, quando, concluido_em, responsavel_id, chave,
  cliente:clientes ( id, nome, telefone ),
  responsavel:crm_usuarios!agenda_itens_responsavel_id_fkey ( nome )
`;

export async function listarAgenda(filtro: { abertos: boolean; clienteId?: number; limite?: number }): Promise<ItemAgenda[]> {
  const supabase = await createClient();
  let q = supabase.from("agenda_itens").select(SELECT_AGENDA);
  q = filtro.abertos ? q.is("concluido_em", null).order("quando") : q.not("concluido_em", "is", null).order("concluido_em", { ascending: false });
  if (filtro.clienteId) q = q.eq("cliente_id", filtro.clienteId);
  const { data, error } = await q.limit(filtro.limite ?? 300);
  if (error) throw new Error(`Erro ao carregar a agenda: ${error.message}`);
  return (data ?? []) as unknown as ItemAgenda[];
}

/** Data de hoje em São Paulo, no formato AAAA-MM-DD. */
export function hojeSP(): string {
  return formatoData("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

export function diaSP(iso: string): string {
  return formatoData("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
}

export function formatarDiaHora(iso: string): string {
  return formatoData("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

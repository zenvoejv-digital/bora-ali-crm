import "server-only";

import { createClient } from "@/lib/supabase/server";

export type Etapa = {
  id: number;
  nome: string;
  ordem: number;
  cor: string;
  tipo: "aberta" | "ganho" | "perdido";
  sistema_chave: string | null;
};

export type Negociacao = {
  id: number;
  titulo: string;
  etapa_id: number;
  origem: string;
  destino: string | null;
  data_viagem: string | null;
  num_pessoas: number | null;
  valor_estimado: number | null;
  mensagem: string | null;
  reserva_codigo: string | null;
  criado_em: string;
  atualizado_em: string;
  cliente: { id: number; nome: string; telefone: string | null; cidade: string | null; email: string | null } | null;
  responsavel: { user_id: string; nome: string } | null;
};

export const NOME_ORIGEM: Record<string, string> = {
  site: "Site",
  manual: "Cadastro",
  whatsapp: "WhatsApp",
  indicacao: "Indicação",
  instagram: "Instagram",
  outro: "Outro",
};

const SELECT_NEGOCIACAO = `
  id, titulo, etapa_id, origem, destino, data_viagem, num_pessoas, valor_estimado, mensagem,
  reserva_codigo, criado_em, atualizado_em,
  cliente:clientes ( id, nome, telefone, cidade, email ),
  responsavel:crm_usuarios!negociacoes_responsavel_id_fkey ( user_id, nome )
`;

export async function listarEtapas(): Promise<Etapa[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("funil_etapas")
    .select("id, nome, ordem, cor, tipo, sistema_chave")
    .order("ordem");
  if (error) throw new Error(`Erro ao carregar etapas: ${error.message}`);
  return (data ?? []) as Etapa[];
}

export async function listarNegociacoes(filtro?: { etapaIds?: number[]; limite?: number }): Promise<Negociacao[]> {
  const supabase = await createClient();
  let q = supabase.from("negociacoes").select(SELECT_NEGOCIACAO).order("criado_em", { ascending: false });
  if (filtro?.etapaIds?.length) q = q.in("etapa_id", filtro.etapaIds);
  q = q.limit(filtro?.limite ?? 500);
  const { data, error } = await q;
  if (error) throw new Error(`Erro ao carregar negociações: ${error.message}`);
  return (data ?? []).map((n) => ({
    ...(n as unknown as Negociacao),
    valor_estimado: n.valor_estimado === null ? null : Number(n.valor_estimado),
  }));
}

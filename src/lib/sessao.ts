import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isPapel, podeAcessar, type ModuloId, type Papel } from "@/lib/permissoes";
import { normalizarMarca, type Marca } from "@/lib/marca";

export type Perfil = {
  userId: string;
  nome: string;
  email: string;
  papel: Papel;
};

/** Id de quem está logado. Conferir a assinatura do login custa processamento: uma vez só por requisição. */
const getUserId = cache(async (): Promise<string | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ?? null;
});

/** Usuário logado + perfil do CRM. Memorizado por requisição. */
export const getPerfil = cache(async (): Promise<Perfil | null> => {
  const userId = await getUserId();
  if (!userId) return null;
  const supabase = await createClient();

  const { data } = await supabase
    .from("crm_usuarios")
    .select("user_id, nome, email, papel, ativo")
    .eq("user_id", userId)
    .maybeSingle();

  if (!data || !data.ativo || !isPapel(data.papel)) return null;
  return { userId: data.user_id, nome: data.nome, email: data.email, papel: data.papel };
});

/** Exige login e cadastro ativo no CRM. Quem está logado mas sem cadastro vai para /sem-acesso. */
export async function exigirPerfil(): Promise<Perfil> {
  if (!(await getUserId())) redirect("/login");
  const perfil = await getPerfil();
  if (!perfil) redirect("/sem-acesso");
  return perfil;
}

/** Exige que o papel do usuário possa abrir o módulo. */
export async function exigirModulo(modulo: ModuloId): Promise<Perfil> {
  const perfil = await exigirPerfil();
  if (!podeAcessar(perfil.papel, modulo)) redirect("/?acesso=negado");
  return perfil;
}

export const getMarca = cache(async (): Promise<Marca> => {
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("crm_config")
      .select("nome_empresa, cor_primaria, cor_secundaria, logo_url")
      .eq("id", 1)
      .maybeSingle();
    return normalizarMarca(data);
  } catch {
    return normalizarMarca(null);
  }
});

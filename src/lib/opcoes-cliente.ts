import "server-only";

import { createClient } from "@/lib/supabase/server";
import type { OpcaoCliente } from "@/components/busca-cliente";

/** Lista leve de clientes para o campo de busca (sem CPF completo). */
export async function opcoesDeClientes(): Promise<OpcaoCliente[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("clientes").select("id, nome, cpf, telefone, cidade").order("nome").limit(5000);
  return (data ?? []).map((c) => ({
    id: c.id as number,
    nome: c.nome as string,
    cpfFinal: c.cpf ? String(c.cpf).slice(-2) : null,
    telefone: (c.telefone as string | null) ?? null,
    cidade: (c.cidade as string | null) ?? null,
  }));
}

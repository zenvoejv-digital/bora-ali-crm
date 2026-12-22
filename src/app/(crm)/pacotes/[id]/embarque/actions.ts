"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { exigirModulo } from "@/lib/sessao";
import { anotar } from "@/lib/reserva-servidor";
import { editarPassageiro, type Edicao } from "@/lib/editar-reserva";

const CAMPOS = { assento: "_crm_assento", obs: "_crm_obs_lista", nome: "Nome", cpf: "CPF", rg: "RG", nascimento: "Nascimento", telefone: "Telefone", embarque: "Embarque" } as const;
export type CampoLista = keyof typeof CAMPOS;

/** Edição direto na lista de passageiros: assento e observação só da lista; o resto corrige a reserva (WhatsApp, contrato). */
export async function salvarCampoLista(viagemId: string, codigo: string, ordem: number, campo: CampoLista, valor: string): Promise<{ ok: boolean; mensagem?: string }> {
  await exigirModulo("reservas");
  if (!/^BA-[A-Z0-9]{4,8}$/.test(codigo) || !Number.isInteger(ordem) || !(campo in CAMPOS)) return { ok: false, mensagem: "Dado inválido." };
  const v = String(valor ?? "").slice(0, campo === "obs" ? 300 : 150).trim();
  if (campo === "nome" && v.length < 2) return { ok: false, mensagem: "Informe o nome." };
  const supabase = await createClient();
  const { data } = await supabase.from("reservas").select("id").eq("codigo", codigo).eq("ordem", ordem).maybeSingle();
  if (!data) return { ok: false, mensagem: "Passageiro não encontrado." };
  const admin = createAdminClient();
  if (!admin) return { ok: false, mensagem: "Servidor sem configuração." };
  if (campo === "assento" || campo === "obs") {
    await anotar(admin, data.id, { [CAMPOS[campo]]: v });
  } else {
    const ed: Edicao = { [CAMPOS[campo]]: v } as Edicao;
    await editarPassageiro(admin, codigo, ordem, ed);
  }
  revalidatePath(`/pacotes/${encodeURIComponent(viagemId)}/embarque`);
  if (campo !== "assento" && campo !== "obs") revalidatePath(`/reservas/${codigo}`);
  return { ok: true };
}

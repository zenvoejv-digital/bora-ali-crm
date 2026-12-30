"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { exigirModulo } from "@/lib/sessao";
import { anotar } from "@/lib/reserva-servidor";
import { arrumarCampoLista } from "@/lib/embarque";
import { editarPassageiro, type Edicao } from "@/lib/editar-reserva";

const CAMPOS = { assento: "_crm_assento", nome: "Nome", cpf: "CPF", nascimento: "Nascimento", telefone: "Telefone", embarque: "Embarque" } as const;
export type CampoLista = keyof typeof CAMPOS;

/** Edição direto na lista de passageiros: assento é só da lista; o resto corrige a reserva (WhatsApp, contrato). */
export async function salvarCampoLista(viagemId: string, codigo: string, ordem: number, campo: CampoLista, valor: string): Promise<{ ok: boolean; mensagem?: string }> {
  await exigirModulo("reservas");
  if (!/^BA-[A-Z0-9]{4,8}$/.test(codigo) || !Number.isInteger(ordem) || !(campo in CAMPOS)) return { ok: false, mensagem: "Dado inválido." };
  const v = arrumarCampoLista(campo, valor);
  if (campo === "nome" && v.length < 2) return { ok: false, mensagem: "Informe o nome." };
  const supabase = await createClient();
  const { data } = await supabase.from("reservas").select("id").eq("codigo", codigo).eq("ordem", ordem).maybeSingle();
  if (!data) return { ok: false, mensagem: "Passageiro não encontrado." };
  const admin = createAdminClient();
  if (!admin) return { ok: false, mensagem: "Servidor sem configuração." };
  if (campo === "assento") {
    await anotar(admin, data.id, { [CAMPOS[campo]]: v });
  } else {
    const ed: Edicao = { [CAMPOS[campo]]: v } as Edicao;
    await editarPassageiro(admin, codigo, ordem, ed);
  }
  revalidatePath(`/pacotes/${encodeURIComponent(viagemId)}/embarque`);
  if (campo !== "assento") revalidatePath(`/reservas/${codigo}`);
  return { ok: true };
}

/** Marca (ou desmarca) o passageiro como monitor da viagem. Só anota na lista: não muda pagamento nem vaga. */
export async function marcarMonitor(viagemId: string, codigo: string, ordem: number, monitor: boolean): Promise<{ ok: boolean; mensagem?: string }> {
  const perfil = await exigirModulo("reservas");
  if (perfil.papel === "vendedor") return { ok: false, mensagem: "Só a gestão escolhe os monitores." };
  if (!/^BA-[A-Z0-9]{4,8}$/.test(codigo) || !Number.isInteger(ordem) || typeof monitor !== "boolean") return { ok: false, mensagem: "Dado inválido." };
  const supabase = await createClient();
  const { data } = await supabase.from("reservas").select("id").eq("codigo", codigo).eq("ordem", ordem).eq("viagem_id", viagemId).maybeSingle();
  const admin = createAdminClient();
  if (!data || !admin) return { ok: false, mensagem: "Passageiro não encontrado." };
  await anotar(admin, data.id, monitor ? { _crm_monitor: true } : {}, monitor ? [] : ["_crm_monitor"]);
  const { data: depois } = await admin.from("reservas").select("monitor:dados->_crm_monitor").eq("id", data.id).maybeSingle();
  if ((depois?.monitor === true) !== monitor) return { ok: false, mensagem: "Não foi possível salvar. Tente de novo." };
  revalidatePath(`/pacotes/${encodeURIComponent(viagemId)}/embarque`);
  return { ok: true };
}

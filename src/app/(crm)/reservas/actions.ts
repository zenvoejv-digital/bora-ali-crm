"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { exigirModulo } from "@/lib/sessao";
import { novoStatusDaLinha, STATUS_RESERVA, type StatusReserva } from "@/lib/reserva-site";
import { statusParaPlanilha } from "@/lib/planilha";

/**
 * Muda o status da reserva no CRM (todos os passageiros) e leva para a planilha, que confirma a reserva
 * para o cliente, calcula o prazo de quitação e atualiza os grupos. Se a planilha não responder,
 * o CRM tenta de novo a cada 5 minutos e a cópia da planilha não desfaz a mudança.
 */
export async function mudarStatusReserva(codigo: string, status: string): Promise<{ ok: boolean; mensagem: string }> {
  const perfil = await exigirModulo("reservas");
  if (perfil.papel === "vendedor") return { ok: false, mensagem: "Só admin ou gestor muda o status da reserva." };
  if (!/^BA-[A-Z0-9]{4,8}$/.test(codigo)) return { ok: false, mensagem: "Reserva inválida." };
  if (!(STATUS_RESERVA as readonly string[]).includes(status)) return { ok: false, mensagem: "Status inválido." };
  const novo = status as StatusReserva;

  // confere que a pessoa logada enxerga a reserva (RLS) antes de usar a chave do servidor
  const supabase = await createClient();
  const { data: linhas } = await supabase.from("reservas").select("id, status, tipo, dados").eq("codigo", codigo);
  if (!linhas?.length) return { ok: false, mensagem: "Reserva não encontrada." };

  const admin = createAdminClient();
  if (!admin) return { ok: false, mensagem: "Servidor sem configuração." };
  const agora = new Date().toISOString();
  for (const l of linhas) {
    const st = novoStatusDaLinha(l.status, l.tipo, novo);
    const dados = { ...((l.dados ?? {}) as Record<string, string>), Status: st, _crm_status_pendente: novo, _crm_status_em: agora, _crm_status_por: perfil.nome };
    const { error } = await admin.from("reservas").update({ status: st, dados }).eq("id", l.id);
    if (error) return { ok: false, mensagem: "Não foi possível salvar o status." };
  }
  revalidatePath("/reservas");
  revalidatePath("/clientes/[id]", "page");
  revalidatePath("/pacotes");

  // a planilha leva ~20 s (confirmação, quitação, grupos): vai depois da resposta, sem prender a tela.
  // Se falhar, o reenvio de 5 em 5 minutos leva de novo.
  after(async () => {
    const p = await statusParaPlanilha(codigo, novo, 25_000);
    if (!p.ok) return;
    for (const l of linhas) {
      const { data: atual } = await admin.from("reservas").select("dados").eq("id", l.id).maybeSingle();
      const d = { ...((atual?.dados ?? {}) as Record<string, string>) };
      if (d._crm_status_pendente !== novo) continue; // mudou de novo nesse meio tempo
      delete d._crm_status_pendente;
      d._crm_status_ok = new Date().toISOString();
      await admin.from("reservas").update({ dados: d }).eq("id", l.id);
    }
  });
  return {
    ok: true,
    mensagem: novo === "Sinal pago" || novo === "Pago" ? "Status salvo. A planilha prepara a confirmação para o cliente em instantes." : "Status salvo.",
  };
}

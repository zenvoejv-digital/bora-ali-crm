"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { exigirModulo } from "@/lib/sessao";
import { anotar, linhasDaReserva } from "@/lib/reserva-servidor";
import { brl } from "@/lib/contrato";
import { lerValorDigitado } from "@/lib/valores-reserva";
import { dataValida, FORMAS, gerarParcelas, hojeSP, lerPagamentos, MAX_PARCELAS, type Forma, type Pagamento } from "@/lib/pagamentos";

type R = { ok: boolean; mensagem: string };

/** Lê a lista de pagamentos, deixa `mudar` alterar e grava. Só admin ou gestor. */
async function alterar(codigo: string, mudar: (l: Pagamento[], por: string) => { lista: Pagamento[]; mensagem: string } | { erro: string }): Promise<R> {
  const perfil = await exigirModulo("reservas");
  if (perfil.papel === "vendedor") return { ok: false, mensagem: "Só admin ou gestor registra pagamento." };
  if (!/^BA-[A-Z0-9]{4,8}$/.test(codigo)) return { ok: false, mensagem: "Reserva inválida." };
  const { data: vis } = await (await createClient()).from("reservas").select("id").eq("codigo", codigo).limit(1);
  const admin = createAdminClient();
  if (!vis?.length || !admin) return { ok: false, mensagem: "Reserva não encontrada." };
  const c = (await linhasDaReserva(admin, codigo)).find((l) => /^Contratante/.test(l.tipo ?? ""));
  if (!c) return { ok: false, mensagem: "Reserva sem contratante." };
  const r = mudar(lerPagamentos(c.dados), perfil.nome);
  if ("erro" in r) return { ok: false, mensagem: r.erro };
  await anotar(admin, c.id, { _crm_pagamentos: r.lista });
  // o anotar não avisa erro: confere se gravou
  const depois = (await linhasDaReserva(admin, codigo)).find((l) => l.id === c.id);
  if (JSON.stringify(lerPagamentos(depois?.dados).map((p) => [p.id, p.parcelas?.filter((x) => x.recebida).length])) !== JSON.stringify(r.lista.map((p) => [p.id, p.parcelas?.filter((x) => x.recebida).length])))
    return { ok: false, mensagem: "Não foi possível salvar. Tente de novo." };
  revalidatePath("/reservas");
  revalidatePath(`/reservas/${codigo}`);
  return { ok: true, mensagem: r.mensagem };
}

export async function registrarPagamento(codigo: string, e: { id: string; forma: string; valor: string; em: string; parcelas: number; primeira: string; comprovante?: string }): Promise<R> {
  const valor = lerValorDigitado(String(e.valor ?? ""));
  if (!valor) return { ok: false, mensagem: "Confira o valor (ex.: 300,00)." };
  if (!(FORMAS as readonly string[]).includes(e.forma)) return { ok: false, mensagem: "Escolha a forma de pagamento." };
  if (!dataValida(e.em) || e.em > hojeSP()) return { ok: false, mensagem: "Confira a data do pagamento." };
  if (!/^[\w-]{8,60}$/.test(e.id)) return { ok: false, mensagem: "Registro inválido." };
  const n = e.forma === "Cartão de crédito" ? Number(e.parcelas) : 1;
  if (!Number.isInteger(n) || n < 1 || n > MAX_PARCELAS) return { ok: false, mensagem: "Confira o número de parcelas." };
  if (n > 1 && (!dataValida(e.primeira) || e.primeira < e.em)) return { ok: false, mensagem: "Confira a data da primeira parcela." };
  if (valor * 100 < n) return { ok: false, mensagem: "Valor baixo demais para tantas parcelas." };
  return alterar(codigo, (lista, por) => {
    // o mesmo registro enviado duas vezes (toque duplo, internet ruim) não entra de novo
    if (lista.some((p) => p.id === e.id || (e.comprovante && p.comprovante === e.comprovante))) return { lista, mensagem: "Esse pagamento já estava registrado." };
    if (lista.length >= 40) return { erro: "Limite de pagamentos nesta reserva." };
    const novo: Pagamento = {
      id: e.id, forma: e.forma as Forma, valor, em: e.em, por,
      ...(n > 1 ? { parcelas: gerarParcelas(valor, n, e.primeira) } : {}),
      ...(e.comprovante ? { comprovante: String(e.comprovante).slice(0, 300) } : {}),
    };
    return { lista: [...lista, novo], mensagem: n > 1 ? `Registrado: ${brl(valor)} em ${n}x no cartão.` : `Registrado: ${brl(valor)} recebido.` };
  });
}

/** Marca (ou desmarca) a parcela como recebida; "todas" para quando o cartão caiu de uma vez. */
export async function marcarParcela(codigo: string, id: string, qual: number | "todas", recebida: boolean): Promise<R> {
  return alterar(codigo, (lista, por) => {
    const p = lista.find((x) => x.id === id);
    if (!p?.parcelas?.some((x) => qual === "todas" || x.n === qual)) return { erro: "Parcela não encontrada." };
    const hoje = hojeSP();
    return {
      lista: lista.map((x) => (x !== p ? x : {
        ...x,
        parcelas: x.parcelas!.map((k) => {
          if (qual !== "todas" && k.n !== qual) return k;
          if (recebida) return k.recebida ? k : { ...k, recebida: hoje, por };
          return { n: k.n, valor: k.valor, vence: k.vence };
        }),
      })),
      mensagem: qual === "todas" ? "Todas as parcelas marcadas como recebidas." : recebida ? `Parcela ${qual} recebida.` : `Parcela ${qual} voltou para "a receber".`,
    };
  });
}

export async function excluirPagamento(codigo: string, id: string): Promise<R> {
  return alterar(codigo, (lista) => ({ lista: lista.filter((p) => p.id !== id), mensagem: "Registro apagado." }));
}

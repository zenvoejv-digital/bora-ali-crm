import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

/** Endereço do app da planilha (Apps Script). Enquanto a etapa 3 não termina, ela gera link de pagamento, contrato e autorizações. */
export const PLANILHA_URL =
  process.env.AGENDA_PLANILHA_URL ??
  "https://script.google.com/macros/s/AKfycbxc8vTkj2fgipQoBu_R_DjonauV-8KmSXYLSwz6M9lfm1_3h4QNbC7-02L4H7DovIWM7A/exec";

export type RespostaPlanilha = { ok: boolean; codigo?: string; prazo?: string; link?: string; k?: string; repetida?: boolean; erro?: string };

async function postar(corpo: unknown, tempoMs: number): Promise<RespostaPlanilha> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), tempoMs);
  try {
    const r = await fetch(PLANILHA_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(corpo),
      redirect: "follow",
      signal: ctl.signal,
    });
    const txt = await r.text();
    try {
      return JSON.parse(txt) as RespostaPlanilha;
    } catch {
      return { ok: false, erro: `resposta inesperada (${r.status})` };
    }
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "sem resposta" };
  } finally {
    clearTimeout(t);
  }
}

/** Repassa a reserva para a planilha (o mesmo envio que o site fazia). Ela ignora código repetido. */
export function reservaParaPlanilha(payload: unknown, tempoMs = 25_000) {
  return postar(payload, tempoMs);
}

let tokenCache: { valor: string; em: number } | null = null;
async function tokenPlanilha(): Promise<string | null> {
  if (tokenCache && Date.now() - tokenCache.em < 10 * 60_000) return tokenCache.valor;
  const admin = createAdminClient();
  if (!admin) return null;
  const { data } = await admin.rpc("planilha_token");
  if (!data) return null;
  tokenCache = { valor: String(data), em: Date.now() };
  return tokenCache.valor;
}

/** Leva para a planilha o status mudado no CRM (ela confirma a reserva, prazo de quitação, grupos etc.). */
export async function statusParaPlanilha(codigo: string, status: string, tempoMs = 25_000): Promise<RespostaPlanilha> {
  const token = await tokenPlanilha();
  if (!token) return { ok: false, erro: "token da planilha não configurado" };
  return postar({ tipo: "crm", acao: "status", codigo, status, token }, tempoMs);
}

/** Prazo novo dado no CRM (sinal ou quitação) também na planilha (cópia de segurança). */
export async function prazoParaPlanilha(codigo: string, prazo: { sinal?: string; quitar?: string }, tempoMs = 25_000): Promise<RespostaPlanilha> {
  const token = await tokenPlanilha();
  if (!token) return { ok: false, erro: "token da planilha não configurado" };
  return postar({ tipo: "crm", acao: "prazo", codigo, ...prazo, token }, tempoMs);
}

/** Chaves dos links de contrato/comprovante que a planilha já mandou aos clientes (HMAC guardado lá). */
export async function chavesDaPlanilha(codigos: string[], tempoMs = 25_000): Promise<Record<string, string>> {
  const token = await tokenPlanilha();
  if (!token || !codigos.length) return {};
  const r = (await postar({ tipo: "crm", acao: "chaves", codigos: codigos.slice(0, 500), token }, tempoMs)) as RespostaPlanilha & { chaves?: Record<string, string> };
  return r.ok && r.chaves ? r.chaves : {};
}

/** Anota na planilha (cópia de segurança) o que aconteceu no CRM: contrato assinado, comprovante recebido. */
export async function anotarNaPlanilha(codigo: string, info: { contrato_em?: string; contrato_url?: string; comprovante_url?: string }, tempoMs = 25_000) {
  const token = await tokenPlanilha();
  if (!token) return { ok: false };
  return postar({ tipo: "crm", acao: "anotar", codigo, ...info, token }, tempoMs);
}

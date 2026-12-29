/**
 * Contrato da API pública de pedidos de orçamento (docs/api-captacao-leads.md).
 * Tudo aqui é independente do banco, para ser testado isoladamente.
 */
import { z } from "zod";
import { formatoData } from "@/lib/intl";

export const LIMITE_CORPO_BYTES = 20 * 1024;

/** Formulários costumam mandar "" em campos não preenchidos: tratamos como ausentes. */
const vazioParaIndefinido = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? undefined : v;

const textoOpcional = (max: number) =>
  z.preprocess(vazioParaIndefinido, z.string().trim().max(max).optional());

function dataValida(s: string) {
  const [a, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Hoje no fuso de São Paulo, AAAA-MM-DD. */
export function hojeSP(agora = new Date()): string {
  return formatoData("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

export const orcamentoSchema = z.object({
  nome: z.string().trim().min(2).max(120),
  telefone: z
    .string()
    .trim()
    .max(40)
    .transform((t) => t.replace(/\D/g, ""))
    .refine((d) => d.length >= 10 && d.length <= 13),
  email: z.preprocess(vazioParaIndefinido, z.email().max(255).toLowerCase().optional()),
  cidade: textoOpcional(100),
  destino: textoOpcional(150),
  data_viagem: z.preprocess(
    vazioParaIndefinido,
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine(dataValida)
      .refine((d) => d >= hojeSP(), "A data da viagem precisa ser de hoje em diante.")
      .optional(),
  ),
  // O contrato pede número; aceitamos também "4" vindo de formulários.
  num_pessoas: z.preprocess(
    (v) => (typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v) : vazioParaIndefinido(v)),
    z.number().int().min(1).max(999).optional(),
  ),
  mensagem: textoOpcional(2000),
  aceita_novidades: z.boolean().optional().default(false),
  website: z.unknown().optional(), // honeypot: avaliado à parte

  // Extras compatíveis (campos desconhecidos são ignorados pelo contrato original).
  utm_source: textoOpcional(150),
  utm_medium: textoOpcional(150),
  utm_campaign: textoOpcional(150),
  utm_term: textoOpcional(150),
  utm_content: textoOpcional(150),
  pagina: textoOpcional(500),
  consentimento_lgpd: z.boolean().optional(),
});

export type Orcamento = z.output<typeof orcamentoSchema>;

export type ResultadoValidacao =
  | { ok: true; spam: boolean; dados: Orcamento }
  | { ok: false; campos: string[] };

export function validarOrcamento(corpo: unknown): ResultadoValidacao {
  if (typeof corpo !== "object" || corpo === null || Array.isArray(corpo)) {
    return { ok: false, campos: ["nome", "telefone"] };
  }
  const honeypot = (corpo as Record<string, unknown>).website;
  const spam = honeypot !== undefined && honeypot !== null && String(honeypot).trim() !== "";

  const r = orcamentoSchema.safeParse(corpo);
  if (!r.success) {
    const campos = [...new Set(r.error.issues.map((i) => String(i.path[0])))];
    return { ok: false, campos };
  }
  return { ok: true, spam, dados: r.data };
}

// ---------------------------------------------------------------------------
// Respostas (mesmo formato do contrato)
// ---------------------------------------------------------------------------

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-api-key, Authorization",
  "Access-Control-Max-Age": "86400",
} as const;

export function responder(status: number, corpo: Record<string, unknown>, extra?: HeadersInit) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...CORS_HEADERS, ...extra },
  });
}

export const RESPOSTAS = {
  criado: () => responder(201, { ok: true }),
  jsonInvalido: () => responder(400, { ok: false, erro: "JSON inválido" }),
  naoAutorizado: () => responder(401, { ok: false, erro: "Não autorizado" }),
  grandeDemais: () => responder(413, { ok: false, erro: "Payload muito grande" }),
  dadosInvalidos: (campos: string[]) => responder(422, { ok: false, erro: "Dados inválidos", campos }),
  muitasTentativas: (seg: number) =>
    responder(429, { ok: false, erro: "Muitas tentativas" }, { "Retry-After": String(seg) }),
  erroInterno: () => responder(500, { ok: false, erro: "Erro ao registrar" }),
  naoConfigurado: () => responder(503, { ok: false, erro: "Integração não configurada" }),
};

/** Lê o corpo respeitando o limite de 20 KB e faz o parse do JSON. */
export async function lerCorpoJson(
  req: Request,
): Promise<{ ok: true; corpo: unknown } | { ok: false; resposta: Response }> {
  const declarado = Number(req.headers.get("content-length") ?? "0");
  if (declarado > LIMITE_CORPO_BYTES) return { ok: false, resposta: RESPOSTAS.grandeDemais() };

  const texto = await req.text();
  if (new TextEncoder().encode(texto).byteLength > LIMITE_CORPO_BYTES) {
    return { ok: false, resposta: RESPOSTAS.grandeDemais() };
  }
  try {
    return { ok: true, corpo: JSON.parse(texto) };
  } catch {
    return { ok: false, resposta: RESPOSTAS.jsonInvalido() };
  }
}

// ---------------------------------------------------------------------------
// Autenticação
// ---------------------------------------------------------------------------

/** Chave enviada em x-api-key ou Authorization: Bearer. */
export function chaveDoPedido(req: Request): string | null {
  const x = req.headers.get("x-api-key")?.trim();
  if (x) return x;
  const auth = req.headers.get("authorization")?.trim();
  const m = auth?.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

/** Comparação em tempo constante (compara os hashes SHA-256). */
export async function chavesIguais(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const va = new Uint8Array(ha);
  const vb = new Uint8Array(hb);
  let dif = 0;
  for (let i = 0; i < va.length; i++) dif |= va[i] ^ vb[i];
  return dif === 0;
}

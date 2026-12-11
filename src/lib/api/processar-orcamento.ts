import {
  chaveDoPedido,
  chavesIguais,
  lerCorpoJson,
  RESPOSTAS,
  validarOrcamento,
  type Orcamento,
} from "@/lib/api/orcamento";

export type DependenciasOrcamento = {
  /** Chave para chamadas de servidor (x-api-key). Opcional. */
  chaveApi?: string;
  /** Segredo do Turnstile, para envios do navegador. Opcional. */
  segredoTurnstile?: string;
  /** Limite por IP: devolve false quando estourou. Ausente = sem limite (dev). */
  limitar?: (ip: string) => Promise<boolean>;
  validarTurnstile: (token: string | null, segredo: string, ip: string | null) => Promise<boolean>;
  /** Grava cliente + negociação. Ausente = integração não configurada. */
  registrar?: (dados: Orcamento) => Promise<void>;
};

function ipDoPedido(req: Request): string | null {
  return (
    req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null
  );
}

/** Regras da API pública de orçamentos (docs/api-captacao-leads.md). */
export async function processarOrcamento(req: Request, deps: DependenciasOrcamento): Promise<Response> {
  const ip = ipDoPedido(req);

  if (deps.limitar && ip && !(await deps.limitar(ip))) {
    return RESPOSTAS.muitasTentativas(60);
  }

  if (!deps.registrar || (!deps.chaveApi && !deps.segredoTurnstile)) {
    return RESPOSTAS.naoConfigurado();
  }

  const lido = await lerCorpoJson(req);
  if (!lido.ok) return lido.resposta;
  const corpo = lido.corpo as Record<string, unknown> | null;

  // Honeypot preenchido: responde como sucesso, mas não grava nada.
  const honeypot = corpo && typeof corpo === "object" ? corpo.website : undefined;
  if (honeypot !== undefined && honeypot !== null && String(honeypot).trim() !== "") {
    return RESPOSTAS.criado();
  }

  // Autenticação: chave de servidor OU Turnstile do navegador.
  const chave = chaveDoPedido(req);
  if (chave) {
    if (!deps.chaveApi || !(await chavesIguais(chave, deps.chaveApi))) return RESPOSTAS.naoAutorizado();
  } else {
    const token =
      corpo && typeof corpo === "object"
        ? ((corpo.cf_turnstile_response ?? corpo["cf-turnstile-response"]) as string | undefined)
        : undefined;
    if (!deps.segredoTurnstile || !(await deps.validarTurnstile(token ?? null, deps.segredoTurnstile, ip))) {
      return RESPOSTAS.naoAutorizado();
    }
  }

  const v = validarOrcamento(corpo);
  if (!v.ok) return RESPOSTAS.dadosInvalidos(v.campos);
  if (v.spam) return RESPOSTAS.criado();

  try {
    await deps.registrar(v.dados);
  } catch {
    return RESPOSTAS.erroInterno();
  }
  return RESPOSTAS.criado();
}

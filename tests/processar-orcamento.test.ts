import { describe, expect, it, vi } from "vitest";
import { processarOrcamento, type DependenciasOrcamento } from "@/lib/api/processar-orcamento";

const corpoOk = { nome: "Maria Souza", telefone: "(11) 98765-4321", destino: "Porto Seguro", cf_turnstile_response: "tok" };

function pedido(corpo: unknown, headers: Record<string, string> = {}) {
  return new Request("https://crm/api/publico/orcamentos", {
    method: "POST",
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
    headers: { "content-type": "application/json", "cf-connecting-ip": "1.2.3.4", ...headers },
  });
}

function deps(over: Partial<DependenciasOrcamento> = {}) {
  const registrar = vi.fn(async () => {});
  const validarTurnstile = vi.fn(async (t: string | null) => t === "tok");
  return { registrar, validarTurnstile, d: { segredoTurnstile: "seg", chaveApi: "chave-certa", registrar, validarTurnstile, ...over } as DependenciasOrcamento };
}

describe("API de orçamentos", () => {
  it("navegador com Turnstile válido → 201 e grava", async () => {
    const { d, registrar } = deps();
    const r = await processarOrcamento(pedido(corpoOk), d);
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ ok: true });
    expect(registrar).toHaveBeenCalledOnce();
    expect((registrar.mock.calls[0] as unknown as [{ telefone: string }])[0].telefone).toBe("11987654321");
  });

  it("Turnstile inválido ou ausente → 401, não grava", async () => {
    const { d, registrar } = deps();
    expect((await processarOrcamento(pedido({ ...corpoOk, cf_turnstile_response: "falso" }), d)).status).toBe(401);
    const { cf_turnstile_response: _ignorado, ...semToken } = corpoOk;
    void _ignorado;
    expect((await processarOrcamento(pedido(semToken), d)).status).toBe(401);
    expect(registrar).not.toHaveBeenCalled();
  });

  it("servidor com x-api-key certa → 201; errada → 401", async () => {
    const { d } = deps();
    const corpo = { nome: "Maria Souza", telefone: "11987654321" };
    expect((await processarOrcamento(pedido(corpo, { "x-api-key": "chave-certa" }), d)).status).toBe(201);
    expect((await processarOrcamento(pedido(corpo, { authorization: "Bearer chave-certa" }), d)).status).toBe(201);
    expect((await processarOrcamento(pedido(corpo, { "x-api-key": "errada" }), d)).status).toBe(401);
  });

  it("honeypot preenchido → 201 sem gravar e sem consultar o Turnstile", async () => {
    const { d, registrar, validarTurnstile } = deps();
    const r = await processarOrcamento(pedido({ ...corpoOk, website: "spam.com" }), d);
    expect(r.status).toBe(201);
    expect(registrar).not.toHaveBeenCalled();
    expect(validarTurnstile).not.toHaveBeenCalled();
  });

  it("dados inválidos → 422 com os campos", async () => {
    const { d } = deps();
    const r = await processarOrcamento(pedido({ nome: "A", telefone: "12", cf_turnstile_response: "tok" }), d);
    expect(r.status).toBe(422);
    expect((await r.json()).campos.sort()).toEqual(["nome", "telefone"]);
  });

  it("JSON inválido → 400; grande demais → 413", async () => {
    const { d } = deps();
    expect((await processarOrcamento(pedido("{oi"), d)).status).toBe(400);
    expect((await processarOrcamento(pedido({ m: "x".repeat(21_000) }), d)).status).toBe(413);
  });

  it("limite por IP estourado → 429 com Retry-After", async () => {
    const { d } = deps({ limitar: async () => false });
    const r = await processarOrcamento(pedido(corpoOk), d);
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("60");
  });

  it("sem configuração → 503", async () => {
    const { d } = deps({ registrar: undefined });
    expect((await processarOrcamento(pedido(corpoOk), d)).status).toBe(503);
    const semAuth = deps({ chaveApi: undefined, segredoTurnstile: undefined }).d;
    expect((await processarOrcamento(pedido(corpoOk), semAuth)).status).toBe(503);
  });

  it("falha ao gravar → 500", async () => {
    const { d } = deps({ registrar: async () => { throw new Error("db"); } });
    expect((await processarOrcamento(pedido(corpoOk), d)).status).toBe(500);
  });
});

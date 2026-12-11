import { describe, expect, it } from "vitest";
import {
  chaveDoPedido,
  chavesIguais,
  lerCorpoJson,
  RESPOSTAS,
  validarOrcamento,
} from "@/lib/api/orcamento";

const exemplo = {
  nome: "Maria Souza",
  telefone: "(11) 98765-4321",
  email: "maria@email.com",
  cidade: "São Paulo",
  destino: "Porto Seguro",
  data_viagem: "2099-01-15",
  num_pessoas: 4,
  mensagem: "Pacote com hotel e passeios.",
  aceita_novidades: true,
};

describe("validação (contrato)", () => {
  it("aceita o exemplo do documento e normaliza o telefone", () => {
    const r = validarOrcamento(exemplo);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.spam).toBe(false);
      expect(r.dados.telefone).toBe("11987654321");
      expect(r.dados.num_pessoas).toBe(4);
    }
  });

  it("só nome e telefone são obrigatórios; aceita_novidades padrão false", () => {
    const r = validarOrcamento({ nome: "Jo", telefone: "5511987654321" });
    expect(r.ok && r.dados.aceita_novidades).toBe(false);
  });

  it("strings vazias de formulário contam como ausentes", () => {
    const r = validarOrcamento({ nome: "Ana Lima", telefone: "11 3333-4444", email: "", data_viagem: "", num_pessoas: "" });
    expect(r.ok).toBe(true);
  });

  it("lista os campos com problema", () => {
    const r = validarOrcamento({
      nome: "A",
      telefone: "123",
      email: "x@",
      data_viagem: "2027-02-30",
      num_pessoas: 0,
      mensagem: "x".repeat(2001),
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.campos.sort()).toEqual(["data_viagem", "email", "mensagem", "nome", "num_pessoas", "telefone"]);
    }
  });

  it("data da viagem não pode estar no passado", () => {
    expect(validarOrcamento({ nome: "Ana", telefone: "11987654321", data_viagem: "2003-09-01" }).ok).toBe(false);
    expect(validarOrcamento({ nome: "Ana", telefone: "11987654321", data_viagem: "2099-09-01" }).ok).toBe(true);
  });

  it("telefone: 10 a 13 dígitos", () => {
    expect(validarOrcamento({ nome: "Ana", telefone: "119876543" }).ok).toBe(false); // 9
    expect(validarOrcamento({ nome: "Ana", telefone: "1198765432" }).ok).toBe(true); // 10
    expect(validarOrcamento({ nome: "Ana", telefone: "55119876543210" }).ok).toBe(false); // 14
  });

  it("aceita num_pessoas como texto numérico, recusa fração", () => {
    expect(validarOrcamento({ nome: "Ana", telefone: "11987654321", num_pessoas: "3" }).ok).toBe(true);
    expect(validarOrcamento({ nome: "Ana", telefone: "11987654321", num_pessoas: 2.5 }).ok).toBe(false);
  });

  it("honeypot preenchido marca como spam", () => {
    const r = validarOrcamento({ ...exemplo, website: "http://spam" });
    expect(r.ok && r.spam).toBe(true);
  });

  it("campos desconhecidos são ignorados e UTMs passam", () => {
    const r = validarOrcamento({ ...exemplo, qualquer: 1, utm_source: "instagram" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect("qualquer" in r.dados).toBe(false);
      expect(r.dados.utm_source).toBe("instagram");
    }
  });

  it("corpo que não é objeto é inválido", () => {
    expect(validarOrcamento([1, 2]).ok).toBe(false);
    expect(validarOrcamento("oi").ok).toBe(false);
  });
});

describe("leitura do corpo", () => {
  const req = (body: string, headers: Record<string, string> = {}) =>
    new Request("https://crm/api/publico/orcamentos", { method: "POST", body, headers });

  it("JSON inválido → 400", async () => {
    const r = await lerCorpoJson(req("{nao é json"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.resposta.status).toBe(400);
  });

  it("acima de 20 KB → 413", async () => {
    const r = await lerCorpoJson(req(JSON.stringify({ m: "x".repeat(21 * 1024) })));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.resposta.status).toBe(413);
  });

  it("JSON válido passa", async () => {
    const r = await lerCorpoJson(req(JSON.stringify(exemplo)));
    expect(r.ok).toBe(true);
  });
});

describe("autenticação", () => {
  const comHeaders = (h: Record<string, string>) => new Request("https://crm/x", { headers: h });

  it("lê x-api-key ou Authorization: Bearer", () => {
    expect(chaveDoPedido(comHeaders({ "x-api-key": "abc" }))).toBe("abc");
    expect(chaveDoPedido(comHeaders({ authorization: "Bearer xyz" }))).toBe("xyz");
    expect(chaveDoPedido(comHeaders({ authorization: "Basic xyz" }))).toBeNull();
    expect(chaveDoPedido(comHeaders({}))).toBeNull();
  });

  it("compara chaves corretamente", async () => {
    expect(await chavesIguais("segredo", "segredo")).toBe(true);
    expect(await chavesIguais("segredo", "segredO")).toBe(false);
    expect(await chavesIguais("segredo", "")).toBe(false);
  });
});

describe("respostas", () => {
  it("seguem o formato do contrato com CORS", async () => {
    const r = RESPOSTAS.dadosInvalidos(["telefone"]);
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ ok: false, erro: "Dados inválidos", campos: ["telefone"] });
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
    expect(RESPOSTAS.criado().status).toBe(201);
    expect(RESPOSTAS.naoConfigurado().status).toBe(503);
  });
});

import { validarTurnstile } from "@/lib/api/turnstile";

describe("Turnstile", () => {
  it("aceita só success=true e envia segredo e IP", async () => {
    const fake = (async (_url: string, init: RequestInit) => {
      const f = init.body as FormData;
      const ok = f.get("secret") === "s" && f.get("response") === "t" && f.get("remoteip") === "1.1.1.1";
      return new Response(JSON.stringify({ success: ok }), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await validarTurnstile("t", "s", "1.1.1.1", fake)).toBe(true);
    expect(await validarTurnstile("x", "s", "1.1.1.1", fake)).toBe(false);
    expect(await validarTurnstile(null, "s", null, fake)).toBe(false);
    const quebra = (async () => { throw new Error("rede"); }) as unknown as typeof fetch;
    expect(await validarTurnstile("t", "s", null, quebra)).toBe(false);
  });
});

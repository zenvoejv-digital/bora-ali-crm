import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => null }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: {} }) }));
import { sinalJaPago, situacaoSemComprovante } from "@/lib/comprovante";
import { apagarComprovante } from "@/lib/reserva-servidor";

const comp = (caminho: string, parte?: "sinal" | "restante" | "total", valor = 250) => ({ caminho, parte, valor, leitura: `leitura ${caminho}`, em: "2026-12-28T10:00:00Z", por: "Gestora", tipo: "application/pdf" });
type L = { id: number; codigo: string; ordem: number; tipo: string; status: string; nome: string; viagem_id: null; dados: Record<string, unknown> };
let banco: L[]; let apagados: string[];
const admin = {
  from: () => ({
    select: () => ({ eq: (campo: string, v: unknown) => ({ order: async () => ({ data: structuredClone(banco) }), maybeSingle: async () => ({ data: campo === "id" ? structuredClone(banco.find((l) => l.id === v)) : null }) }) }),
    update: (u: Partial<L>) => ({ eq: async (_: string, id: number) => { Object.assign(banco.find((l) => l.id === id)!, structuredClone(u)); return { error: null }; } }),
  }),
  storage: { from: () => ({ remove: async (c: string[]) => { apagados.push(...c); return {}; } }) },
} as never;
const montar = (status: string, dados: Record<string, unknown>) => {
  apagados = [];
  banco = [1, 2].map((n) => ({ id: n, codigo: "BA-TESTE", ordem: n, tipo: n === 1 ? "Contratante" : "Acompanhante de Ana", status, nome: "Ana", viagem_id: null, dados: n === 1 ? dados : {} }));
};
beforeEach(() => montar("", {}));

describe("apagar comprovante colocado errado", () => {
  it("diz para onde a situação volta", () => {
    expect(situacaoSemComprovante([comp("a", "sinal")], "a", "Sinal pago")).toBe("Aguardando sinal");
    expect(situacaoSemComprovante([comp("a", "sinal"), comp("b", "restante")], "b", "Pago")).toBe("Sinal pago");
    expect(situacaoSemComprovante([comp("a", "total")], "a", "Pago")).toBe("Aguardando sinal");
    expect(situacaoSemComprovante([comp("a", "sinal"), comp("b", "sinal")], "b", "Sinal pago")).toBe("");
    expect(situacaoSemComprovante([comp("a", "sinal"), comp("b")], "b", "Sinal pago")).toBe("");
    expect(situacaoSemComprovante([comp("a", "sinal")], "a", "Aguardando sinal")).toBe("");
  });
  it("comprovante que não bateu: some com o aviso, sem mexer na situação nem no do sinal", async () => {
    montar("Sinal pago", { _crm_comprovantes: [comp("a", "sinal"), comp("b", undefined, 230)], _crm_decidir: "gestor", _crm_decidir_texto: "x", _crm_pix_conferido: true });
    expect((await apagarComprovante(admin, "BA-TESTE", "b", false, "Gestora")).ok).toBe(true);
    const d = banco[0].dados;
    expect(apagados).toEqual(["b"]);
    expect(banco[0].status).toBe("Sinal pago");
    expect(d._crm_comprovantes).toHaveLength(1);
    expect(d._crm_decidir).toBeUndefined();
    expect(d._crm_pix_conferido).toBe(true);
    expect(d._crm_comprovantes_apagados).toMatchObject([{ por: "Gestora", valor: 230 }]);
  });
  it("sinal errado: volta para aguardando, com prazo novo, e o sinal deixa de contar como pago", async () => {
    montar("Sinal pago", { _crm_comprovantes: [comp("a", "sinal")], _crm_pago_em: "2026-12-20T10:00:00Z", "Sinal pago em": "20/12/2026", _crm_pix_conferido: true, _crm_prazo: "2020-01-01T00:00:00Z" });
    const r = await apagarComprovante(admin, "BA-TESTE", "a", true, "Gestora");
    expect(r).toMatchObject({ ok: true });
    expect(banco.map((l) => l.status)).toEqual(["Aguardando sinal", "Aguardando sinal"]);
    const d = banco[0].dados;
    expect(Date.parse(String(d._crm_prazo))).toBeGreaterThan(Date.now());
    expect(d._crm_pago_em).toBeUndefined();
    expect(d._crm_pix_conferido).toBeUndefined();
    expect(sinalJaPago("Aguardando sinal", d)).toBe(false);
    expect(sinalJaPago("Prazo vencido", d)).toBe(false);
  });
  it("restante errado: volta para sinal pago; manter também é possível", async () => {
    const dados = { _crm_comprovantes: [comp("a", "sinal"), comp("b", "restante")], _crm_pago_em: "2026-12-20T10:00:00Z", _crm_quitar_ate: "2099-01-01T00:00:00Z", _crm_restante_conferido: true };
    montar("Pago", structuredClone(dados));
    await apagarComprovante(admin, "BA-TESTE", "b", true, "Gestora");
    expect(banco[0]).toMatchObject({ status: "Sinal pago", dados: { _crm_pago_em: "2026-12-20T10:00:00Z", _crm_quitar_ate: "2099-01-01T00:00:00Z" } });
    expect(banco[0].dados._crm_restante_conferido).toBeUndefined();
    montar("Pago", structuredClone(dados));
    await apagarComprovante(admin, "BA-TESTE", "b", false, "Gestora");
    expect(banco[0].status).toBe("Pago");
  });
  it("arquivo que não é desta reserva não é apagado", async () => {
    montar("Pago", { _crm_comprovantes: [comp("a", "total")] });
    expect((await apagarComprovante(admin, "BA-TESTE", "comprovantes/BA-OUTRA/x.pdf", false, "Gestora")).ok).toBe(false);
    expect(apagados).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { dataValida, gerarParcelas, restanteAPagar, resumoPagamentos, somarMeses, type Pagamento } from "@/lib/pagamentos";

const pix: Pagamento = { id: "pix-00001", forma: "Pix", valor: 299.99, em: "2026-12-30", por: "Gestora" };
const cartao: Pagamento = { id: "cartao-01", forma: "Cartão de crédito", valor: 599.98, em: "2026-12-30", por: "Gestora", parcelas: gerarParcelas(599.98, 6, "2027-01-30") };

describe("pagamentos da reserva", () => {
  it("parcelas somam o valor exato e caem no mesmo dia do mês", () => {
    const p = cartao.parcelas!;
    expect(Math.round(p.reduce((s, x) => s + x.valor * 100, 0))).toBe(59998);
    expect(p.map((x) => x.vence)).toEqual(["2027-01-30", "2027-02-28", "2027-03-30", "2027-04-30", "2027-05-30", "2027-06-30"]);
    expect(somarMeses("2026-12-31", 2)).toBe("2027-02-28");
    for (const [v, n] of [[0.29, 3], [1.1, 7], [899.97, 24]] as const) expect(Math.round(gerarParcelas(v, n, "2027-01-01").reduce((s, x) => s + x.valor * 100, 0))).toBe(Math.round(v * 100));
  });
  it("Pix de 299,99 + 599,98 em 6x: entrou, vai entrar e nada falta combinar", () => {
    const r = resumoPagamentos([pix, cartao], 899.97, "2026-12-30");
    expect(r).toMatchObject({ entrou: 299.99, aEntrar: 599.98, falta: 0, parcelas: 6, recebidas: 0, atrasadas: 0 });
    expect(r.proxima).toMatchObject({ n: 1, de: 6, vence: "2027-01-30" });
  });
  it("parcela recebida entra na conta; a vencida e não recebida aparece em atraso (no dia ainda não)", () => {
    const c = { ...cartao, parcelas: cartao.parcelas!.map((x) => (x.n === 1 ? { ...x, recebida: "2027-01-30" } : x)) };
    expect(resumoPagamentos([pix, c], 899.97, "2027-02-28").atrasadas).toBe(0);
    const r = resumoPagamentos([pix, c], 899.97, "2027-03-01");
    expect(r).toMatchObject({ recebidas: 1, atrasadas: 1 });
    expect(r.proxima?.n).toBe(2);
    expect(r.entrou + r.aEntrar).toBeCloseTo(899.97);
  });
  it("cobrança do restante: sem registro continua igual; com registro desconta, sem nunca cobrar a mais", () => {
    expect(restanteAPagar({}, 460, 230)).toBe(230);
    expect(restanteAPagar({ _crm_pagamentos: [{ ...pix, valor: 230 }, { ...pix, id: "pix-00002", valor: 100 }] }, 460, 230)).toBe(130);
    expect(restanteAPagar({ _crm_pagamentos: [{ ...pix, valor: 50 }] }, 460, 230)).toBe(230);
  });
  it("data inexistente não passa", () => {
    expect(dataValida("2027-02-30")).toBe(false);
    expect(dataValida("2027-02-28")).toBe(true);
  });
});

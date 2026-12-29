import { describe, expect, it } from "vitest";
import { cobradoEm, diaHora, travadoAte } from "@/lib/trava-envio";

const em = "2026-12-29T18:48:00.000Z";
const t = Date.parse(em);
const H = 3600_000;

describe("botões de cobrar e de contrato desativados por 24 horas", () => {
  it("trava por 24 horas e libera depois", () => {
    expect(travadoAte(em, t + 1)).toBe(t + 24 * H);
    expect(travadoAte(em, t + 24 * H - 1)).toBe(t + 24 * H);
    expect(travadoAte(em, t + 24 * H)).toBe(0);
    expect(travadoAte("", t)).toBe(0);
    expect(diaHora(t)).toBe("29/12 às 15:48");
  });
  it("continua travado depois do Resolvido e se o prazo vencer; pagou o sinal, libera a cobrança do restante", () => {
    const dados = { _crm_cobrancas: [{ em: "2026-12-01T00:00:00Z", status: "Aguardando sinal" }, { em, status: "Aguardando sinal" }] };
    expect(cobradoEm(dados, "Aguardando sinal")).toBe(em);
    expect(cobradoEm(dados, "Prazo vencido")).toBe(em);
    expect(cobradoEm(dados, "Sinal pago")).toBe("");
    expect(cobradoEm({ _crm_cobranca: { em, status: "Sinal pago" } }, "Sinal pago")).toBe(em);
    expect(cobradoEm({}, "Pago")).toBe("");
  });
});

import { execSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { formatoData, formatoNumero } from "@/lib/intl";

describe("formatadores reaproveitados (limite de processamento da Cloudflare)", () => {
  it("mesmas opções devolvem o mesmo formatador", () => {
    expect(formatoData("pt-BR", { timeZone: "America/Sao_Paulo" })).toBe(formatoData("pt-BR", { timeZone: "America/Sao_Paulo" }));
    expect(formatoData("pt-BR", { timeZone: "UTC" })).not.toBe(formatoData("pt-BR", { timeZone: "America/Sao_Paulo" }));
    expect(formatoNumero("pt-BR", { style: "currency", currency: "BRL" }).format(1300).replace(/\s/g, " ")).toBe("R$ 1.300,00");
  });
  it("ninguém cria formatador fora de lib/intl.ts", () => {
    const fora = execSync('grep -rln "new Intl\\." src || true').toString().split("\n").filter((f) => f && !f.endsWith("lib/intl.ts"));
    expect(fora).toEqual([]);
  });
});

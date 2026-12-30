import { describe, expect, it } from "vitest";
import { conferirSoma } from "@/lib/comprovante";

describe("pagamento dividido em mais de um comprovante", () => {
  it("299,99 no Pix + 600,00 no cartão fecham 899,97", () => {
    expect(conferirSoma([{ valor: 299.99 }, { valor: 600 }], 899.97)).toMatch(/^✓ Os 2 comprovantes somam/);
  });
  it("não fecha com valor faltando, sobrando, sem leitura ou com um só", () => {
    expect(conferirSoma([{ valor: 299.99 }, { valor: 500 }], 899.97)).toBe("");
    expect(conferirSoma([{ valor: 300 }, { valor: 600 }, { valor: 600 }], 899.97)).toBe("");
    expect(conferirSoma([{ valor: 899.97 }, { valor: null }], 899.97)).toBe("");
    expect(conferirSoma([{ valor: 899.97 }], 899.97)).toBe("");
  });
});

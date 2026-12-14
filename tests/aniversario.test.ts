import { describe, expect, it } from "vitest";
import { aniversario, hojeSP, mensagemAniversario, primeiroNomeBonito, quandoAniversario } from "@/lib/aniversario";

const em = (iso: string) => new Date(iso);

describe("aniversário", () => {
  it("hoje no fuso de São Paulo (23h de SP ainda é o mesmo dia)", () => {
    expect(hojeSP(em("2026-12-15T02:30:00Z"))).toEqual({ ano: 2026, mes: 12, dia: 14 });
  });

  it("aniversário hoje", () => {
    const a = aniversario("1990-12-14", em("2026-12-14T15:00:00-03:00"))!;
    expect(a).toMatchObject({ dia: 14, mes: 12, rotulo: "14/12", idade: 36, diasAte: 0, hoje: true, passou: false });
    expect(quandoAniversario(a)).toBe("hoje!");
  });

  it("ainda vai fazer neste mês", () => {
    const a = aniversario("2000-12-20", em("2026-12-14T15:00:00-03:00"))!;
    expect(a.diasAte).toBe(6);
    expect(a.passou).toBe(false);
    expect(quandoAniversario(a, 12)).toBe("em 6 dias");
  });

  it("já passou neste mês → próximo é no ano que vem", () => {
    const a = aniversario("1985-12-03", em("2026-12-14T15:00:00-03:00"))!;
    expect(a.passou).toBe(true);
    expect(a.diasAte).toBe(354);
    expect(quandoAniversario(a, 12)).toBe("já passou");
  });

  it("virada do ano: em 31/12, aniversário em 01/01 é amanhã", () => {
    const a = aniversario("1999-01-01", em("2026-12-31T12:00:00-03:00"))!;
    expect(a.diasAte).toBe(1);
    expect(quandoAniversario(a)).toBe("amanhã");
  });

  it("nascido em 29/02 comemora em 28/02 em ano não bissexto", () => {
    const a = aniversario("2004-02-29", em("2027-02-28T10:00:00-03:00"))!;
    expect(a.hoje).toBe(true);
  });

  it("data inválida ou ausente", () => {
    expect(aniversario(null)).toBeNull();
    expect(aniversario("15/03/1990")).toBeNull();
    expect(aniversario("1990-13-01")).toBeNull();
  });

  it("mensagem com e sem presente", () => {
    const com = mensagemAniversario("MARIA souza", { presente: true });
    expect(com).toMatch(/^Feliz aniversário, Maria! 🎉/);
    expect(com).toContain("10% de desconto");
    expect(mensagemAniversario("Ana", { presente: false })).not.toContain("desconto");
    expect(primeiroNomeBonito("  joão victor ")).toBe("João");
  });
});

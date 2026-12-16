import { describe, expect, it } from "vitest";
import { montarAvisos, type ItemVencido, type Pessoa } from "@/lib/push-lembretes";

const pessoas: Pessoa[] = [
  { userId: "adm", papel: "admin" },
  { userId: "ger", papel: "gestor" },
  { userId: "ven", papel: "vendedor" },
  { userId: "ven2", papel: "vendedor" },
];
const item = (id: number, resp: string): ItemVencido => ({ id, titulo: `Retornar para Cliente ${id}`, quando: "2026-12-16T12:00:00Z", responsavelId: resp, cliente: `Cliente ${id}`, responsavel: resp === "ven" ? "Vera" : "Gil" });
const todos = new Set(["adm", "ger", "ven", "ven2"]);
const manha = new Date("2026-12-16T07:30:00-03:00");
const tarde = new Date("2026-12-16T15:00:00-03:00");

describe("avisos de lembrete vencido", () => {
  it("avisa o responsável e os gestores, nunca outro vendedor", () => {
    const a = montarAvisos([item(1, "ven")], pessoas, todos, new Set(), manha);
    expect(a.map((x) => x.userId).sort()).toEqual(["adm", "ger", "ven"]);
    expect(a.find((x) => x.userId === "ger")?.texto).toBe("Retornar para Cliente 1 · de Vera");
    expect(a.find((x) => x.userId === "ven")?.texto).toBe("Retornar para Cliente 1");
  });

  it("não repete o que já foi avisado e só manda para quem tem aparelho", () => {
    const a = montarAvisos([item(1, "ven")], pessoas, new Set(["ven", "adm"]), new Set(["ven|v:1"]), manha);
    expect(a.map((x) => `${x.userId}|${x.chave}`)).toEqual(["adm|v:1"]);
  });

  it("depois das 8h, resumo diário de quem continua vencido", () => {
    const a = montarAvisos([item(1, "ven"), item(2, "ven")], pessoas, new Set(["ven"]), new Set(["ven|v:1", "ven|v:2"]), tarde);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ chave: "d:2026-12-16", titulo: "⏰ 2 lembretes ainda vencidos" });
    expect(montarAvisos([item(1, "ven")], pessoas, new Set(["ven"]), new Set(["ven|v:1", "ven|d:2026-12-16"]), tarde)).toEqual([]);
  });

  it("antes das 8h não manda resumo", () => {
    expect(montarAvisos([item(1, "ven")], pessoas, new Set(["ven"]), new Set(["ven|v:1"]), manha)).toEqual([]);
  });
});

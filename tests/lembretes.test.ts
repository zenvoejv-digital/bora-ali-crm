import { describe, expect, it } from "vitest";
import { classificar, quandoRelativo, type Lembrete } from "@/lib/lembretes";

const l = (id: number, quando: string, atendimentoId: number | null = null): Lembrete => ({ id, titulo: `L${id}`, quando, atendimentoId, cliente: null, responsavel: null, meu: true });
// 16/12/2026 15:00 em São Paulo
const agora = new Date("2026-12-16T15:00:00-03:00");

describe("lembretes", () => {
  it("separa vencidos (dia passado ou horário passado hoje) e de hoje", () => {
    const r = classificar([l(1, "2026-12-14T09:00:00-03:00", 7), l(2, "2026-12-16T09:00:00-03:00"), l(3, "2026-12-16T18:00:00-03:00", 8)], agora);
    expect(r.vencidos.map((x) => x.id)).toEqual([1, 2]);
    expect(r.hoje.map((x) => x.id)).toEqual([3]);
    expect(r.retornos).toBe(2);
  });

  it("23h de São Paulo ainda é hoje (UTC já virou o dia)", () => {
    const r = classificar([l(1, "2026-12-16T23:30:00-03:00")], agora);
    expect(r.hoje).toHaveLength(1);
  });

  it("texto relativo", () => {
    expect(quandoRelativo("2026-12-16T18:00:00-03:00", agora)).toBe("hoje às 18:00");
    expect(quandoRelativo("2026-12-16T14:30:00-03:00", agora)).toBe("venceu há 30 min");
    expect(quandoRelativo("2026-12-16T09:00:00-03:00", agora)).toBe("venceu hoje às 09:00");
    expect(quandoRelativo("2026-12-15T09:00:00-03:00", agora)).toBe("venceu ontem");
    expect(quandoRelativo("2026-12-12T09:00:00-03:00", agora)).toBe("venceu há 4 dias");
  });
});

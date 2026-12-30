import { describe, expect, it } from "vitest";
import { chavePax, distribuir, lerLugares, onibusDeCada, type Lugares } from "@/lib/onibus";

const grupo = (codigo: string, n: number, colo = 0) => Array.from({ length: n + colo }, (_, i) => ({ codigo, ordem: i + 1, assento: "", colo: i >= n }));
const conta = (l: Lugares, o: number) => Object.values(l).filter((x) => x === o).length;

describe("passageiros em 2 ônibus de 46 lugares", () => {
  it("enche o primeiro com 46 e manda o resto para o segundo", () => {
    const l = distribuir(Array.from({ length: 64 }, (_, i) => grupo(`R${i}`, 1)).flat(), {});
    expect([conta(l, 1), conta(l, 2)]).toEqual([46, 18]);
  });
  it("não separa a reserva: quem não cabe inteiro vai para o segundo e o próximo menor completa o primeiro", () => {
    const l = distribuir([...grupo("A", 44), ...grupo("B", 3), ...grupo("C", 2)], {});
    expect([l["B-1"], l["B-2"], l["B-3"], l["C-1"], l["C-2"]]).toEqual([2, 2, 2, 1, 1]);
  });
  it("criança de colo vai com a família e não usa lugar", () => {
    const l = distribuir([...grupo("A", 46, 1), ...grupo("B", 1)], {});
    expect([l["A-47"], l["B-1"]]).toEqual([1, 2]);
  });
  it("respeita quem o gestor já colocou e não passa de 92", () => {
    const lista = [...grupo("A", 2), ...Array.from({ length: 95 }, (_, i) => grupo(`R${i}`, 1)).flat()];
    const l = distribuir(lista, { "A-1": 2, "A-2": 2 });
    expect([l["A-1"], conta(l, 1), conta(l, 2), lista.filter((p) => !l[chavePax(p)]).length]).toEqual([2, 46, 46, 5]);
  });
  it("acompanhante incluído depois segue a reserva; reserva nova fica sem ônibus", () => {
    const m = onibusDeCada([...grupo("A", 2), ...grupo("N", 1)], { "A-1": 2 });
    expect([m.get("A-2"), m.get("N-1")]).toEqual([2, null]);
    expect(lerLugares({ a: 1, b: 3, c: "2" })).toEqual({ a: 1 });
  });
});

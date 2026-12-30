import { describe, expect, it } from "vitest";
import { bateBusca } from "@/lib/busca";

const alvo = { nomes: ["Évelyn Miranda de Oliveira", "João Silva"], codigos: ["BA-X7K2PQ"], cpfs: ["529.982.247-25"], telefones: ["(11) 98765-4321"] };
const acha = (t: string) => bateBusca(t, alvo);

describe("busca de reservas e clientes", () => {
  it("código com ou sem BA-, maiúsculo ou não, inteiro ou só o começo", () => {
    for (const t of ["BA-X7K2PQ", "ba-x7k2pq", "ba x7k2pq", "bax7k2pq", "X7K2PQ", "x7k2"]) expect(acha(t), t).toBe(true);
    expect(acha("BA-ZZZZZZ")).toBe(false);
  });
  it("CPF e telefone com ou sem pontuação, com +55 ou só o final", () => {
    for (const t of ["52998224725", "529.982.247-25", "11987654321", "(11) 98765-4321", "+55 11 98765-4321", "5511987654321", "4321"]) expect(acha(t), t).toBe(true);
    expect(acha("11900000000")).toBe(false);
    expect(acha("12")).toBe(false);
  });
  it("nome sem acento, em qualquer ordem, de contratante ou acompanhante", () => {
    for (const t of ["evelyn", "oliveira evelyn", "JOAO"]) expect(acha(t), t).toBe(true);
    // palavras de pessoas diferentes não se misturam
    expect(acha("evelyn silva")).toBe(false);
  });
});

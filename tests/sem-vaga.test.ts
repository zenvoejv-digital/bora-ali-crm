import { describe, expect, it } from "vitest";
import { semVaga } from "@/lib/sem-vaga";

const r = (codigo: string, cliente_id: number, viagem_id: string, status = "Pago") => ({ codigo, cliente_id, viagem_id, status });
const cartao = [{ codigo: "BA-VELHA", clienteId: 7 }];
const excluida = [{ codigo: "BA-VELHA", viagem: "ilhabela" }];

describe("cartão do funil com reserva excluída", () => {
  it("reserva que existe não é marcada; excluída é", () => {
    expect([...semVaga([...cartao, { codigo: "BA-OK", clienteId: 8 }], [r("BA-OK", 8, "ilhabela")], excluida)]).toEqual(["BA-VELHA"]);
  });
  it("quem já refez a reserva na mesma viagem não aparece como sem vaga", () => {
    expect(semVaga(cartao, [r("BA-NOVA", 7, "ilhabela")], excluida).size).toBe(0);
  });
  it("reserva em outra viagem, cancelada ou vencida não conta como vaga", () => {
    expect(semVaga(cartao, [r("BA-A", 7, "olimpia"), r("BA-B", 7, "ilhabela", "Cancelada"), r("BA-C", 7, "ilhabela", "Prazo vencido")], excluida).size).toBe(1);
  });
  it("lista cortada: só marca o que está no registro de excluídas", () => {
    expect([...semVaga([...cartao, { codigo: "BA-LONGE", clienteId: 9 }], [], excluida, false)]).toEqual(["BA-VELHA"]);
  });
});

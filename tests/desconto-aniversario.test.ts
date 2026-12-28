import { describe, expect, it } from "vitest";
import { descontoAniversario, descontosDaReserva } from "@/lib/desconto-aniversario";

const linha = (valor: string, texto: string, extra: Record<string, unknown> = {}, status = "Pago") => ({ ordem: 1, nome: "Ana", status, valor_passageiro: null, dados: { Nome: "Ana", "Valor do passageiro": valor, "Aniversariante do mês": texto, ...extra } });
const APLICADO = "Sim (28/01): 10% de desconto já aplicado no site";
const CONFERIR = "Sim (19/01): conferir desconto no WhatsApp";

describe("desconto de aniversariante na reserva", () => {
  it("mostra de quanto por quanto", () => {
    expect(descontoAniversario(linha("R$ 269,99", APLICADO), 299.99)).toMatchObject({ situacao: "aplicado", dia: "28/01", cheio: 299.99, valor: 269.99, desconto: 30 });
    expect(descontoAniversario(linha("R$ 1.809,00", CONFERIR), 2010)).toMatchObject({ situacao: "aplicado", desconto: 201 });
  });
  it("aniversariante que pagou o valor cheio não aparece como desconto", () => {
    expect(descontoAniversario(linha("R$ 299,99", CONFERIR), 299.99)?.situacao).toBe("nao");
    expect(descontoAniversario(linha("R$ 299,99", APLICADO), 299.99)?.situacao).toBe("nao");
  });
  it("preço da viagem mudou depois: vale o preço guardado na reserva", () => {
    expect(descontoAniversario(linha("R$ 269,99", APLICADO, { _crm_valor_viagem: 299.99 }), 269.99)).toMatchObject({ situacao: "aplicado", cheio: 299.99 });
  });
  it("tarifa infantil com os 10%: calcula o valor de antes", () => {
    expect(descontoAniversario(linha("R$ 135,00", APLICADO), 300)).toMatchObject({ situacao: "aplicado", cheio: 150, desconto: 15 });
    expect(descontoAniversario(linha("R$ 200,00", CONFERIR), 300)?.situacao).toBe("conferir");
  });
  it("sem aniversário, isento ou cancelado: nada", () => {
    expect(descontoAniversario(linha("R$ 250,00", ""), 250)).toBeNull();
    expect(descontoAniversario(linha("R$ 0,00", APLICADO), 250)).toBeNull();
    expect(descontosDaReserva([linha("R$ 225,00", APLICADO, {}, "Cancelada")], 250)).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { editarValores } from "@/lib/editar-reserva";
import { descontoAniversario } from "@/lib/desconto-aniversario";
import { oQueFazerAtual } from "@/lib/o-que-fazer";
import { calcularValores, lerValorDigitado, reconferirComprovantes } from "@/lib/valores-reserva";

const reserva = (status: string, extra: Record<string, unknown> = {}) => [
  { id: 1, codigo: "BA-TESTE", nome: "Ana", viagem_id: "x", total_reserva: 500, ordem: 1, tipo: "Contratante", status, dados: { "Valor do passageiro": "R$ 250,00", "Total da reserva": "R$ 500,00", "Sinal (50%)": "R$ 250,00", ...extra } as Record<string, unknown> },
  { id: 2, codigo: "BA-TESTE", nome: "Bia", viagem_id: "x", total_reserva: null, ordem: 2, tipo: "Acompanhante de Ana", status, dados: { "Valor do passageiro": "R$ 250,00" } as Record<string, unknown> },
];

describe("editar valores da reserva", () => {
  it("entende o valor digitado", () => {
    expect(["230", "230,00", "R$ 1.300,00", "1.300", "230.50", "0"].map(lerValorDigitado)).toEqual([230, 230, 1300, 1300, 230.5, 0]);
    expect(["", "abc", "-10", "2,3,0", "999999"].map(lerValorDigitado)).toEqual([null, null, null, null, null]);
  });
  it("sinal pago não muda: a diferença sai do restante", () => {
    expect(calcularValores(reserva("Sinal pago"), { 2: 230 })).toMatchObject({ ok: true, total: 480, sinal: 250 });
  });
  it("sem pagamento, o sinal volta a ser 50%", () => {
    expect(calcularValores(reserva("Aguardando sinal"), { 2: 230 })).toMatchObject({ ok: true, total: 480, sinal: 240 });
  });
  it("não deixa o total menor que o sinal pago", () => {
    expect(calcularValores(reserva("Sinal pago"), { 1: 0, 2: 100 }).ok).toBe(false);
  });
  it("acompanhante cancelado não entra no total", () => {
    const l = reserva("Aguardando sinal");
    l[1].status = "Cancelada";
    expect(calcularValores(l, { 1: 200 })).toMatchObject({ total: 200 });
  });
  it("comprovante de R$ 230 passa a conferir com o restante", () => {
    const r = reconferirComprovantes([{ leitura: "✓ ok", valor: 250, parte: "sinal" }, { leitura: "⚠ não bate", valor: 230 }], { total: 480, sinal: 250, sinalPago: true }, "Pix");
    expect(r.lista[0].leitura).toBe("✓ ok");
    expect(r.lista[1]).toMatchObject({ parte: "restante" });
    expect(r.ultimaMudou).toContain("✓ R$ 230,00 confere com o restante");
  });
  it("grava passageiro, total e aviso, sem mudar o status nem perder outras correções", async () => {
    const gravado: Record<number, Record<string, unknown>> = {};
    const admin = { from: () => ({ update: (u: Record<string, unknown>) => ({ eq: async (_: string, id: number) => { gravado[id] = u; return { error: null }; } }) }) };
    const l = reserva("Sinal pago", { _crm_editado: { Telefone: "11" }, _crm_decidir: "gestor", _crm_decidir_texto: "não bate", _crm_comprovantes: [{ leitura: "⚠ não bate", valor: 230 }] });
    const r = await editarValores(admin as never, l as never, { 2: 230 }, "Gestora");
    expect(r).toMatchObject({ ok: true });
    expect(r.mensagem).toContain("Falta pagar: R$ 230,00");
    expect(gravado[2]).toMatchObject({ valor_passageiro: 230, dados: { "Valor do passageiro": "R$ 230,00", _crm_editado: { "Valor do passageiro": "R$ 230,00" } } });
    expect(gravado[1]).toMatchObject({ total_reserva: 480, valor_passageiro: 250, dados: { "Total da reserva": "R$ 480,00", _crm_editado: { Telefone: "11", "Total da reserva": "R$ 480,00", "Sinal (50%)": "R$ 250,00" } } });
    expect(String((gravado[1].dados as Record<string, unknown>)._crm_decidir_texto)).toContain("confere com o restante");
    expect(gravado[1]).not.toHaveProperty("status");
  });
  it("o que fazer mostra o restante novo; valor corrigido à mão não inventa desconto", () => {
    expect(oQueFazerAtual("Cobrar o restante (R$ 250,00) até 30/12", "Sinal pago", true, "R$ 230,00")).toBe("Cobrar o restante (R$ 230,00) até 30/12");
    expect(descontoAniversario({ ordem: 1, nome: "Ana", status: "Pago", dados: { "Valor do passageiro": "R$ 230,00", "Aniversariante do mês": "Sim (28/01): 10% de desconto já aplicado no site", _crm_valor_editado: true } }, 250)?.situacao).toBe("conferir");
  });
});

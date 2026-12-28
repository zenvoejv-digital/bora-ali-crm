import { describe, expect, it } from "vitest";
import { editarPassageiro } from "@/lib/editar-reserva";
import { arrumarCampoLista, listaDeEmbarque, resumoBancos } from "@/lib/embarque";

describe("lista de embarque editável", () => {
  it("CPF completo ganha pontos; vazio e outros documentos passam como estão", () => {
    expect(arrumarCampoLista("cpf", " 52998224725 ")).toBe("529.982.247-25");
    expect(arrumarCampoLista("cpf", "")).toBe("");
    expect(arrumarCampoLista("cpf", "5299")).toBe("5299");
    expect(arrumarCampoLista("rg", " 12.345.678-X ")).toBe("12.345.678-X");
  });
  it("apagar o RG grava vazio (e a cópia da planilha não traz de volta)", async () => {
    const linha = { id: 7, ordem: 1, tipo: "Contratante", cliente_id: 3, dados: { RG: "123", CPF: "x", Nome: "Ana" } };
    let gravado: Record<string, unknown> = {};
    const admin = { from: () => ({
      select: () => ({ eq: () => ({ order: async () => ({ data: [linha] }), maybeSingle: async () => ({ data: linha }) }) }),
      update: (u: Record<string, unknown>) => ({ eq: async () => { gravado = u; return { error: null }; } }),
    }) };
    await editarPassageiro(admin as never, "BA-TESTE", 1, { RG: "" });
    expect(gravado).toMatchObject({ dados: { RG: "", CPF: "x", Nome: "Ana", _crm_editado: { RG: "" } } });
  });
  it("passageiro sem RG continua na lista", () => {
    const l = [{ codigo: "BA-TESTE", ordem: 1, status: "Pago", tipo: "Contratante", nome: "Ana", viagem_id: "x", total_reserva: 1, dados: { Nome: "Ana", RG: "", Nascimento: "10/05/1985" } }];
    expect(listaDeEmbarque(l)).toMatchObject([{ nome: "Ana", rg: "" }]);
  });
  const viagem = { valor: 250, data: "02/01", dataIda: "2027-01-02", criancas: { isentaAte: 4, faixas: [] } };
  const pax = (ordem: number, nasc: string, valor: string, assento = "") => ({ codigo: "BA-TESTE", ordem, status: "Pago", tipo: ordem === 1 ? "Contratante" : "Acompanhante de Ana", nome: `P${ordem}`, viagem_id: "x", total_reserva: null, dados: { Nome: `P${ordem}`, Nascimento: nasc, "Valor do passageiro": valor, _crm_assento: assento } });
  it("criança de colo: idade isenta e sem pagar; quem pagou ou passou da idade tem banco", () => {
    const l = listaDeEmbarque([pax(1, "10/05/1985", "R$ 250,00"), pax(2, "10/05/2024", "R$ 0,00"), pax(3, "10/05/2024", "R$ 250,00"), pax(4, "10/05/2020", "R$ 0,00"), pax(5, "10/05/1990", "R$ 0,00")], viagem);
    expect(l.map((p) => p.colo)).toEqual([false, true, false, false, false]);
    expect(resumoBancos(l, 5)).toMatchObject({ precisa: 4, colo: 1, semAssento: 4, sobra: 1 });
  });
  it("bancos vazios, repetidos, COLO escrito à mão e colo com assento dado pelo gestor", () => {
    expect(["07", " colo ", "12a", "0"].map((x) => arrumarCampoLista("assento", x))).toEqual(["7", "COLO", "12A", "0"]);
    const r = resumoBancos([{ assento: "1", colo: false }, { assento: "1", colo: false }, { assento: "COLO", colo: false }, { assento: "3", colo: true }], 4);
    expect(r).toMatchObject({ precisa: 3, colo: 1, semAssento: 0, vazios: ["2", "4"], sobra: 1, repetidos: ["1"] });
    expect(resumoBancos([], null).sobra).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  contarOcupadas,
  dataTextoAuto,
  datasDaPlanilha,
  deViagemDaPlanilha,
  diaAuto,
  escreverFaixas,
  idSugerido,
  lerFaixas,
  mesAuto,
  paraSite,
  type ViagemAgenda,
} from "@/lib/viagens";

const hoje = "2026-12-16";

describe("agenda de viagens", () => {
  it("texto, dia e mês automáticos", () => {
    expect(dataTextoAuto("2027-01-02")).toBe("02/01");
    expect(dataTextoAuto("2027-01-30", "2027-01-31")).toBe("30 e 31/01");
    expect(dataTextoAuto("2026-12-30", "2027-01-02")).toBe("30/12 a 02/01");
    expect(dataTextoAuto("2027-02-13", "2027-02-17")).toBe("13 a 17/02");
    expect(diaAuto("2027-01-02")).toBe("Sábado");
    expect(diaAuto("2027-01-30", "2027-01-31")).toBe("Sábado a Domingo");
    expect(mesAuto("2027-03-05")).toBe("Março");
    expect(idSugerido("São Thomé das Letras", "2027-02-27")).toBe("sao-thome-das-letras-fev-27");
  });

  it("datas da planilha ganham o ano certo", () => {
    expect(datasDaPlanilha("30/12", "Dezembro", hoje)).toEqual({ ida: "2026-12-30", volta: null });
    expect(datasDaPlanilha("02/01", "Janeiro", hoje)).toEqual({ ida: "2027-01-02", volta: null });
    expect(datasDaPlanilha("30 e 31/01", "Janeiro", hoje)).toEqual({ ida: "2027-01-30", volta: "2027-01-31" });
    expect(datasDaPlanilha("31/12 e 01/01", "Dezembro", hoje)).toEqual({ ida: "2026-12-31", volta: "2027-01-01" });
    // mês recém-passado continua neste ano (viagem que acabou de acontecer)
    expect(datasDaPlanilha("20/11", "Novembro", hoje)).toEqual({ ida: "2026-11-20", volta: null });
  });

  it("valores de criança: lê e escreve", () => {
    const f = lerFaixas("5 a 7 anos: 199,99\n8 a 11 = 50%\na partir de 12: 1.200,00", 230);
    expect(f).toEqual([
      { de: 5, ate: 7, valor: 199.99 },
      { de: 8, ate: 11, percentual: 50 },
    ]);
    expect(escreverFaixas(f)).toBe("5 a 7 anos: 199,99\n8 a 11 anos: 50%");
    expect(lerFaixas(escreverFaixas(f), 230)).toEqual(f);
  });

  it("importa uma viagem da planilha e devolve igual para o site", () => {
    const daPlanilha = {
      id: "boraceia-bertioga-jan-02", data: "02/01", dia: "Sábado", destino: "Boracéia", categoria: "praia", valor: 230,
      obs: "Bate e volta", selo: "", mes: "Janeiro", cena: "boraceia", vagas: null, local: "Bertioga - SP", embarques: [],
      fotos: [], descricao: "", criancas: { aviso: "", faixas: [{ de: 5, ate: 7, valor: 199.99 }], isentaAte: 4 },
    };
    const linha = deViagemDaPlanilha(daPlanilha, hoje)!;
    expect(linha).toMatchObject({ id: "boraceia-bertioga-jan-02", data_ida: "2027-01-02", data_texto: null, dia: null, mes: null, criancas_isenta_ate: 4 });
    const site = paraSite({ ...linha, ativo: true } as ViagemAgenda);
    expect(site).toMatchObject({ id: daPlanilha.id, data: "02/01", dia: "Sábado", mes: "Janeiro", valor: 230, criancas: daPlanilha.criancas });
  });

  it("vagas ocupadas não contam canceladas e prazo vencido", () => {
    expect(
      contarOcupadas([
        { viagem_id: "a", status: "Sinal pago" },
        { viagem_id: "a", status: "Cancelada" },
        { viagem_id: "a", status: "Aguardando sinal" },
        { viagem_id: "b", status: "Prazo vencido" },
        { viagem_id: null, status: "Pago" },
      ]),
    ).toEqual({ a: 2 });
  });
});

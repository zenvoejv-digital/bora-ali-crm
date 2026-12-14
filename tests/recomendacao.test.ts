import { describe, expect, it } from "vitest";
import { aplicarModelo, categoriasPreferidas, faixaDoRisco, modeloPadrao, recomendar, type ViagemAgenda } from "@/lib/recomendacao";

const agenda: ViagemAgenda[] = [
  { id: "olimpia", data: "30 e 31/01", destino: "Olímpia", categoria: "fds", valor: 1200 },
  { id: "boraceia", data: "02/01", destino: "Boracéia / Bertioga", categoria: "praia", valor: 230 },
  { id: "ilhabela", data: "02/01", destino: "Ilhabela", categoria: "praia", valor: 250 },
  { id: "beto", data: "14/02", destino: "Beto Carrero", categoria: "parques", valor: 499.9 },
  { id: "aparecida", data: "21/02", destino: "Aparecida do Norte", categoria: "passeios", valor: 150 },
];

describe("recomendação", () => {
  it("categoria preferida pelo histórico (acento e nome parcial batem)", () => {
    expect(categoriasPreferidas(["Boraceia", "Guarujá", "Aparecida do Norte"], agenda)).toEqual(["praia", "passeios"]);
  });

  it("recomenda a primeira da categoria preferida que ainda não fez", () => {
    expect(recomendar(agenda, ["Boracéia"])?.id).toBe("ilhabela");
  });

  it("já fez todas da categoria → passa para a próxima da ordem padrão", () => {
    expect(recomendar(agenda, ["Boracéia / Bertioga", "Ilhabela"])?.id).toBe("beto");
  });

  it("sem histórico → primeira praia da agenda", () => {
    expect(recomendar(agenda, [])?.id).toBe("boraceia");
  });

  it("agenda vazia → nada", () => {
    expect(recomendar([], ["Ilhabela"])).toBeNull();
  });

  it("faixas de tempo", () => {
    expect(faixaDoRisco("Novo")).toBe("recentes");
    expect(faixaDoRisco("Em risco")).toBe("risco");
    expect(faixaDoRisco("Sem viagens")).toBe("sem-viagens");
  });

  it("mensagem: saudade para quem sumiu, com variáveis preenchidas", () => {
    const m = aplicarModelo(modeloPadrao("risco"), { nome: "MARIA souza", ultimoDestino: "Boracéia", viagem: agenda[2] });
    expect(m).toBe("Oi, Maria! Que saudade de você nas nossas viagens! 🧡 Como você curtiu Boracéia, separamos uma que é a sua cara: *Ilhabela* em 02/01, por R$ 250,00 por pessoa. Quer que eu reserve sua vaga? — Bora Ali Excursões");
  });

  it("mensagem sem último destino usa uma ponte neutra", () => {
    const m = aplicarModelo(modeloPadrao("recentes"), { nome: "Ana", ultimoDestino: null, viagem: agenda[1] });
    expect(m).toContain("Oi, Ana! Tudo bem? 🧡 Separamos uma viagem que é a sua cara: *Boracéia / Bertioga*");
    expect(m).not.toContain("{");
  });
});

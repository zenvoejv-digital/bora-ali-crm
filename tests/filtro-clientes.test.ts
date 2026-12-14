import { describe, expect, it } from "vitest";
import { filtrarClientes, opcoesDeViagem, viagensQueBatem } from "@/lib/filtro-clientes";

const agora = new Date("2026-12-14T15:00:00-03:00");
const c = (nome: string, nascimento: string | null, viagens: [string, string | null][], novidades = false) => ({
  nome, nascimento, aceita_novidades: novidades,
  viagensLista: viagens.map(([destino, quando]) => ({ destino, quando })),
});

const ana = c("Ana", "1990-12-20", [["Boracéia / Bertioga", "2026-01-10T12:00:00Z"], ["Ilhabela", "2027-01-02T12:00:00Z"]], true);
const beto = c("Beto", "1985-12-03", [["Campos do Jordão", "2025-07-15T12:00:00Z"]]);
const caio = c("Caio", "2000-03-10", [["Boraceia", "2025-02-01T12:00:00Z"]]);
const dani = c("Dani", null, []);
const todos = [ana, beto, caio, dani];

describe("filtro de clientes", () => {
  it("destino sem acento e sem maiúscula, só viagens já realizadas", () => {
    expect(filtrarClientes(todos, { destino: "boraceia" }, agora).map((x) => x.nome)).toEqual(["Ana", "Caio"]);
  });

  it("viagem marcada (futura) só conta com 'todas'", () => {
    expect(filtrarClientes(todos, { destino: "ilhabela" }, agora)).toEqual([]);
    expect(filtrarClientes(todos, { destino: "ilhabela", viagens: "todas" }, agora).map((x) => x.nome)).toEqual(["Ana"]);
  });

  it("ano da viagem", () => {
    expect(filtrarClientes(todos, { ano: 2025 }, agora).map((x) => x.nome)).toEqual(["Beto", "Caio"]);
    expect(filtrarClientes(todos, { destino: "boraceia", ano: 2025 }, agora).map((x) => x.nome)).toEqual(["Caio"]);
  });

  it("aniversariantes do mês em ordem do dia", () => {
    expect(filtrarClientes(todos, { mesAniversario: 12 }, agora).map((x) => x.nome)).toEqual(["Beto", "Ana"]);
  });

  it("só quem aceita novidades, combinado com outros filtros", () => {
    expect(filtrarClientes(todos, { mesAniversario: 12, novidades: true }, agora).map((x) => x.nome)).toEqual(["Ana"]);
  });

  it("sem filtros devolve todos", () => {
    expect(filtrarClientes(todos, {}, agora)).toHaveLength(4);
  });

  it("viagens que batem", () => {
    expect(viagensQueBatem(ana, { destino: "bertioga" }, agora).map((v) => v.destino)).toEqual(["Boracéia / Bertioga"]);
  });

  it("opções: destinos únicos (sem duplicar por acento) e anos", () => {
    const o = opcoesDeViagem(todos, "realizadas", agora);
    expect(o.destinos).toEqual(["Boraceia", "Boracéia / Bertioga", "Campos do Jordão"]);
    expect(o.anos).toEqual([2026, 2025]);
    expect(opcoesDeViagem(todos, "todas", agora).anos).toEqual([2027, 2026, 2025]);
  });
});

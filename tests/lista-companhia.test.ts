import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { gerarXlsx } from "@/lib/xlsx";
import { abasCompanhia, nomeArquivoCompanhia } from "@/lib/lista-companhia";

const p = (o: object = {}) => ({ nome: "Ana & José <Teste>", rg: "01.234.567-X", cpf: "012.345.678-90", nascimento: "01/02/1990", telefone: "(11) 98765-4321", embarque: "Salto · Rodoviária", embarqueGrupo: "Salto · Rodoviária", assento: "7", colo: false, ...o });

describe("lista em Excel para a companhia de ônibus", () => {
  it("1 ônibus: uma aba, com RG, e criança de colo fora da contagem", () => {
    const [a, ...resto] = abasCompanhia("Boracéia", "02/01", [{ onibus: null, linhas: [p(), p({ colo: true, assento: "", rg: "" }), p({ nome: "=1+1" })] }], false);
    expect(resto).toHaveLength(0);
    expect(a.colunas.map((c) => c.titulo)).toEqual(["Nº", "Assento", "Nome completo", "RG", "CPF", "Nascimento", "Telefone", "Embarque"]);
    expect(a.linhas.map((l) => l[0])).toEqual([1, "Colo", 2]);
    expect(a.linhas[0][3]).toBe("01.234.567-X");
    expect(a.subtitulo).toContain("Total: 2 passageiros + 1 de colo");
  });
  it("2 ônibus: uma aba para cada, e quem está sem ônibus só aparece se existir", () => {
    const abas = abasCompanhia("Ilhabela", "02/01", [{ onibus: null, linhas: [] }, { onibus: 1, linhas: [p()] }, { onibus: 2, linhas: [p()] }], true);
    expect(abas.map((a) => a.nome)).toEqual(["Ônibus 1", "Ônibus 2"]);
    const b = gerarXlsx(abas);
    expect([...b.slice(0, 4)]).toEqual([0x50, 0x4b, 3, 4]);
    const t = new TextDecoder().decode(b);
    expect(t).toContain("Ana &amp; José &lt;Teste&gt;");
    if (process.env.SALVAR_XLSX) writeFileSync(process.env.SALVAR_XLSX, b);
  });
  it("monitor sai identificado no nome", () => {
    const [a] = abasCompanhia("Ilhabela", "02/01", [{ onibus: null, linhas: [p({ nome: "Bia", monitor: true }), p({ nome: "Leo" })] }], false);
    expect(a.linhas.map((l) => l[2])).toEqual(["Bia (MONITOR)", "Leo"]);
  });
  it("nome do arquivo sem acento nem barra", () => {
    expect(nomeArquivoCompanhia("Boracéia", "02/01", 0)).toBe("Lista onibus Boraceia 02-01.xlsx");
    expect(nomeArquivoCompanhia("Ilhabela", "02/01", 2)).toBe("Lista onibus Ilhabela 02-01 onibus 2.xlsx");
  });
});

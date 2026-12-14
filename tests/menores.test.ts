import { describe, expect, it } from "vitest";
import { lerMenor, menoresDaReserva, situacaoAutorizacao } from "@/lib/menores";

const contratante = {
  nome: "Luciana Oliveira",
  telefone: "(11) 98888-7777",
  tipo: "Contratante",
  dados: { CPF: "111.222.333-44", RG: "12.345.678-9", Nascimento: "10/05/1985", "E-mail": "luciana@ex.com", "Autorização do menor": "" },
};

describe("menores nas reservas", () => {
  it("adulto não é menor", () => {
    expect(lerMenor(contratante, contratante)).toBeNull();
  });

  it("acompanhante menor com a mãe como contratante: quem assina é o contratante", () => {
    const filho = {
      nome: "Lavínia Araújo Oliveira", tipo: "Acompanhante de Luciana Oliveira",
      dados: {
        "Autorização do menor": "Menor (15 anos na viagem): autorização assinada por Luciana Oliveira, entregue no embarque",
        "Contratante é (menor)": "Pai ou mãe", "Autorização entregue": "FALSE",
        "Link da autorização": "https://drive.google.com/file/d/abc/view",
      },
    };
    const m = lerMenor(filho, contratante)!;
    expect(m).toMatchObject({ idadeNaViagem: 15, ehContratante: false, situacao: "pronta", entregue: false, firmaReconhecida: false, pdfUrl: "https://drive.google.com/file/d/abc/view" });
    expect(m.resumo).toBe("assinada por Luciana Oliveira, entregue no embarque");
    expect(m.responsavel).toMatchObject({ nome: "Luciana Oliveira", papel: "Pai ou mãe", cpf: "111.222.333-44", telefone: "(11) 98888-7777", ehContratante: true });
    expect(situacaoAutorizacao(m)).toEqual({ texto: "Entregar no embarque", tom: "alerta" });
  });

  it("contratante menor com o pai como responsável à parte", () => {
    const helena = {
      nome: "Helena Rodrigues", tipo: "Contratante",
      dados: {
        "Autorização do menor": "Menor (16 anos na viagem): autorização assinada por Jose Rodrigues Carlos (pai), entregue no embarque",
        "Contratante é (menor)": "Viaja só com o grupo", "Autorização entregue": "TRUE",
        "Responsável (nome)": "Jose Rodrigues Carlos", "Responsável é": "Pai", "Responsável (CPF)": "269.863.818-40",
        "Responsável (RG)": "307207572", "Responsável (telefone)": "(11) 97401-6990", "Responsável (nascimento)": "01/03/1978",
        "Responsável (e-mail)": "jose@ex.com",
      },
    };
    const m = lerMenor(helena, helena)!;
    expect(m.ehContratante).toBe(true);
    expect(m.vinculo).toBe("Viaja só com o grupo");
    expect(m.responsavel).toMatchObject({ nome: "Jose Rodrigues Carlos", papel: "Pai", rg: "307207572", ehContratante: false });
    expect(situacaoAutorizacao(m)).toEqual({ texto: "Autorização entregue ✓", tom: "ok" });
  });

  it("firma reconhecida e pendência", () => {
    const comFirma = { nome: "Ana", tipo: "Acompanhante de X", dados: { "Autorização do menor": "Menor (12 anos na viagem): autorização assinada por Bia Souza (mãe), com firma reconhecida, entregue no embarque", "Contratante é (menor)": "Outra pessoa", "Responsável (nome)": "Bia Souza" } };
    expect(lerMenor(comFirma, contratante)!.firmaReconhecida).toBe(true);
    const pend = { nome: "Caio", tipo: "Acompanhante de X", dados: { "Autorização do menor": "Menor (1 ano na viagem): autorização PENDENTE, falta CPF do responsável (AF), RG do responsável (AG)", "Link da autorização": "https://drive.google.com/x" } };
    const m = lerMenor(pend, contratante)!;
    expect(m).toMatchObject({ idadeNaViagem: 1, situacao: "pendente", falta: "CPF do responsável (AF), RG do responsável (AG)", pdfUrl: "" });
    expect(situacaoAutorizacao(m).tom).toBe("pendente");
  });

  it("link que não é do Google Drive é ignorado", () => {
    const x = { nome: "Z", tipo: "Acompanhante", dados: { "Autorização do menor": "Menor (10 anos na viagem): autorização assinada por Y, entregue no embarque", "Link da autorização": "https://site-estranho.com/a.pdf" } };
    expect(lerMenor(x, contratante)!.pdfUrl).toBe("");
  });

  it("menores da reserva", () => {
    const linhas = [contratante, { nome: "Isaac", tipo: "Acompanhante", dados: { "Autorização do menor": "Menor (17 anos na viagem): autorização assinada por Luciana Oliveira, entregue no embarque", "Contratante é (menor)": "Pai ou mãe" } }];
    expect(menoresDaReserva(linhas).map((m) => m.nome)).toEqual(["Isaac"]);
  });
});

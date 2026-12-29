import { describe, expect, it } from "vitest";
import { aguardandoSinal, arquivoContatos, contatosDaViagem, linkDoGrupo, mensagemConvite, nomeDoArquivo, nomeDoGrupo, telefoneLegivel } from "@/lib/grupos-whatsapp";

const p = (codigo: string, nome: string, telefone: string, contratante = true) => ({ codigo, nome, telefone, contratante, status: "Pago" });

describe("grupo do WhatsApp da viagem", () => {
  it("todos os números juntos, um contato por número, com o nome do contratante", () => {
    const { contatos } = contatosDaViagem([p("A", "Filho", "(11) 98765-4321", false), p("A", "Ana", "11987654321"), p("B", "Bia", "11 91111-2222")]);
    expect(contatos.map((c) => [c.nome, c.telefone, c.pessoas.length])).toEqual([["Ana", "5511987654321", 2], ["Bia", "5511911112222", 1]]);
  });
  it("só avisa falta de telefone quando ninguém da reserva tem", () => {
    expect(contatosDaViagem([p("A", "Ana", "11987654321"), p("A", "Filho", "", false), p("B", "Bia", "123")]).semTelefone).toEqual(["Bia"]);
  });
  it("arquivo de contatos com nome pesquisável", () => {
    const nome = nomeDoGrupo("Ilhabela", "2027-01-02");
    expect(nome).toBe("Ilhabela 02/01");
    expect(nomeDoArquivo("São Thomé 27/02")).toBe("sao-thome-27-02.vcf");
    expect(arquivoContatos(nome, [{ telefone: "5511987654321", nome: "Ana; Souza", pessoas: [] }])).toBe(
      "BEGIN:VCARD\r\nVERSION:3.0\r\nN:;Ilhabela 02/01 - Ana\\; Souza;;;\r\nFN:Ilhabela 02/01 - Ana\\; Souza\r\nTEL;TYPE=CELL:+5511987654321\r\nEND:VCARD\r\n");
    expect(telefoneLegivel("5511987654321")).toBe("+55 11 98765-4321");
  });
  it("convite por link: aceita só link de grupo e monta a mensagem", () => {
    const link = "https://chat.whatsapp.com/AbCdEf123456789";
    expect(linkDoGrupo(`Entre no meu grupo: ${link} abraço`)).toBe(link);
    expect(linkDoGrupo("https://exemplo.com/AbCdEf123456789")).toBe("");
    const m = mensagemConvite({ nome: "ANA SOUZA", destino: "Ilhabela", dataIda: "2027-01-02", link });
    expect(m).toContain("Olá, Ana!");
    expect(m).toContain("*Ilhabela* (02/01). Toque no link");
    expect(m.endsWith(link)).toBe(true);
  });
  it("reconhece quem não pagou o sinal", () => {
    expect(["Aguardando sinal", "Sinal pago", "Pago"].map(aguardandoSinal)).toEqual([true, false, false]);
  });
});

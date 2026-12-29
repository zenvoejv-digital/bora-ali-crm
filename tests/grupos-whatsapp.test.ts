import { describe, expect, it } from "vitest";
import { aguardandoSinal, arquivoContatos, gruposDeEmbarque, linkDoGrupo, mensagemConvite, nomeDoArquivo, nomeDoGrupo, telefoneLegivel } from "@/lib/grupos-whatsapp";

const p = (codigo: string, nome: string, telefone: string, embarque: string, contratante = true) =>
  ({ codigo, nome, telefone, embarque, embarqueGrupo: embarque, contratante, status: "Pago" });

describe("grupos do WhatsApp por ponto de embarque", () => {
  it("um contato por número, com o nome do contratante", () => {
    const [g] = gruposDeEmbarque([
      p("A", "Filho", "(11) 98765-4321", "Salto · Rodoviária", false),
      p("A", "Ana", "11987654321", "Salto · Rodoviária"),
      p("B", "Bia", "11 91111-2222", "Salto · Rodoviária"),
    ]);
    expect(g.contatos.map((c) => [c.nome, c.telefone, c.pessoas.length])).toEqual([["Ana", "5511987654321", 2], ["Bia", "5511911112222", 1]]);
  });
  it("mesmo ponto com rua e horário não vira outro grupo; pontos diferentes da mesma cidade, sim", () => {
    const gs = gruposDeEmbarque([
      p("A", "Ana", "11987654321", "Itu · Tenda"),
      p("B", "Bia", "11911112222", "Itu · Tenda · Avenida Nove de Julho, 897 · 05:30"),
      p("C", "Cau", "11933334444", "Itu · Cidade Nova"),
      p("D", "Duda", "11955556666", ""),
    ]);
    expect(gs.map((g) => [g.ponto, g.contatos.length])).toEqual([["Itu · Cidade Nova", 1], ["Itu · Tenda", 2], ["Sem ponto de embarque", 1]]);
  });
  it("só avisa falta de telefone quando ninguém da reserva tem", () => {
    const [g] = gruposDeEmbarque([
      p("A", "Ana", "11987654321", "Salto · Rodoviária"),
      p("A", "Filho", "", "Salto · Rodoviária", false),
      p("B", "Bia", "123", "Salto · Rodoviária"),
    ]);
    expect(g.semTelefone).toEqual(["Bia"]);
  });
  it("arquivo de contatos com nome pesquisável", () => {
    const nome = nomeDoGrupo("Ilhabela", "2027-01-02", "Itu Tenda");
    expect(nome).toBe("Ilhabela 02/01 Itu Tenda");
    expect(nomeDoArquivo("São Thomé 27/02 Salto Rodoviária")).toBe("sao-thome-27-02-salto-rodoviaria.vcf");
    const v = arquivoContatos(nome, [{ telefone: "5511987654321", nome: "Ana; Souza", pessoas: [] }]);
    expect(v).toBe("BEGIN:VCARD\r\nVERSION:3.0\r\nN:;Ilhabela 02/01 Itu Tenda - Ana\\; Souza;;;\r\nFN:Ilhabela 02/01 Itu Tenda - Ana\\; Souza\r\nTEL;TYPE=CELL:+5511987654321\r\nEND:VCARD\r\n");
    expect(telefoneLegivel("5511987654321")).toBe("+55 11 98765-4321");
  });
  it("convite por link: aceita só link de grupo e monta a mensagem", () => {
    const link = "https://chat.whatsapp.com/AbCdEf123456789";
    expect(linkDoGrupo(`Entre no meu grupo: ${link} abraço`)).toBe(link);
    expect(linkDoGrupo("https://exemplo.com/AbCdEf123456789")).toBe("");
    const m = mensagemConvite({ nome: "ANA SOUZA", destino: "Ilhabela", dataIda: "2027-01-02", ponto: "Itu · Tenda", link });
    expect(m).toContain("Olá, Ana!");
    expect(m).toContain("*Ilhabela* (02/01), embarque em *Itu · Tenda*");
    expect(m.endsWith(link)).toBe(true);
  });
  it("reconhece quem não pagou o sinal", () => {
    expect(["Aguardando sinal", "Sinal pago", "Pago"].map(aguardandoSinal)).toEqual([true, false, false]);
  });
});

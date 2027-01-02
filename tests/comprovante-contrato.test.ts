import { describe, expect, it } from "vitest";
import { conferirValor, valoresDoTexto } from "@/lib/comprovante";
import { contratoHtml, dadosContrato, nomeConfere, numeroBr, prazoQuitacao, textoQuitacao, type LinhaReserva } from "@/lib/contrato";
import { autorizacoesDaReserva } from "@/lib/autorizacao";

describe("comprovante", () => {
  it("lê valores e confere com sinal/total", () => {
    const t = "Comprovante Pix\nValor R$ 1.300,00\nTarifa R$ 0,00\nData 16/12/2026";
    expect(valoresDoTexto(t)).toEqual([1300]);
    expect(conferirValor([1300], 650, 1300)).toMatchObject({ confere: "total" });
    expect(conferirValor(valoresDoTexto("VALOR: 650,00"), 650, 1300)).toMatchObject({ confere: "sinal", texto: "✓ R$ 650,00 confere com o sinal." });
    expect(conferirValor([600], 650, 1300).texto).toMatch(/^⚠/);
    expect(conferirValor([], 650, 1300).confere).toBeNull();
  });
});

const linha = (o: Partial<LinhaReserva> & { dados: Record<string, unknown> }): LinhaReserva => ({
  codigo: "BA-T1", ordem: 1, status: "Sinal pago", tipo: "Contratante", nome: null, viagem_id: "x", total_reserva: null, ...o,
});

describe("contrato", () => {
  const linhas = [
    linha({ dados: { Nome: "Maria Souza", CPF: "529.982.247-25", Telefone: "(11) 98888-7777", Destino: "Ilhabela", Data: "02/01", Embarque: "Salto", Pagamento: "Pix", Parcelas: "1", "Total da reserva": "R$ 500,00", "Sinal (50%)": "R$ 250,00", "Sinal pago em": "16/12/2026 12:00", "Quitar até": "23/12/2026", "WhatsApp que recebeu": "5511995383275" } }),
    linha({ ordem: 2, tipo: "Acompanhante de Maria", dados: { Nome: "Ana Souza", Nascimento: "10/03/2015", Data: "02/01" } }),
    linha({ ordem: 3, tipo: "Acompanhante de Maria", status: "Cancelada", dados: { Nome: "João" } }),
  ];
  it("monta os dados como a planilha", () => {
    const d = dadosContrato(linhas, { data_ida: "2027-01-02", local: "Ilhabela - SP", inclusos: null, nao_inclusos: null, grupo_minimo: 30 } as never, "Sábado")!;
    expect(d).toMatchObject({ nome: "Maria Souza", qtd: 2, passageiros: ["Maria Souza", "Ana Souza"], total: "R$ 500,00", data: "02/01 · Sábado", destino: "Ilhabela (Ilhabela - SP)", atendente: "5511995383275", grupoMinimo: "30" });
    expect(d.forma).toBe("Pix · sinal de R$ 250,00 pago em 16/12/2026 + restante de R$ 250,00");
    expect(d.quitacao).toMatch(/^Até 23\/12\/2026 \(10 dias antes/);
    const h = contratoHtml(d);
    expect(h).toContain("<b>30</b> passageiros");
    expect(h).toContain("11. PROTEÇÃO DE DADOS PESSOAIS");
    expect(h).toContain("12. REGISTROS FOTOGRÁFICOS");
  });
  it("prazo de quitação: 10 dias antes; em cima, 2 dias sem passar da véspera", () => {
    const inicio = new Date("2027-01-02T00:00:00-03:00");
    expect(textoQuitacao(prazoQuitacao(new Date("2026-12-01T10:00:00-03:00"), inicio))).toMatch(/^Até 23\/12\/2026/);
    expect(prazoQuitacao(new Date("2026-12-28T10:00:00-03:00"), inicio)?.toISOString()).toBe("2026-12-31T02:59:00.000Z");
    expect(prazoQuitacao(new Date("2027-01-01T10:00:00-03:00"), inicio)).toBeNull();
  });
  it("nome digitado e valores", () => {
    expect(nomeConfere("maria de souza", "Maria Souza")).toBe(true);
    expect(nomeConfere("Maria", "Maria Souza")).toBe(false);
    expect(numeroBr("R$ 1.300,00")).toBe(1300);
  });
});

describe("autorização de menor", () => {
  const base = { Destino: "Ilhabela", Data: "02/01", Nome: "Maria Souza", RG: "1", CPF: "2", Telefone: "(11) 9", Embarque: "Salto" };
  it("com o pai junto não é exigida; com outra pessoa, menor de 16, é", () => {
    const comPai = autorizacoesDaReserva([
      linha({ dados: base }),
      linha({ ordem: 2, tipo: "Acompanhante de Maria", dados: { Nome: "Ana Souza", Nascimento: "10/03/2015", Data: "02/01", "Contratante é (menor)": "Pai ou mãe" } }),
    ]);
    expect(comPai).toHaveLength(1);
    expect(comPai[0]).toMatchObject({ necessariaPorLei: false, exigir: false, pendente: [] });
    expect(comPai[0].html).toContain("AUTORIZO");
    const outra = autorizacoesDaReserva([
      linha({ dados: base }),
      linha({ ordem: 2, tipo: "Acompanhante de Maria", dados: { Nome: "Ana Souza", Nascimento: "10/03/2015", Data: "02/01", "Contratante é (menor)": "Outra pessoa", _crm_autorizacao_exigir: "nao" } }),
    ]);
    expect(outra[0]).toMatchObject({ necessariaPorLei: true, exigir: false, escolhaDoGestor: false });
    expect(outra[0].pendente).toContain("nome do responsável");
  });
});

import { passageirosRepetidos, viagensRepetidasNaLista } from "@/lib/duplicados";
describe("repetidos", () => {
  it("acha viagem repetida na lista", () => {
    expect(viagensRepetidasNaLista([{ destino: "Ilhabela", data: "2026-01-10" }, { destino: "ilha bela!", data: "2026-01-10" }, { destino: "Ilhabela", data: "2026-02-10" }])).toEqual([1]);
  });
  it("acha passageiro repetido por CPF ou nome+nascimento", () => {
    const g = passageirosRepetidos([
      { codigo: "A", nome: "Ana", cpf: "529.982.247-25", nascimento: "" },
      { codigo: "B", nome: "Ana Paula", cpf: "52998224725", nascimento: "" },
      { codigo: "C", nome: "José", cpf: "", nascimento: "01/01/1990" },
      { codigo: "D", nome: "jose", cpf: "", nascimento: "01/01/1990" },
      { codigo: "E", nome: "Maria", cpf: "", nascimento: "" },
    ]);
    expect(g.map((x) => x.map((p) => p.codigo))).toEqual([["A", "B"], ["C", "D"]]);
  });
});

import { partePeloValor } from "@/lib/comprovante";
describe("parte pelo valor lido", () => {
  it("total, sinal e restante", () => {
    expect(partePeloValor([230], 115, 230, false)).toBe("total");
    expect(partePeloValor([115], 115, 230, false)).toBe("sinal");
    expect(partePeloValor([115], 115, 230, true)).toBe("restante");
    expect(partePeloValor([50], 115, 230, false)).toBeNull();
    expect(partePeloValor([], 115, 230, false)).toBeNull();
  });
});

import { leituraAtual } from "@/lib/comprovante";
describe("leitura atual", () => {
  it("aviso antigo de parte errada some quando o valor é o total", () => {
    expect(leituraAtual({ leitura: "⚠ enviado como sinal", valor: 230 }, "Pago", 115, 230)).toMatch(/^✓ R\$\s?230,00 confere com o valor total/);
    expect(leituraAtual({ leitura: "x", valor: 50 }, "Prazo vencido", 115, 230)).toMatch(/^⚠/);
    expect(leituraAtual({ leitura: "Lendo", valor: null }, "Pago", 115, 230)).toBe("Lendo");
  });
});

import { oQueFazerAtual } from "@/lib/o-que-fazer";
describe("o que fazer atual", () => {
  it("tira o prazo vencido quando pagou", () => {
    expect(oQueFazerAtual("Prazo do pagamento vencido: vaga liberada", "Pago")).toBe("");
    expect(oQueFazerAtual("Prazo do pagamento vencido: vaga liberada · Contrato não assinado: toque em \"Enviar contrato\"", "Sinal pago")).toBe("Contrato não assinado: toque em \"Enviar contrato\"");
    expect(oQueFazerAtual("Prazo do pagamento vencido: vaga liberada", "Prazo vencido")).toBe("Prazo do pagamento vencido: vaga liberada");
    expect(oQueFazerAtual("Falta o comprovante: peça ao cliente ou salve na pasta do Drive · Contrato não assinado", "Pago", true)).toBe("Contrato não assinado");
  });
});

import { conferirValor as cv } from "@/lib/comprovante";
describe("cartão com juros", () => {
  it("aceita o total com juros no cartão", () => {
    expect(partePeloValor([504.34], 230, 460, false, true)).toBe("total");
    expect(partePeloValor([504.34], 230, 460, false, false)).toBeNull();
    expect(partePeloValor([252], 230, 460, false, true)).toBe("sinal");
    expect(cv([504.34], 230, 460, "total", true).texto).toMatch(/juros do cartão \(R\$ 44,34\)/);
    expect(leituraAtual({ valor: 504.34, leitura: "⚠" }, "Pago", 230, 460, true)).toMatch(/^✓/);
    expect(partePeloValor([700], 230, 460, false, true)).toBeNull();
  });
});

import { destinatario } from "@/lib/mensagens-reserva";
describe("destinatário das mensagens", () => {
  it("menor viajando sozinho: vai para o responsável", () => {
    const d = { Nome: "Helena Santos", Telefone: "(11) 91111-1111", "Autorização do menor": "Menor (16 anos na viagem): ok", "Responsável (nome)": "Jose Carlos", "Responsável (telefone)": "(11) 97401-6990" };
    expect(destinatario({ nome: "Helena Santos", dados: d })).toEqual({ nome: "Jose Carlos", tel: "5511974016990", menor: "Helena Santos" });
  });
  it("adulto: vai para o contratante", () => {
    expect(destinatario({ nome: "Ana", dados: { Nome: "Ana Souza", Telefone: "11 98888-7777" } })).toEqual({ nome: "Ana Souza", tel: "5511988887777", menor: "" });
  });
});

import { linkCobrarVencida } from "@/lib/mensagens-reserva";
describe("cobrar reserva vencida", () => {
  it("mensagem com código, viagem, valor do sinal e link do site", () => {
    const l = { codigo: "BA-ABC123", ordem: 1, status: "Prazo vencido", tipo: "Contratante", nome: "Ana", viagem_id: null, total_reserva: 460, dados: { Nome: "Ana Souza", Telefone: "11 98888-7777", Destino: "Boracéia", Data: new Date(Date.now() + 40 * 86400_000).toISOString().slice(5, 10).split("-").reverse().join("/"), "Sinal (50%)": "R$ 230,00", "Total da reserva": "R$ 460,00", _crm_k: "kk" } };
    const u = decodeURIComponent(linkCobrarVencida("Prazo vencido", [l])).replace(/\u00a0/g, " ");
    expect(u).toContain("Código: BA-ABC123");
    expect(u).toContain("Falta pagar agora: R$ 230,00* (até [[PRAZO]])");
    expect(u).toContain("?pagar=BA-ABC123&k=kk");
    expect(u).toContain("pague em até 24 horas");
    expect(linkCobrarVencida("Pago", [l])).toBe("");
  });
});

import { tipoDoComprovante } from "@/lib/comprovante";
describe("tipo do comprovante pelo conteúdo", () => {
  it("reconhece JPG, PNG e PDF mesmo com o tipo errado", () => {
    expect(tipoDoComprovante("application/octet-stream", new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(tipoDoComprovante("", new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe("image/png");
    expect(tipoDoComprovante("image/jpeg", new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBe("application/pdf");
    expect(tipoDoComprovante("image/jpg", new Uint8Array([1, 2, 3]))).toBe("image/jpeg");
    expect(tipoDoComprovante("text/plain", new Uint8Array([1, 2, 3]))).toBe("");
  });
});

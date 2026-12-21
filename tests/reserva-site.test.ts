import { describe, expect, it } from "vitest";
import { montarLinhas, novoStatusDaLinha, prazoDoSinal, reservaSiteSchema, textoAniversario } from "@/lib/reserva-site";

const agora = new Date("2026-12-16T15:47:42Z");
const payload = {
  tipo: "reserva",
  codigo: "BA-TESTE1",
  atendente: "5511995383275",
  viagem: { id: "ilhabela-jan-02", destino: "Ilhabela", data: "02/01", dia: "Sábado", valor: 250 },
  contratante: {
    nome: "Maria Souza", rg: "12.345.678-9", cpf: "529.982.247-25", nascimento: "05/01/1990", idade: 36, telefone: "(11) 98888-7777",
    email: "maria@example.com", endereco: "Rua A, 1 - Salto/SP", cep: "13320-000", embarque: "Salto · Rodoviária", emergenciaNome: "João", emergenciaTelefone: "(11) 97777-6666", valor: 250,
    autorizacao: "", menor: null,
  },
  acompanhantes: [
    { nome: "Ana Souza", rg: "", cpf: "", nascimento: "10/03/2015", idade: 11, valor: 250, autorizacao: "Menor: autorização dos pais", menor: { vinculo: "pai", responsavel: null }, embarque: "Salto · Rodoviária" },
  ],
  pagamento: { forma: "Pix", parcelas: 1, total: 500, sinal: 250, quitar: false, agora: 250 },
  saude: "", observacoes: "Janela", aceitaNovidades: true, prazoSinal: "2026-12-17T15:47:42Z",
};

describe("reserva do site no CRM", () => {
  it("valida o envio do site", () => {
    expect(reservaSiteSchema.safeParse(payload).success).toBe(true);
    expect(reservaSiteSchema.safeParse({ ...payload, codigo: "XX-1" }).success).toBe(false);
    expect(reservaSiteSchema.safeParse({ ...payload, acompanhantes: Array(21).fill(payload.acompanhantes[0]) }).success).toBe(false);
  });

  it("monta as linhas como a planilha (uma por passageiro)", () => {
    const r = reservaSiteSchema.parse(payload);
    const { linhas, prazo } = montarLinhas(r, agora);
    expect(prazo.toISOString()).toBe("2026-12-17T15:47:42.000Z");
    expect(linhas).toHaveLength(2);
    expect(linhas[0]).toMatchObject({ ordem: 1, tipo: "Contratante", status: "Aguardando sinal", viagem_id: "ilhabela-jan-02", total_reserva: 500, valor_passageiro: 250, pagamento: "Pix" });
    expect(linhas[0].dados).toMatchObject({
      "Recebido em": "16/12/2026 12:47",
      "Total da reserva": "R$ 500,00",
      "Sinal (50%)": "R$ 250,00",
      "Prazo do sinal": "17/12/2026 12:47",
      "Aceita novidades": "Sim",
      "Pagar agora": "Sinal (50%)",
      "Aniversariante do mês": "Sim (05/01): 10% de desconto já aplicado no site",
    });
    expect(linhas[1]).toMatchObject({ ordem: 2, tipo: "Acompanhante de Maria Souza", nome: "Ana Souza", telefone: "(11) 98888-7777", embarque: "Salto · Rodoviária" });
    expect(linhas[1].dados).toMatchObject({ "Contratante é (menor)": "Pai ou mãe", "Autorização entregue": "FALSE", "Autorização do menor": "Menor: autorização dos pais" });
  });

  it("prazo do sinal: no máximo 24 h e nunca no passado", () => {
    expect(prazoDoSinal("2026-12-20T00:00:00Z", agora).toISOString()).toBe("2026-12-17T15:47:42.000Z");
    expect(prazoDoSinal("2026-12-16T10:00:00Z", agora).toISOString()).toBe("2026-12-17T15:47:42.000Z");
    expect(prazoDoSinal("2026-12-16T20:00:00Z", agora).toISOString()).toBe("2026-12-16T20:00:00.000Z");
  });

  it("aniversário no mês da viagem", () => {
    expect(textoAniversario("05/01/1990", "30 e 31/01")).toMatch(/^Sim \(05\/01\)/);
    expect(textoAniversario("05/02/1990", "02/01")).toBe("");
  });

  it("pagamento não ressuscita acompanhante cancelado", () => {
    expect(novoStatusDaLinha("Cancelada", "Acompanhante de Maria", "Sinal pago")).toBe("Cancelada");
    expect(novoStatusDaLinha("Cancelada", "Contratante", "Pago")).toBe("Pago");
    expect(novoStatusDaLinha("Aguardando sinal", "Acompanhante de Maria", "Cancelada")).toBe("Cancelada");
  });
});

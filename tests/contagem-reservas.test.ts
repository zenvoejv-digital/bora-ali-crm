import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => null }));
import { agruparReservas, agruparViagens, type LinhaReserva } from "@/lib/reservas";

const l = (ordem: number, nasc: string, valor: number): LinhaReserva => ({ codigo: "BA-A", ordem, status: "Pago", viagem_id: "v", destino: "Ilhabela", data_viagem: "02/01", tipo: ordem === 1 ? "Contratante" : "Acompanhante", nome: "N" + ordem, recebido_em: null, valor_passageiro: valor, total_reserva: 500, dados: { Nascimento: nasc } }) as unknown as LinhaReserva;

describe("contagem de passageiros por viagem", () => {
  it("criança de colo fica à parte e as somas batem com as vagas", () => {
    const viagem = { v: { id: "v", data_ida: "2027-01-02", valor: 250, criancas_isenta_ate: 4, criancas_faixas: [] } };
    const rs = agruparReservas([l(1, "10/05/1985", 250), l(2, "11/05/1985", 250), l(3, "12/08/2026", 0)], viagem);
    expect(rs[0]).toMatchObject({ lugares: 2, deColo: 1 });
    expect(agruparViagens(rs)[0]).toMatchObject({ passageiros: 2, confirmados: 2, pagos: 2, deColo: 1 });
  });
});

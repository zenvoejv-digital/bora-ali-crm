import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => null }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: {} }) }));
import { listaDeEmbarque, ocupaBanco } from "@/lib/embarque";
import { adicionarPassageiro, tirarPassageiro } from "@/lib/passageiros-reserva";
import { contarOcupadas, lerLinhasVaga } from "@/lib/viagens";

type R = Record<string, unknown> & { id: number; dados: Record<string, unknown> };
function banco(vagas: number, status = "Sinal pago") {
  const reservas: R[] = [{ id: 1, codigo: "BA-TESTE", ordem: 1, status, tipo: "Contratante", nome: "Ana Souza", viagem_id: "v", cpf: "529.982.247-25", total_reserva: 250, embarque: "Salto", dados: { Nome: "Ana Souza", Status: status, Embarque: "Salto", Telefone: "11", Nascimento: "10/05/1985", "Valor do passageiro": "R$ 250,00", "Total da reserva": "R$ 250,00", "Sinal (50%)": "R$ 125,00", _crm_k: "segredo" } }];
  const viagens = [{ id: "v", destino: "Ilhabela", data_ida: "2027-01-02", data_volta: null, valor: 250, vagas, embarques: [], criancas_isenta_ate: 4, criancas_faixas: [], fotos: [] }];
  const from = (t: string) => {
    const base = (t === "viagens" ? viagens : reservas) as unknown as R[];
    const filtros: [string, unknown][] = []; let acao: "ler" | "mudar" | "apagar" = "ler"; let novo: object = {};
    const achar = () => base.filter((l) => filtros.every(([k, v]) => l[k] === v));
    const rodar = () => {
      const l = achar();
      if (acao === "mudar") l.forEach((x) => Object.assign(x, structuredClone(novo)));
      if (acao === "apagar") l.forEach((x) => base.splice(base.indexOf(x), 1));
      return { data: structuredClone(l).map((x) => ({ ...x, colo: x.dados?._crm_colo, assento: x.dados?._crm_assento })), error: null };
    };
    const q = {
      select: () => q, order: () => q, eq: (k: string, v: unknown) => (filtros.push([k, v]), q),
      update: (u: object) => ((acao = "mudar"), (novo = u), q), delete: () => ((acao = "apagar"), q),
      insert: async (x: R) => (base.push({ ...structuredClone(x), id: base.length + 100 }), { error: null }),
      maybeSingle: async () => ({ data: rodar().data[0] ?? null }), then: (ok: (v: unknown) => void) => ok(rodar()),
    };
    return q;
  };
  return { admin: { from } as never, reservas };
}
const bebe = { colo: true, nome: "Bia Souza", nascimento: "2025-03-01", cpf: "", valor: "" };
const adulto = { colo: false, nome: "Caio Lima", nascimento: "1990-03-01", cpf: "111.444.777-35", valor: "230,00" };
const viagem = { valor: 250, data: "02/01", dataIda: "2027-01-02", criancas: { isentaAte: 4, faixas: [] } };

describe("incluir passageiro na reserva", () => {
  it("criança de colo entra marcada, mesmo com a viagem lotada, sem mudar total nem vagas", async () => {
    const { admin, reservas } = banco(1);
    expect((await adicionarPassageiro(admin, "BA-TESTE", bebe, "Gestora")).ok).toBe(true);
    expect(reservas[1]).toMatchObject({ ordem: 2, status: "Sinal pago", viagem_id: "v", nascimento: "01/03/2025", dados: { Nome: "Bia Souza", _crm_colo: true, Embarque: "Salto" } });
    expect(reservas[1].dados).not.toHaveProperty("_crm_k");
    expect(reservas[0].total_reserva).toBe(250);
    const l = listaDeEmbarque(reservas as never, viagem);
    expect(l.map((p) => [p.nome, p.colo])).toEqual([["Ana Souza", false], ["Bia Souza", true]]);
    expect(l.filter(ocupaBanco)).toHaveLength(1);
    expect(contarOcupadas([{ viagem_id: "v", status: "Pago" }, { viagem_id: "v", status: "Pago", colo: true }, { viagem_id: "v", status: "Pago", colo: true, assento: "7" }])).toEqual({ v: 2 });
  });
  it("acompanhante usa vaga e soma no total; o sinal já pago não muda", async () => {
    const { admin, reservas } = banco(2);
    const r = await adicionarPassageiro(admin, "BA-TESTE", adulto, "Gestora");
    expect(r.mensagem).toContain("R$ 480,00");
    expect(reservas[0]).toMatchObject({ total_reserva: 480, dados: { "Sinal (50%)": "R$ 125,00" } });
    expect(reservas[1]).toMatchObject({ cpf: "111.444.777-35", valor_passageiro: 230 });
    expect((await tirarPassageiro(admin, "BA-TESTE", 2, "Gestora")).ok).toBe(true);
    expect(reservas).toHaveLength(1);
    expect(reservas[0].total_reserva).toBe(250);
  });
  it("recusa: lotada, criança grande no colo, CPF repetido, data errada; e não tira quem é da reserva original", async () => {
    const { admin, reservas } = banco(1);
    expect((await adicionarPassageiro(admin, "BA-TESTE", adulto, "G")).mensagem).toContain("lotada");
    expect((await adicionarPassageiro(admin, "BA-TESTE", { ...bebe, nascimento: "2019-01-01" }, "G")).mensagem).toContain("colo vai até 4");
    expect((await adicionarPassageiro(admin, "BA-TESTE", { ...bebe, cpf: "52998224725" }, "G")).mensagem).toContain("já está nesta viagem");
    expect((await adicionarPassageiro(admin, "BA-TESTE", { ...bebe, nascimento: "0202-05-05" }, "G")).ok).toBe(false);
    expect((await tirarPassageiro(admin, "BA-TESTE", 1, "G")).ok).toBe(false);
    expect(reservas).toHaveLength(1);
  });
  it("se a consulta nova falhar, conta todo mundo", async () => {
    const l = await lerLinhasVaga(async (campos) => (campos.includes("colo") ? { data: null, error: "x" } : { data: [{ codigo: "a", viagem_id: "v", status: "Pago" }], error: null }));
    expect(contarOcupadas(l)).toEqual({ v: 1 });
  });
});

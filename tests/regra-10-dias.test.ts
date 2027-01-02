import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => null }));
const enviados: Record<string, unknown>[] = [];
vi.mock("@/lib/planilha", () => ({ reservaParaPlanilha: async (x: Record<string, unknown>) => (enviados.push(x), { ok: true, k: "kk" }) }));
import { inicioViagem, viagemEmCima } from "@/lib/contrato";
import { linkCobrarVencida } from "@/lib/mensagens-reserva";
import { aplicarRegra10Dias, type ReservaSite } from "@/lib/reserva-site";
import { registrarReserva } from "@/lib/registrar-reserva";
import { prazoDeQuitar } from "@/lib/reservas";

const reserva = (forma: string, origem: "site" | "loja" = "site") =>
  ({ origem, observacoes: "Janela", pagamento: { forma, parcelas: 6, total: 500, sinal: 250, quitar: false, agora: 250 } }) as unknown as ReservaSite;

describe("10 dias ou menos para a viagem", () => {
  beforeEach(() => void vi.useFakeTimers({ now: new Date("2027-01-02T12:00:00Z") }));
  afterEach(() => void vi.useRealTimers());

  it("vale do 10º dia antes em diante", () => {
    const em = (d: string, agora: string) => viagemEmCima(inicioViagem({ data_ida: d }, ""), new Date(agora));
    expect(em("2027-01-12", "2027-01-02T03:00:00Z")).toBe(true);
    expect(em("2027-01-12", "2027-01-02T02:59:00Z")).toBe(false);
    expect(viagemEmCima(null)).toBe(false);
  });

  it("site: cartão vira Pix à vista, valor total, com aviso ao gestor", () => {
    const r = aplicarRegra10Dias(reserva("Cartão de crédito"));
    expect(r.pagamento).toMatchObject({ forma: "Pix", parcelas: 1, quitar: true, agora: 500 });
    expect(r.observacoes).toContain("Janela [Escolheu Cartão de crédito");
    expect(aplicarRegra10Dias(reserva("Pix")).observacoes).toBe("Janela");
  });

  it("grava e manda para a planilha já como Pix à vista; viagem longe continua com cartão e sinal", async () => {
    const grava = async (data_ida: string) => {
      let linhas: { pagamento: string; dados: Record<string, unknown> }[] = [];
      const consulta = (dado: unknown) => { const q: Record<string, unknown> = {}; for (const m of ["select", "eq", "limit", "not"]) q[m] = () => q; q.maybeSingle = async () => ({ data: dado }); q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok); return q; };
      const admin = { from: (t: string) => ({ ...consulta(t === "viagens" ? { vagas: 40, data_ida, valor: 500 } : null), insert: async (l: typeof linhas) => ((linhas = l), { error: null }), update: () => consulta(null) }) };
      const envio = { ...reserva("Cartão de crédito"), codigo: "BA-TESTE1", viagem: { id: "v", destino: "X", data: data_ida.slice(5).split("-").reverse().join("/"), valor: 500 }, contratante: { nome: "Ana" }, acompanhantes: [] };
      await registrarReserva(admin as never, envio as never, JSON.stringify(envio), envio);
      return { linha: linhas[0], planilha: enviados.at(-1)!.pagamento };
    };
    const perto = await grava("2027-01-10");
    expect(perto.linha.pagamento).toBe("Pix");
    expect(perto.linha.dados["Pagar agora"]).toBe("Valor total (quitar já)");
    expect(perto.planilha).toMatchObject({ forma: "Pix", quitar: true, agora: 500 });
    const longe = await grava("2027-01-24");
    expect(longe.linha.pagamento).toBe("Cartão de crédito");
    expect(longe.planilha).toMatchObject({ forma: "Cartão de crédito", quitar: false });
  });

  it("loja: valor total, forma livre", () => {
    expect(aplicarRegra10Dias(reserva("Dinheiro", "loja")).pagamento).toMatchObject({ forma: "Dinheiro", quitar: true, agora: 500 });
  });

  it("cobrança de vencida pede o valor total, não a metade", () => {
    const l = (data: string) => ({ codigo: "BA-T1", ordem: 1, status: "Prazo vencido", tipo: "Contratante", nome: "Ana", viagem_id: null, total_reserva: 500,
      dados: { Nome: "Ana", Telefone: "11988887777", Data: data, "Total da reserva": "R$ 500,00", "Sinal (50%)": "R$ 250,00", "Pagar agora": "Sinal (50%)" } }) as never;
    const texto = (data: string) => decodeURIComponent(linkCobrarVencida("Prazo vencido", [l(data)])).replace(/\u00a0/g, " ");
    expect(texto("10/01")).toContain("Falta pagar agora: R$ 500,00");
    expect(texto("24/01")).toContain("Falta pagar agora: R$ 250,00");
  });

  it("metade paga sem prazo de quitar também gera lembrete do restante", () => {
    const d = { Data: "04/01", "Total da reserva": "R$ 960,00", "Sinal (50%)": "R$ 480,00" };
    expect(prazoDeQuitar("Sinal pago", d, 960)).toMatchObject({ restante: 480, diasParaQuitar: 2 });
  });
});

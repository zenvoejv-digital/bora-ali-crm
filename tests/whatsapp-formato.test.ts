import { describe, expect, it } from "vitest";
import { linkWhatsApp, mensagemLead, primeiroNome, telefoneWhatsApp } from "@/lib/whatsapp";
import { formatarData, formatarMoeda, tempoRelativo } from "@/lib/formato";

describe("WhatsApp", () => {
  it("normaliza telefones brasileiros", () => {
    expect(telefoneWhatsApp("(11) 98765-4321")).toBe("5511987654321");
    expect(telefoneWhatsApp("11 3333-4444")).toBe("551133334444");
    expect(telefoneWhatsApp("+55 11 98765-4321")).toBe("5511987654321");
    expect(telefoneWhatsApp("0055 11 98765-4321")).toBe("5511987654321");
    expect(telefoneWhatsApp("1234")).toBeNull();
    expect(telefoneWhatsApp(null)).toBeNull();
  });
  it("monta link com mensagem codificada", () => {
    const l = linkWhatsApp("11987654321", "Olá, Ana! Tudo bem?");
    expect(l).toBe("https://wa.me/5511987654321?text=Ol%C3%A1%2C%20Ana!%20Tudo%20bem%3F");
    expect(linkWhatsApp("", "x")).toBeNull();
  });
  it("mensagem usa o primeiro nome e o contexto", () => {
    expect(primeiroNome("WELLINGTON FELIPE")).toBe("Wellington");
    expect(mensagemLead({ nome: "maria souza", destino: "Porto Seguro" })).toContain("Olá, Maria!");
    expect(mensagemLead({ nome: "maria souza", destino: "Porto Seguro" })).toContain("Porto Seguro");
    expect(mensagemLead({ nome: "Ana", origem: "indicacao" })).toContain("última viagem");
    expect(mensagemLead({})).toMatch(/^Olá! Aqui é da Bora Ali/);
  });
});

describe("formatos", () => {
  it("moeda e data", () => {
    expect(formatarMoeda(920)).toBe("R$ 920,00");
    expect(formatarMoeda(null)).toBe("—");
    expect(formatarData("2027-01-15")).toBe("15/01/2027");
  });
  it("tempo relativo no fuso de São Paulo", () => {
    const agora = new Date("2026-12-11T15:00:00-03:00");
    expect(tempoRelativo("2026-12-11T01:00:00-03:00", agora)).toBe("hoje");
    expect(tempoRelativo("2026-12-10T23:30:00-03:00", agora)).toBe("ontem");
    expect(tempoRelativo("2026-12-01T10:00:00-03:00", agora)).toBe("há 10 dias");
    expect(tempoRelativo("2026-10-01T10:00:00-03:00", agora)).toBe("há 2 meses");
  });
});

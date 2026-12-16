import { describe, expect, it } from "vitest";
import { cpfMascarado, cpfValido, diagnosticoCpf, formatarCpf } from "@/lib/cpf";
import { gruposDuplicados, possiveisDuplicados, telefoneComparavel } from "@/lib/duplicados";

describe("CPF", () => {
  it("confere dígitos verificadores", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("52998224725")).toBe(true);
    expect(cpfValido("529.982.247-24")).toBe(false);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cpfValido("123")).toBe(false);
  });

  it("máscara enquanto digita", () => {
    expect(formatarCpf("5299")).toBe("529.9");
    expect(formatarCpf("52998224725")).toBe("529.982.247-25");
    expect(formatarCpf("529982247251")).toBe("529.982.247-25");
  });

  it("diagnóstico para o aviso", () => {
    expect(diagnosticoCpf("").estado).toBe("vazio");
    expect(diagnosticoCpf("529.982.2").mensagem).toBe("Faltam 4 números.");
    expect(diagnosticoCpf("529.982.247-25").estado).toBe("ok");
    expect(diagnosticoCpf("529.982.247-52")).toMatchObject({ estado: "invalido" });
    expect(diagnosticoCpf("000.000.000-00").mensagem).toMatch(/todos os números iguais/);
  });

  it("CPF mascarado para listas", () => {
    expect(cpfMascarado("52998224725")).toBe("529.***.***-25");
    expect(cpfMascarado(null)).toBe("");
  });
});

describe("cadastro repetido", () => {
  const josiela = { id: 1, nome: "JOSIELA DE OLIVEIRA DISSERIO", cpf: "52998224725", nascimento: "1978-11-21", telefone: "(11) 99999-6541" };
  const ana = { id: 2, nome: "Ana Lima", cpf: null, nascimento: null, telefone: "11 3333-4444" };

  it("telefone comparável ignora 55 e o 9 extra", () => {
    expect(telefoneComparavel("+55 (11) 99999-6541")).toBe(telefoneComparavel("11 9999-6541"));
  });

  it("mesmo nome (sem acento/maiúscula) e mesmo nascimento", () => {
    const d = possiveisDuplicados({ nome: "Josiela de Oliveira Disserio", cpf: null, nascimento: "1978-11-21", telefone: null }, [josiela, ana]);
    expect(d).toEqual([{ cliente: josiela, motivo: "mesmo nome e nascimento" }]);
  });

  it("mesmo CPF, mesmo nome e telefone", () => {
    expect(possiveisDuplicados({ nome: "Outra Pessoa", cpf: "529.982.247-25", nascimento: null, telefone: null }, [josiela])[0].motivo).toBe("mesmo CPF");
    expect(possiveisDuplicados({ nome: "ana lima", cpf: null, nascimento: "1990-01-01", telefone: "(11) 3333-4444" }, [ana])[0].motivo).toBe("mesmo nome e telefone");
  });

  it("homônimo com dados diferentes não é duplicado", () => {
    expect(possiveisDuplicados({ nome: "Ana Lima", cpf: null, nascimento: "1990-01-01", telefone: "11 98888-7777" }, [ana])).toEqual([]);
  });

  it("grupos já cadastrados", () => {
    const repetida = { ...josiela, id: 3, cpf: null };
    expect(gruposDuplicados([josiela, ana, repetida]).map((g) => g.map((c) => c.id))).toEqual([[1, 3]]);
  });
});

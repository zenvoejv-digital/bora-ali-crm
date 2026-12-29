import { describe, expect, it } from "vitest";
import { aplicarCadastro, nascimentoIso } from "@/lib/preencher-cadastro";

const vazio = { cpf: "1", nome: "", tel: "", nasc: "" };

describe("cadastro preenchido pelo CPF", () => {
  it("preenche só o que está vazio", () => {
    const r = aplicarCadastro({ ...vazio, tel: "(11) 90000-0000" }, {}, { nome: "Ana", tel: "(11) 91111-1111", nasc: "1985-05-10" });
    expect(r.form).toEqual({ cpf: "1", nome: "Ana", tel: "(11) 90000-0000", nasc: "1985-05-10" });
    expect(r.auto).toEqual({ nome: "Ana", nasc: "1985-05-10" });
  });
  it("trocar o CPF não mistura duas pessoas, mas guarda o que foi digitado", () => {
    const a = aplicarCadastro(vazio, {}, { nome: "Ana", tel: "1", nasc: "1985-05-10" });
    const b = aplicarCadastro({ ...a.form, tel: "digitado" }, a.auto, { nome: "Bia" });
    expect(b.form).toEqual({ cpf: "1", nome: "Bia", tel: "digitado", nasc: "" });
    expect(aplicarCadastro(b.form, b.auto, null).form).toEqual({ cpf: "1", nome: "", tel: "digitado", nasc: "" });
  });
  it("data da reserva vira data do campo", () => {
    expect(nascimentoIso("10/05/1985")).toBe("1985-05-10");
    expect(nascimentoIso("")).toBe("");
  });
});

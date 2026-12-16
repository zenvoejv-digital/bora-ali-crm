import { describe, expect, it } from "vitest";
import { destinoSeguro, isRotaPublica } from "@/lib/rotas";
import { MODULOS, modulosDoPapel, podeAcessar, isPapel } from "@/lib/permissoes";
import { corSegura, cssDaMarca, logoSegura, normalizarMarca, MARCA_PADRAO } from "@/lib/marca";
import { loginSchema } from "@/lib/validacao/login";
import { itemAtivo } from "@/components/sidebar";

describe("rotas", () => {
  it("só /login e a API pública são abertas", () => {
    expect(isRotaPublica("/login")).toBe(true);
    expect(isRotaPublica("/api/publico/orcamento")).toBe(true);
    expect(isRotaPublica("/")).toBe(false);
    expect(isRotaPublica("/clientes")).toBe(false);
    expect(isRotaPublica("/loginx")).toBe(false);
    expect(isRotaPublica("/api/privado")).toBe(false);
  });

  it("bloqueia redirecionamento aberto no ?next=", () => {
    expect(destinoSeguro("/clientes?x=1")).toBe("/clientes?x=1");
    expect(destinoSeguro("//evil.com")).toBe("/");
    expect(destinoSeguro("/\\evil.com")).toBe("/");
    expect(destinoSeguro("https://evil.com")).toBe("/");
    expect(destinoSeguro("javascript:alert(1)")).toBe("/");
    expect(destinoSeguro("/a\r\nSet-Cookie:x")).toBe("/");
    expect(destinoSeguro("/login")).toBe("/");
    expect(destinoSeguro(undefined)).toBe("/");
  });
});

describe("permissões por papel", () => {
  it("admin vê tudo", () => {
    expect(modulosDoPapel("admin")).toHaveLength(MODULOS.length);
  });
  it("gestor não vê usuários nem configurações", () => {
    expect(podeAcessar("gestor", "financeiro")).toBe(true);
    expect(podeAcessar("gestor", "usuarios")).toBe(false);
    expect(podeAcessar("gestor", "configuracoes")).toBe(false);
  });
  it("vendedor não vê financeiro, relatórios, usuários e configurações", () => {
    for (const m of ["financeiro", "relatorios", "usuarios", "configuracoes"] as const) {
      expect(podeAcessar("vendedor", m)).toBe(false);
    }
    for (const m of ["dashboard", "funil", "leads", "clientes", "reservas"] as const) {
      expect(podeAcessar("vendedor", m)).toBe(true);
    }
  });
  it("valida o texto do papel", () => {
    expect(isPapel("admin")).toBe(true);
    expect(isPapel("root")).toBe(false);
    expect(isPapel(null)).toBe(false);
  });
  it("hrefs dos módulos são únicos", () => {
    expect(new Set(MODULOS.map((m) => m.href)).size).toBe(MODULOS.length);
  });
});

describe("marca", () => {
  it("aceita só cores #RRGGBB", () => {
    expect(corSegura("#0A4D8C", "#000000")).toBe("#0A4D8C");
    expect(corSegura("red;}body{display:none", "#000000")).toBe("#000000");
    expect(corSegura("#fff", "#000000")).toBe("#000000");
  });
  it("aceita logo só por https ou caminho interno", () => {
    expect(logoSegura("https://x.com/l.png", null)).toBe("https://x.com/l.png");
    expect(logoSegura("/logo.jpg", null)).toBe("/logo.jpg");
    expect(logoSegura("http://x.com/l.png", null)).toBeNull();
    expect(logoSegura("javascript:alert(1)", null)).toBeNull();
    expect(logoSegura("//x.com/l.png", null)).toBeNull();
  });
  it("cai no padrão quando não há configuração", () => {
    expect(normalizarMarca(null)).toEqual(MARCA_PADRAO);
    expect(normalizarMarca({ cor_primaria: "#112233" }).corPrimaria).toBe("#112233");
  });
  it("CSS gerado não deixa escapar nada", () => {
    const css = cssDaMarca(normalizarMarca({ cor_primaria: "</style><script>", cor_secundaria: "#ABCDEF" }));
    expect(css).toBe(":root{--cor-primaria:#0A4D8C;--cor-secundaria:#ABCDEF;}");
  });
});

describe("validação do login", () => {
  it("normaliza e-mail", () => {
    const r = loginSchema.parse({ email: "  Gestora@Bol.com.BR ", senha: "123456" });
    expect(r.email).toBe("gestora@bol.com.br");
  });
  it("recusa e-mail inválido e senha curta", () => {
    const r = loginSchema.safeParse({ email: "nada", senha: "12" });
    expect(r.success).toBe(false);
    const campos = r.success ? [] : r.error.issues.map((i) => i.path[0]);
    expect(campos).toEqual(expect.arrayContaining(["email", "senha"]));
  });
});

describe("menu lateral", () => {
  it("marca o item ativo corretamente", () => {
    expect(itemAtivo("/", "/")).toBe(true);
    expect(itemAtivo("/clientes", "/")).toBe(false);
    expect(itemAtivo("/clientes/12", "/clientes")).toBe(true);
    expect(itemAtivo("/clientes-x", "/clientes")).toBe(false);
  });
});

describe("rotas públicas dos avisos", () => {
  it("cron, service worker e manifest abrem sem login (cron é protegido por token)", () => {
    expect(isRotaPublica("/api/cron/lembretes")).toBe(true);
    expect(isRotaPublica("/sw.js")).toBe(true);
    expect(isRotaPublica("/manifest.webmanifest")).toBe(true);
    expect(isRotaPublica("/api/push")).toBe(false);
    expect(isRotaPublica("/api/lembretes")).toBe(false);
  });
});

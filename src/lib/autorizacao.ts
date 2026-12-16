/**
 * Autorização de viagem de menor (mesma regra e mesmo texto da planilha e do site).
 * Monta, a partir das linhas da reserva, os dados que o núcleo usa e o documento para imprimir.
 */
import AUT from "@/lib/autorizacao-nucleo.js";
import { VINC_ROTULO } from "@/lib/reserva-site";
import type { LinhaReserva } from "@/lib/contrato";

type Nucleo = {
  idade: (nascIso: string, dataViagem: string, ano?: number) => number | null;
  precisaResp: (a: object) => boolean;
  exigeFirma: (a: object, idade: number) => boolean;
  texto: (a: object, f: object, idade: number) => string;
  html: (r: object, a: object) => string;
  quemAssina: (a: object, f: object) => { nome: string; papel: string; tel: string };
  CSS: string;
};
const N = AUT as unknown as Nucleo;

const t = (d: Record<string, unknown>, k: string) => String(d[k] ?? "").trim();
export function isoDe(x: unknown): string {
  const s = String(x ?? "").trim();
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}
export function chaveVinculo(rotulo: string): string {
  const x = String(rotulo || "").trim().toLowerCase();
  for (const [k, v] of Object.entries(VINC_ROTULO)) if (v.toLowerCase() === x || k === x) return k;
  return "";
}
const cidadeDe = (endereco: string) => /,\s*([^,]+?)\s*-\s*CEP/i.exec(endereco || "")?.[1] ?? "";

export type AutorizacaoMenor = {
  ordem: number;
  /** Pela regra (ECA, art. 83): menor de 16 anos sem pai, mãe ou tutor junto. */
  necessariaPorLei: boolean;
  /** O que vale: a escolha do gestor; sem escolha, a regra. */
  exigir: boolean;
  escolhaDoGestor: boolean | null;
  motivo: string;
  nome: string;
  idade: number;
  pendente: string[];
  resumo: string;
  html: string | null;
  entregue: boolean;
  quemAssina: string;
};

/** Um menor por passageiro com menos de 18 anos no dia da viagem. */
export function autorizacoesDaReserva(linhas: LinhaReserva[], diaSemana = ""): AutorizacaoMenor[] {
  const ativas = linhas.filter((l) => l.status !== "Cancelada").sort((a, b) => a.ordem - b.ordem);
  const c = ativas.find((l) => /^Contratante/.test(l.tipo ?? ""));
  const cd = c?.dados ?? {};
  const dataViagem = t(cd, "Data") || t(ativas[0]?.dados ?? {}, "Data");
  const idadeDe = (d: Record<string, unknown>) => N.idade(isoDe(d.Nascimento), dataViagem);
  const adultos = ativas.filter((l) => {
    const i = idadeDe(l.dados);
    return i != null && i >= 18;
  }).map((l) => t(l.dados, "Nome"));
  const f = {
    nome: t(cd, "Nome"), rg: t(cd, "RG"), cpf: t(cd, "CPF"), tel: t(cd, "Telefone"), nasc: isoDe(cd.Nascimento), email: t(cd, "E-mail"),
    embarque: t(cd, "Embarque"), cidade: cidadeDe(t(cd, "Endereço")), saude: t(cd, "Necessidades / saúde"), emgNome: t(cd, "Emergência (nome)"), emgTel: t(cd, "Emergência (tel.)"),
  };
  const r = { codigo: c?.codigo ?? ativas[0]?.codigo ?? "", ano: 0, v: { destino: t(cd, "Destino"), data: dataViagem, dia: diaSemana }, f, adultos };

  const out: AutorizacaoMenor[] = [];
  for (const l of ativas) {
    const d = l.dados;
    const id = idadeDe(d);
    if (id == null || id < 0 || id >= 18) continue;
    const ehContratante = /^Contratante/.test(l.tipo ?? "");
    const a = {
      contratante: ehContratante, nome: t(d, "Nome"), nasc: isoDe(d.Nascimento), rg: t(d, "RG"), cpf: t(d, "CPF"),
      dif: !!c && t(d, "Embarque") !== t(cd, "Embarque"), emb: t(d, "Embarque"),
      vinc: chaveVinculo(t(d, "Contratante é (menor)")),
      rNome: t(d, "Responsável (nome)"), rVinc: t(d, "Responsável é"), rCpf: t(d, "Responsável (CPF)"), rRg: t(d, "Responsável (RG)"),
      rTel: t(d, "Responsável (telefone)"), rNasc: isoDe(d["Responsável (nascimento)"]), rEmail: t(d, "Responsável (e-mail)"),
    };
    const falta: string[] = [];
    if (!c) falta.push("linha do contratante");
    if (!a.vinc) falta.push(ehContratante ? "com quem o menor viaja" : "quem é o contratante para o menor");
    else if (ehContratante && a.vinc === "acomp" && !adultos.length) falta.push("um acompanhante maior de idade na reserva");
    else if (N.precisaResp(a)) {
      if (a.rNome.split(/\s+/).filter(Boolean).length < 2) falta.push("nome do responsável");
      if (!a.rVinc) falta.push("responsável é mãe, pai ou tutor");
      if (!a.rCpf) falta.push("CPF do responsável");
      if (!a.rRg) falta.push("RG do responsável");
      if (!a.rTel) falta.push("telefone do responsável");
      if (!a.rNasc) falta.push("nascimento do responsável");
      if (!a.rEmail) falta.push("e-mail do responsável");
    }
    const q = N.quemAssina(a, f);
    // viaja com quem tem a guarda (pai, mãe ou tutor) = não precisa de autorização
    const comResponsavel = ehContratante ? a.vinc === "junto" : a.vinc === "pai" || a.vinc === "resp";
    const necessariaPorLei = id < 16 && !comResponsavel;
    const escolha = d._crm_autorizacao_exigir === "sim" ? true : d._crm_autorizacao_exigir === "nao" ? false : null;
    const motivo = comResponsavel
      ? "Viaja com pai, mãe ou tutor: autorização não é exigida."
      : id >= 16
        ? "Tem 16 anos ou mais: autorização não é exigida por lei."
        : "Menor de 16 anos sem pai, mãe ou tutor junto: autorização exigida por lei.";
    out.push({
      ordem: l.ordem,
      necessariaPorLei,
      exigir: escolha ?? necessariaPorLei,
      escolhaDoGestor: escolha,
      motivo,
      nome: a.nome,
      idade: id,
      pendente: falta,
      resumo: `Menor (${id} ${id === 1 ? "ano" : "anos"} na viagem): ${falta.length ? `autorização PENDENTE, falta ${falta.join(", ")}` : `autorização ${N.texto(a, f, id)}`}`,
      html: falta.length ? null : N.html(r, a),
      entregue: d._crm_autorizacao_entregue === true || String(d["Autorização entregue"]).toUpperCase() === "TRUE",
      quemAssina: q.nome,
    });
  }
  return out;
}

export function paginaAutorizacoes(codigo: string, docs: string[]): string {
  const css = N.CSS.replace("#aut-print{display:none}", "").replace(/@media print\{@page\{size:A4;margin:16mm\}[^}]*\}[^}]*\}[^}]*\}/, "@media print{@page{size:A4;margin:16mm}.barra{display:none}}");
  return (
    '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    `<title>Autorização · reserva ${codigo}</title><meta name="robots" content="noindex">` +
    `<style>body{font-family:Arial,Helvetica,sans-serif;font-size:12.5pt;line-height:1.55;color:#111;max-width:780px;margin:20px auto;padding:0 16px}${css}` +
    ".barra{position:sticky;top:0;background:#0A4D8C;color:#fff;padding:10px 14px;border-radius:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:10.5pt;margin-bottom:16px}" +
    ".barra button{background:#F47B20;color:#fff;border:0;border-radius:8px;padding:8px 12px;font-weight:bold;cursor:pointer}</style></head><body>" +
    `<div class="barra"><span>Imprima, assine e entregue no embarque.</span><button onclick="print()">Imprimir / salvar PDF</button></div>` +
    docs.join("") +
    "</body></html>"
  );
}

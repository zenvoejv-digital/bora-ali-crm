/** Mensagens de WhatsApp da reserva (mesmo texto da planilha). Puro. */
import { blocoPix } from "@/lib/pix";
import { brl, fmtDataSP, linkContratoSite, linkPagarSite, NOME_AGENCIA, numeroBr, type LinhaReserva } from "@/lib/contrato";

export function telWa(tel: unknown): string {
  let t = String(tel ?? "").replace(/\D/g, "");
  if (t.length >= 10 && t.length <= 11) t = `55${t}`;
  return /^55\d{10,11}$/.test(t) ? t : "";
}
export const linkWa = (tel: string, texto: string) => (tel ? `https://wa.me/${tel}?text=${encodeURIComponent(texto)}` : "");
const primeiro = (n: unknown) => String(n ?? "").trim().split(/\s+/)[0] ?? "";

/**
 * Para quem vão as mensagens, o contrato e a confirmação da reserva: o contratante, ou,
 * quando o contratante é menor de idade viajando sem os pais, o responsável dele.
 */
export function destinatario(c: Pick<LinhaReserva, "nome" | "dados">): { nome: string; tel: string; menor: string } {
  const d = c.dados ?? {};
  const ehMenor = /^Menor \(/.test(String(d["Autorização do menor"] ?? ""));
  const nomeResp = String(d["Responsável (nome)"] ?? "").trim();
  const telResp = telWa(d["Responsável (telefone)"]);
  const nome = String(d.Nome ?? c.nome ?? "").trim();
  if (ehMenor && nomeResp && telResp) return { nome: nomeResp, tel: telResp, menor: nome };
  return { nome, tel: telWa(d.Telefone), menor: "" };
}

export function mensagemConfirmacao(linhas: LinhaReserva[], k: string): { tel: string; texto: string } | null {
  const ativas = linhas.filter((l) => l.status !== "Cancelada").sort((a, b) => a.ordem - b.ordem);
  const c = ativas.find((l) => /^Contratante/.test(l.tipo ?? ""));
  if (!c) return null;
  const d = c.dados;
  const pago = c.status === "Pago";
  const para = destinatario(c);
  let texto =
    `Olá, ${primeiro(para.nome)}! Aqui é da ${NOME_AGENCIA} 💙🧡\n\n` +
    (para.menor
      ? `${pago ? "Recebemos o pagamento total" : "Recebemos o sinal"} e a *reserva de ${primeiro(para.menor)} está confirmada!* ✅\n\n`
      : `${pago ? "Recebemos o pagamento total" : "Recebemos o seu sinal"} e a sua *reserva está confirmada!* ✅\n\n`) +
    `*Código:* ${c.codigo}\n*Destino:* ${d.Destino}\n*Data:* ${d.Data}\n*Embarque:* ${d.Embarque ?? ""}\n*Passageiros:* ${ativas.map((l) => l.dados.Nome).join(", ")}` +
    (pago ? "" : `\n\nO restante (${brl(numeroBr(d["Total da reserva"]) - numeroBr(d["Sinal (50%)"]))}) deve ser pago antes do passeio.${k ? ` Você pode pagar pelo Pix e enviar o comprovante pelo site: ${linkPagarSite(c.codigo, k)}` : ""}`) +
    "\nO horário de embarque chega por aqui antes da viagem. Qualquer dúvida, é só chamar!";
  const assinado = !!d._crm_contrato_em || /Assinado/.test(String(d.Contrato ?? ""));
  if (!assinado && k) texto += `\n\n📝 *Contrato da viagem:* para concluir, leia e assine o contrato pelo link abaixo${para.menor ? `, como responsável por ${primeiro(para.menor)}` : ""} (leva 1 minuto, dá para assinar com o dedo):\n${linkContratoSite(c.codigo, k)}`;
  return { tel: para.tel, texto };
}

export function mensagemCobrarRestante(c: LinhaReserva, quitarAte: Date | null, k = ""): string {
  const d = c.dados;
  const resta = numeroBr(d["Total da reserva"]) - numeroBr(d["Sinal (50%)"]);
  const para = destinatario(c);
  return `Olá, ${primeiro(para.nome)}! Aqui é da ${NOME_AGENCIA}. Passando para lembrar do restante da ${para.menor ? `reserva de ${primeiro(para.menor)}` : "sua reserva"} ${c.codigo} (${d.Destino}, ${d.Data}): ${brl(resta)}${quitarAte ? `, até ${fmtDataSP(quitarAte)}` : ""}.` +
    blocoPix(resta, `${c.codigo}R`) +
    (k ? `\n\nDepois de pagar, envie o comprovante direto no site (a reserva fica quitada na hora): ${linkPagarSite(c.codigo, k)}` : "\n\nAssim que pagar, é só mandar o comprovante por aqui.") + " 😊";
}

/** Cobrança do valor inteiro da reserva (ainda sem sinal): o cliente paga tudo de uma vez pelo site. */
export function mensagemCobrarTotal(c: LinhaReserva, k = ""): string {
  const d = c.dados;
  const total = numeroBr(d["Total da reserva"]);
  const para = destinatario(c);
  return `Olá, ${primeiro(para.nome)}! Aqui é da ${NOME_AGENCIA}. Sobre a ${para.menor ? `reserva de ${primeiro(para.menor)}` : "sua reserva"} ${c.codigo} (${d.Destino}, ${d.Data}): o valor total é ${brl(total)}.` +
    blocoPix(total, c.codigo) +
    (k ? `\n\nDepois de pagar, envie o comprovante direto no site, que a reserva fica quitada na hora: ${linkPagarSite(c.codigo, k, "total")}` : "\n\nAssim que pagar, é só mandar o comprovante por aqui.") + " 😊";
}

/** Botões de cobrança da reserva: restante (sinal já pago) ou valor inteiro (ainda sem sinal). */
export function linksCobranca(status: string, c: LinhaReserva | undefined, quitarAte: Date | null, k = ""): { restante: string; total: string } {
  if (!c) return { restante: "", total: "" };
  const tel = destinatario(c).tel;
  if (!tel) return { restante: "", total: "" };
  const restante = numeroBr(c.dados["Total da reserva"]) - numeroBr(c.dados["Sinal (50%)"]);
  return {
    restante: status === "Sinal pago" && restante > 0 ? linkWa(tel, mensagemCobrarRestante(c, quitarAte, k)) : "",
    total: ["Aguardando sinal", "Prazo vencido"].includes(status) && numeroBr(c.dados["Total da reserva"]) > 0 ? linkWa(tel, mensagemCobrarTotal(c, k)) : "",
  };
}

export function mensagemAutorizacao(nomeMenor: string, quemAssina: string, link: string): string {
  return `Olá, ${primeiro(quemAssina)}! Aqui é da ${NOME_AGENCIA}. Segue a autorização de viagem de ${nomeMenor}: imprima, assine${/firma/.test(link) ? " com firma reconhecida" : ""} e entregue no embarque, junto com um documento com foto do(a) menor.\n${link}`;
}

/** Link do WhatsApp com a confirmação e o contrato para assinar (só depois do pagamento e se ainda não assinou). */
export function linkEnviarContrato(status: string, linhas: LinhaReserva[]): string {
  if (status !== "Sinal pago" && status !== "Pago") return "";
  const c = linhas.find((l) => /^Contratante/.test(l.tipo ?? ""));
  if (!c) return "";
  const d = c.dados as Record<string, unknown>;
  if (d._crm_contrato_em || /Assinado/.test(String(d.Contrato ?? ""))) return "";
  const k = String(d._crm_k ?? "");
  if (!k) return "";
  const m = mensagemConfirmacao(linhas, k);
  return m?.tel ? linkWa(m.tel, m.texto) : "";
}

/** Marca trocada, na hora do clique, pelo prazo de 24 horas ("20/12 às 16:10"). */
export const PRAZO_COBRANCA = "[[PRAZO]]";

/** "20/12 às 16:10": daqui a 24 horas, no horário de Brasília. */
export function prazo24h(agora = new Date()): string {
  const f = new Date(agora.getTime() + 24 * 3600_000);
  const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(f);
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(f);
  return `${dia} às ${hora}`;
}

/**
 * Reserva vencida sem pagamento: cobra pelo WhatsApp (para o responsável, se o contratante for menor)
 * o valor que falta para garantir a vaga, com o link do site para pagar e mandar o comprovante.
 */
export function linkCobrarVencida(status: string, linhas: LinhaReserva[]): string {
  if (status !== "Prazo vencido" && status !== "Cancelada") return "";
  const c = linhas.find((l) => /^Contratante/.test(l.tipo ?? ""));
  if (!c) return "";
  const d = c.dados as Record<string, unknown>;
  const para = destinatario(c);
  if (!para.tel) return "";
  const total = numeroBr(d["Total da reserva"]) || numeroBr(c.total_reserva);
  const sinal = numeroBr(d["Sinal (50%)"]);
  const sinalPago = !!(d._crm_pago_em || String(d["Sinal pago em"] ?? ""));
  const quitaJa = /^Valor total/.test(String(d["Pagar agora"] ?? ""));
  const valor = sinalPago ? total - sinal : quitaJa || !sinal ? total : sinal;
  const k = String(d._crm_k ?? "");
  const reserva = `${c.codigo} · ${d.Destino ?? ""}${d.Data ? `, ${d.Data}` : ""}`;
  const linkExtra = String(d["Link de pagamento"] ?? "").trim();
  const texto =
    `Olá, ${primeiro(para.nome)}! Aqui é da ${NOME_AGENCIA}. ${para.menor ? `Há uma reserva de ${primeiro(para.menor)}` : "Você tem uma reserva"} em aberto (${reserva}) com a gente, no valor de ${brl(valor)}. ` +
    `Para ter ${para.menor ? "a vaga" : "sua vaga"}, finalize o pagamento em até 24 horas (até ${PRAZO_COBRANCA}) e envie o comprovante no site.` +
    blocoPix(valor, sinalPago ? `${c.codigo}R` : c.codigo) +
    (k ? `\n\n💳 Envio do comprovante (e o Pix de novo, se precisar):\n${linkPagarSite(c.codigo, k)}` : "") +
    (/^https:\/\//.test(linkExtra) ? `\n\nOu pague pelo link: ${linkExtra}` : "");
  return linkWa(para.tel, texto);
}

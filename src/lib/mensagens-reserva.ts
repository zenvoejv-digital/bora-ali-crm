/** Mensagens de WhatsApp da reserva (mesmo texto da planilha). Puro. */
import { restanteAPagar } from "@/lib/pagamentos";
import { sinalJaPago } from "@/lib/comprovante";
import { blocoPix } from "@/lib/pix";
import { mesesAte, textoIdade } from "@/lib/menores";
import { inicioViagem, viagemEmCima } from "@/lib/contrato";
import { brl, fmtDataSP, linkContratoSite, linkPagarSite, NOME_AGENCIA, numeroBr, type LinhaReserva } from "@/lib/contrato";
import { formatoData } from "@/lib/intl";

export function telWa(tel: unknown): string {
  let t = String(tel ?? "").replace(/\D/g, "");
  if (t.length >= 10 && t.length <= 11) t = `55${t}`;
  return /^55\d{10,11}$/.test(t) ? t : "";
}
export const linkWa = (tel: string, texto: string) => (tel ? `https://wa.me/${tel}?text=${encodeURIComponent(texto)}` : "");
const primeiro = (n: unknown) => {
  const p = String(n ?? "").trim().split(/\s+/)[0] ?? "";
  // "ISABELE" → "Isabele" (nome digitado todo em maiúsculas)
  return p && p === p.toUpperCase() ? p.charAt(0) + p.slice(1).toLowerCase() : p;
};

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

/** Forma de pagamento escolhida, no mesmo formato do resumo que chega no WhatsApp ao reservar. */
export function textoPagamento(d: Record<string, unknown>): string {
  const forma = String(d.Pagamento ?? "").trim() || "Pix";
  const parc = Number(String(d.Parcelas ?? "").replace(/\D/g, "")) || 1;
  const total = numeroBr(d["Total da reserva"]);
  const sinal = numeroBr(d["Sinal (50%)"]);
  const quita = /^Valor total/.test(String(d["Pagar agora"] ?? ""));
  return `${/cr[eé]dito/i.test(forma) && parc > 1 ? `Cartão de crédito em ${parc}x` : forma} · ` +
    (quita ? `valor total (${brl(total)})` : `sinal de 50% (${brl(sinal)}), restante até 10 dias antes`);
}

/**
 * Mensagem de cobrança no formato do resumo da reserva: nome, código, WhatsApp, viagem, valor e pagamento,
 * depois quanto falta agora, o Pix copia e cola desse valor e o link para mandar o comprovante no site.
 */
function mensagemCobranca(c: LinhaReserva, o: { linhas?: LinhaReserva[]; titulo: string; falta: number; ate?: string; txid: string; k: string; valor?: "total"; extra?: string }): string {
  const d = c.dados as Record<string, unknown>;
  const para = destinatario(c);
  const linhas = [
    `Olá, ${primeiro(para.nome)}! Aqui é da ${NOME_AGENCIA} 💙🧡`,
    "",
    `*${o.titulo}*`,
    `Nome: ${String(d.Nome ?? c.nome ?? "").trim()}`,
    `Código: ${c.codigo}`,
    `WhatsApp: ${String(d.Telefone ?? "").trim()}`,
    `Viagem: ${[d.Destino, d.Data].filter(Boolean).join(" · ")}`,
    ...linhasAcompanhantes(o.linhas ?? []),
    `Valor: ${brl(numeroBr(d["Total da reserva"]))}`,
    // cobrando o valor inteiro (viagem em cima da hora), não fala em sinal
    `Pagamento: ${textoPagamento(o.falta > 0 && o.falta === numeroBr(d["Total da reserva"]) ? { ...d, "Pagar agora": "Valor total" } : d)}`,
    "",
    `*Falta pagar agora: ${brl(o.falta)}*${o.ate ? ` (até ${o.ate})` : ""}`,
  ];
  if (o.extra) linhas.push(o.extra);
  return linhas.join("\n") + blocoPix(o.falta, o.txid) +
    (o.k ? `\n\nDepois de pagar, envie o comprovante pelo site (a reserva é confirmada na hora):\n${linkPagarSite(c.codigo, o.k, o.valor)}` : "\n\nDepois de pagar, é só mandar o comprovante por aqui.");
}

/** Acompanhantes para a mensagem: idade (menor), criança de colo isenta ou o valor de cada um. */
export function linhasAcompanhantes(linhas: LinhaReserva[]): string[] {
  const acs = linhas.filter((l) => !/^Contratante/.test(l.tipo ?? "") && l.status !== "Cancelada").sort((a, b) => a.ordem - b.ordem);
  if (!acs.length) return [];
  return [`Acompanhantes (${acs.length}):`, ...acs.map((l) => {
    const d = l.dados as Record<string, unknown>;
    const idTxt = String(d.Idade ?? "").replace(/\D/g, "");
    const idade = idTxt ? Number(idTxt) : null; // bebê com 0 ano também mostra a idade
    const nome = `${String(d.Nome ?? l.nome ?? "").trim()}${idade != null && idade < 18 ? ` (${textoIdade(idade, idade === 0 ? mesesAte(String(d.Nascimento ?? ""), String(d.Data ?? "")) : null)})` : ""}`;
    const valor = numeroBr(d["Valor do passageiro"]);
    if (!(valor > 0)) return `• ${nome} · criança de colo, isenta pela idade`;
    return `• ${nome} · ${idade != null && idade < 12 ? "criança, " : ""}${brl(valor)}`;
  })];
}

/** Prazo do sinal gravado na reserva ("23/12 às 17:35"), ou vazio. */
function prazoDoSinal(d: Record<string, unknown>): string {
  const iso = String(d._crm_prazo ?? "");
  const dt = iso ? new Date(iso) : null;
  if (dt && !isNaN(dt.getTime())) {
    const dia = formatoData("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(dt);
    const hora = formatoData("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(dt);
    return `${dia} às ${hora}`;
  }
  const t = String(d["Prazo do sinal"] ?? "").trim();
  const m = /^(\d{2}\/\d{2})\/\d{4}\s+(\d{1,2}:\d{2})/.exec(t);
  return m ? `${m[1]} às ${m[2]}` : t;
}

export function mensagemCobrarRestante(c: LinhaReserva, quitarAte: Date | null, k = "", linhas: LinhaReserva[] = []): string {
  const d = c.dados;
  const resta = restanteAPagar(d as Record<string, unknown>, numeroBr(d["Total da reserva"]), numeroBr(d["Sinal (50%)"]));
  return mensagemCobranca(c, { linhas, titulo: "Restante da sua reserva", falta: resta, ate: quitarAte ? fmtDataSP(quitarAte) : "", txid: `${c.codigo}R`, k, extra: "Sinal já recebido ✓ Falta só o restante para a viagem ficar quitada." });
}

/** Cobrança do valor inteiro da reserva (ainda sem sinal): o cliente paga tudo de uma vez pelo site. */
export function mensagemCobrarTotal(c: LinhaReserva, k = "", linhas: LinhaReserva[] = []): string {
  const d = c.dados as Record<string, unknown>;
  return mensagemCobranca(c, { linhas, titulo: "Sua reserva", falta: numeroBr(d["Total da reserva"]), ate: prazoDoSinal(d), txid: c.codigo, k, valor: "total" });
}

/** Cobrança do sinal (reserva aguardando, cliente escolheu pagar o sinal agora). */
export function mensagemCobrarSinal(c: LinhaReserva, k = "", linhas: LinhaReserva[] = []): string {
  const d = c.dados as Record<string, unknown>;
  return mensagemCobranca(c, { linhas, titulo: "Sua reserva", falta: numeroBr(d["Sinal (50%)"]), ate: prazoDoSinal(d), txid: c.codigo, k, extra: "Com o sinal pago, a sua vaga fica garantida." });
}

/** Viagem daqui a 10 dias ou menos: não existe mais a opção de sinal, só o valor inteiro. */
function faltam10Dias(d: Record<string, unknown>): boolean {
  return viagemEmCima(inicioViagem(null, String(d.Data ?? "")));
}

/** Botões de cobrança: restante (sinal pago), sinal (aguardando, se escolheu sinal) ou valor inteiro (sem sinal). */
export function linksCobranca(status: string, c: LinhaReserva | undefined, quitarAte: Date | null, k = "", linhas: LinhaReserva[] = []): { restante: string; total: string; sinal: string } {
  const vazio = { restante: "", total: "", sinal: "" };
  if (!c) return vazio;
  const tel = destinatario(c).tel;
  if (!tel) return vazio;
  const d = c.dados as Record<string, unknown>;
  const total = numeroBr(d["Total da reserva"]);
  const sinal = numeroBr(d["Sinal (50%)"]);
  const quita = /^Valor total/.test(String(d["Pagar agora"] ?? ""));
  const semSinal = ["Aguardando sinal", "Prazo vencido"].includes(status);
  return {
    restante: status === "Sinal pago" && restanteAPagar(d, total, sinal) > 0 ? linkWa(tel, mensagemCobrarRestante(c, quitarAte, k, linhas)) : "",
    total: semSinal && total > 0 ? linkWa(tel, mensagemCobrarTotal(c, k, linhas)) : "",
    // faltando 10 dias ou menos (prazo de quitar já passou): só o valor inteiro
    sinal: semSinal && !quita && sinal > 0 && !faltam10Dias(d) ? linkWa(tel, mensagemCobrarSinal(c, k, linhas)) : "",
  };
}

export function mensagemAutorizacao(nomeMenor: string, quemAssina: string, link: string): string {
  return `Olá, ${primeiro(quemAssina)}! Aqui é da ${NOME_AGENCIA}. Segue a autorização de viagem de ${nomeMenor}: imprima, assine${/firma/.test(link) ? " com firma reconhecida" : ""} e entregue no embarque, junto com um documento com foto do(a) menor.\n${link}`;
}

/**
 * Reserva feita na loja: o gestor recebe o pagamento ali e já manda a confirmação com o contrato
 * para o WhatsApp do cliente. O texto sai como se a reserva já estivesse com o novo status.
 */
export function linksPagoNaLoja(status: string, linhas: LinhaReserva[]): { sinal: string; total: string } {
  const vazio = { sinal: "", total: "" };
  if (!["Aguardando sinal", "Prazo vencido"].includes(status)) return vazio;
  const c = linhas.find((l) => /^Contratante/.test(l.tipo ?? ""));
  const k = String(c?.dados?._crm_k ?? "");
  if (!c || !k) return vazio;
  const com = (novo: string) => {
    const m = mensagemConfirmacao(linhas.map((l) => (l.status === "Cancelada" ? l : { ...l, status: novo })), k);
    return m?.tel ? linkWa(m.tel, m.texto) : "";
  };
  const quita = /^Valor total/.test(String(c.dados["Pagar agora"] ?? ""));
  return { sinal: quita ? "" : com("Sinal pago"), total: com("Pago") };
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
  const dia = formatoData("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(f);
  const hora = formatoData("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(f);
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
  const sinalPago = sinalJaPago(status, d);
  const quitaJa = /^Valor total/.test(String(d["Pagar agora"] ?? "")) || faltam10Dias(d);
  const valor = sinalPago ? total - sinal : quitaJa || !sinal ? total : sinal;
  const k = String(d._crm_k ?? "");
  const linkExtra = String(d["Link de pagamento"] ?? "").trim();
  const texto =
    mensagemCobranca(c, {
      linhas,
      titulo: `Reserva em aberto${para.menor ? ` de ${primeiro(para.menor)}` : ""}`,
      falta: valor,
      ate: PRAZO_COBRANCA,
      txid: sinalPago ? `${c.codigo}R` : c.codigo,
      k,
      valor: !sinalPago && (quitaJa || !sinal) ? "total" : undefined,
      extra: `O prazo encerrou. Para ter ${para.menor ? "a vaga" : "sua vaga"}, pague em até 24 horas e envie o comprovante.`,
    }) +
    (/^https:\/\//.test(linkExtra) ? `\n\nOu pague pelo link: ${linkExtra}` : "");
  return linkWa(para.tel, texto);
}

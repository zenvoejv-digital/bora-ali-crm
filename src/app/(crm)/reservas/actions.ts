"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { exigirModulo } from "@/lib/sessao";
import { STATUS_RESERVA, type StatusReserva } from "@/lib/reserva-site";
import { anotar, apagarComprovante, excluirReservaPerdida, linhasDaReserva, mudarStatus, novoPrazo, receberComprovante } from "@/lib/reserva-servidor";
import { reservaSiteSchema } from "@/lib/reserva-site";
import { registrarReserva } from "@/lib/registrar-reserva";
import { adicionarPassageiro, tirarPassageiro, type NovoPassageiro } from "@/lib/passageiros-reserva";
import { cpfValido, formatarCpf, soDigitos } from "@/lib/cpf";
import { nascimentoIso } from "@/lib/preencher-cadastro";
import { religarCartao } from "@/lib/refazer-reserva";
import { lerValorDigitado } from "@/lib/valores-reserva";
import { CAMPOS_EDITAVEIS, editarPassageiro, editarValores, type Edicao } from "@/lib/editar-reserva";
import { MAX_COMPROVANTE, TIPOS_COMPROVANTE, ehParte, NOME_PARTE, tipoDoComprovante } from "@/lib/comprovante";

/**
 * Muda o status da reserva no CRM (todos os passageiros) e leva para a planilha, que confirma a reserva
 * para o cliente, calcula o prazo de quitação e atualiza os grupos. Se a planilha não responder,
 * o CRM tenta de novo a cada 5 minutos e a cópia da planilha não desfaz a mudança.
 */
export async function mudarStatusReserva(codigo: string, status: string): Promise<{ ok: boolean; mensagem: string }> {
  const perfil = await exigirModulo("reservas");
  if (perfil.papel === "vendedor") return { ok: false, mensagem: "Só admin ou gestor muda o status da reserva." };
  if (!/^BA-[A-Z0-9]{4,8}$/.test(codigo)) return { ok: false, mensagem: "Reserva inválida." };
  if (!(STATUS_RESERVA as readonly string[]).includes(status)) return { ok: false, mensagem: "Status inválido." };
  const novo = status as StatusReserva;

  // confere que a pessoa logada enxerga a reserva (RLS) antes de usar a chave do servidor
  const supabase = await createClient();
  const { data: linhas } = await supabase.from("reservas").select("id").eq("codigo", codigo).limit(1);
  if (!linhas?.length) return { ok: false, mensagem: "Reserva não encontrada." };

  const admin = createAdminClient();
  if (!admin) return { ok: false, mensagem: "Servidor sem configuração." };
  await mudarStatus(admin, codigo, novo, perfil.nome);
  revalidatePath("/reservas");
  revalidatePath(`/reservas/${codigo}`);
  revalidatePath("/clientes/[id]", "page");
  revalidatePath("/pacotes");
  return {
    ok: true,
    mensagem: novo === "Sinal pago" || novo === "Pago" ? "Status salvo. Mande a confirmação ao cliente pelo WhatsApp." : "Status salvo.",
  };
}

const CODIGO = /^BA-[A-Z0-9]{4,8}$/;

async function contratanteDe(codigo: string) {
  const admin = createAdminClient();
  if (!admin) throw new Error("Servidor sem configuração.");
  const linhas = await linhasDaReserva(admin, codigo);
  return { admin, linhas, c: linhas.find((l) => /^Contratante/.test(l.tipo ?? "")) };
}

/** Gestor anexa o comprovante que chegou pelo WhatsApp (fica guardado no CRM). */
export async function anexarComprovante(_: { ok: boolean; mensagem: string } | null, dados: FormData): Promise<{ ok: boolean; mensagem: string }> {
  const perfil = await exigirModulo("reservas");
  const codigo = String(dados.get("codigo") ?? "");
  const arq = dados.get("arquivo");
  if (!CODIGO.test(codigo)) return { ok: false, mensagem: "Reserva inválida." };
  if (!(arq instanceof File) || !arq.size) return { ok: false, mensagem: "Escolha a foto ou o PDF do comprovante." };
  if (arq.size > MAX_COMPROVANTE) return { ok: false, mensagem: "Arquivo grande demais (máximo 8 MB)." };
  const bytesArq = new Uint8Array(await arq.arrayBuffer());
  // JPG, JPEG, PNG ou PDF: o tipo vem do conteúdo (celular às vezes manda o tipo errado)
  const tipo = tipoDoComprovante(arq.type, bytesArq);
  const ext = TIPOS_COMPROVANTE[tipo];
  if (!ext) return { ok: false, mensagem: "Envie foto (JPG, JPEG, PNG) ou PDF." };
  const supabase = await createClient();
  const { data: vis } = await supabase.from("reservas").select("id").eq("codigo", codigo).limit(1);
  if (!vis?.length) return { ok: false, mensagem: "Reserva não encontrada." };
  const admin = createAdminClient();
  if (!admin) return { ok: false, mensagem: "Servidor sem configuração." };
  const parteTxt = String(dados.get("parte") ?? "");
  const r = await receberComprovante(admin, codigo, bytesArq, tipo, ext, perfil.nome, "crm", ehParte(parteTxt) ? parteTxt : undefined);
  revalidatePath(`/reservas/${codigo}`);
  revalidatePath("/reservas");
  revalidatePath("/clientes/[id]", "page");
  if (!r.ok) return { ok: false, mensagem: "Não foi possível guardar o comprovante." };
  if (!r.parte) return { ok: true, mensagem: `Comprovante guardado na reserva. ${r.leitura} A situação não mudou: escolha o que fazer.` };
  return { ok: true, mensagem: `Comprovante do ${NOME_PARTE[r.parte]} guardado na reserva. ${r.leitura} Situação: ${r.status}.` };
}

/** Gestor conferiu o Pix no Bradesco. */
export async function marcarPixConferido(codigo: string, conferido: boolean, parte: "sinal" | "restante" = "sinal"): Promise<void> {
  const perfil = await exigirModulo("reservas");
  if (perfil.papel === "vendedor" || !CODIGO.test(codigo)) return;
  const { admin, c } = await contratanteDe(codigo);
  const em = new Date().toISOString();
  if (c) await anotar(admin, c.id, parte === "restante"
    ? { _crm_restante_conferido: conferido, _crm_restante_conferido_por: perfil.nome, _crm_restante_conferido_em: em }
    : { _crm_pix_conferido: conferido, _crm_pix_conferido_por: perfil.nome, _crm_pix_conferido_em: em });
  revalidatePath(`/reservas/${codigo}`);
}

/** Pedir ou não a autorização de um menor (sim, não ou automático pela regra). */
export async function escolherAutorizacao(codigo: string, ordem: number, escolha: "sim" | "nao" | "auto"): Promise<void> {
  const perfil = await exigirModulo("reservas");
  if (perfil.papel === "vendedor" || !CODIGO.test(codigo)) return;
  const { admin, linhas } = await contratanteDe(codigo);
  const l = linhas.find((x) => x.ordem === ordem);
  if (!l) return;
  if (escolha === "auto") await anotar(admin, l.id, { _crm_autorizacao_por: perfil.nome }, ["_crm_autorizacao_exigir"]);
  else await anotar(admin, l.id, { _crm_autorizacao_exigir: escolha, _crm_autorizacao_por: perfil.nome });
  revalidatePath(`/reservas/${codigo}`);
}

export async function marcarAutorizacaoEntregue(codigo: string, ordem: number, entregue: boolean): Promise<void> {
  await exigirModulo("reservas");
  if (!CODIGO.test(codigo)) return;
  const { admin, linhas } = await contratanteDe(codigo);
  const l = linhas.find((x) => x.ordem === ordem);
  if (l) await anotar(admin, l.id, { _crm_autorizacao_entregue: entregue });
  revalidatePath(`/reservas/${codigo}`);
}

async function podeMexer(codigo: string) {
  const perfil = await exigirModulo("reservas");
  if (perfil.papel === "vendedor") return { erro: "Só admin ou gestor muda valores e prazos, apaga comprovantes ou exclui reservas." } as const;
  if (!CODIGO.test(codigo)) return { erro: "Reserva inválida." } as const;
  const supabase = await createClient();
  const { data } = await supabase.from("reservas").select("id").eq("codigo", codigo).limit(1);
  if (!data?.length) return { erro: "Reserva não encontrada." } as const;
  const admin = createAdminClient();
  if (!admin) return { erro: "Servidor sem configuração." } as const;
  return { perfil, admin } as const;
}

function revalidarReserva(codigo: string) {
  revalidatePath("/reservas");
  revalidatePath(`/reservas/${codigo}`);
  revalidatePath("/clientes/[id]", "page");
  revalidatePath("/pacotes");
  revalidatePath("/", "layout");
}

/** Prazo vencido (ou perto de vencer): o gestor dá um novo prazo e a reserva volta a ficar em andamento. */
export async function darNovoPrazo(codigo: string, data: string): Promise<{ ok: boolean; mensagem: string }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { ok: false, mensagem: "Escolha a nova data." };
  const p = await podeMexer(codigo);
  if ("erro" in p) return { ok: false, mensagem: p.erro ?? "Erro." };
  const r = await novoPrazo(p.admin, codigo, data, p.perfil.nome);
  revalidarReserva(codigo);
  return r;
}

/** Reserva perdida: exclui do CRM (a planilha guarda como Cancelada). */
export async function marcarPerdida(codigo: string): Promise<{ ok: boolean; mensagem: string }> {
  const p = await podeMexer(codigo);
  if ("erro" in p) return { ok: false, mensagem: p.erro ?? "Erro." };
  const r = await excluirReservaPerdida(p.admin, codigo, p.perfil.nome);
  revalidarReserva(codigo);
  return r;
}

/** Gestor mandou o contrato pelo WhatsApp: guarda a hora (o botão fica desativado por 24 horas, para não mandar duas vezes). */
export async function registrarEnvioContrato(codigo: string): Promise<{ ok: boolean; em?: string }> {
  await exigirModulo("reservas");
  if (!CODIGO.test(codigo)) return { ok: false };
  const supabase = await createClient();
  const { data } = await supabase.from("reservas").select("id").eq("codigo", codigo).limit(1);
  if (!data?.length) return { ok: false };
  const { admin, c } = await contratanteDe(codigo);
  if (!c) return { ok: false };
  const em = new Date().toISOString();
  await anotar(admin, c.id, { _crm_contrato_enviado_em: em });
  revalidatePath("/reservas");
  revalidatePath(`/reservas/${codigo}`);
  return { ok: true, em };
}

/**
 * Cobrança mandada pelo botão (restante, valor inteiro ou vencida): a reserva vai para a aba "A resolver"
 * até a situação mudar (comprovante lido, pago, cancelada) ou o gestor marcar como resolvida.
 */
export async function registrarCobranca(codigo: string, tipo: "restante" | "total" | "sinal" | "vencida"): Promise<{ ok: boolean }> {
  const perfil = await exigirModulo("reservas");
  if (!CODIGO.test(codigo) || !["restante", "total", "sinal", "vencida"].includes(tipo)) return { ok: false };
  const supabase = await createClient();
  const { data } = await supabase.from("reservas").select("id").eq("codigo", codigo).limit(1);
  if (!data?.length) return { ok: false };
  const { admin, c } = await contratanteDe(codigo);
  if (!c) return { ok: false };
  const anteriores = Array.isArray(c.dados?._crm_cobrancas) ? (c.dados._crm_cobrancas as unknown[]).slice(-19) : [];
  const nova = { em: new Date().toISOString(), tipo, status: c.status ?? "", por: perfil.nome };
  await anotar(admin, c.id, { _crm_cobranca: nova, _crm_cobrancas: [...anteriores, nova] });
  revalidatePath("/reservas");
  revalidatePath(`/reservas/${codigo}`);
  revalidatePath("/clientes/[id]", "page");
  return { ok: true };
}

/** Tira a reserva da aba "A resolver" (o histórico de cobranças continua guardado). */
export async function marcarCobrancaResolvida(codigo: string): Promise<{ ok: boolean }> {
  await exigirModulo("reservas");
  if (!CODIGO.test(codigo)) return { ok: false };
  const supabase = await createClient();
  const { data } = await supabase.from("reservas").select("id").eq("codigo", codigo).limit(1);
  if (!data?.length) return { ok: false };
  const { admin, c } = await contratanteDe(codigo);
  if (!c) return { ok: false };
  await anotar(admin, c.id, {}, ["_crm_cobranca"]);
  revalidatePath("/reservas");
  revalidatePath(`/reservas/${codigo}`);
  return { ok: true };
}

/** Código novo de reserva (BA- + 6 letras/números), conferindo que não existe. */
async function codigoNovo(admin: NonNullable<ReturnType<typeof createAdminClient>>): Promise<string> {
  const letras = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let t = 0; t < 5; t++) {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    const cod = `BA-${[...bytes].map((b) => letras[b % letras.length]).join("")}`;
    const { data } = await admin.from("reservas").select("id").eq("codigo", cod).limit(1);
    if (!data?.length) return cod;
  }
  throw new Error("sem código");
}

/**
 * Reserva feita na loja física pela equipe, direto no CRM. Grava igual à do site (mesma contagem de vagas,
 * mesma planilha), marcada como "Loja física". Depois o gestor marca o pagamento e manda o contrato.
 */
export async function criarReservaLoja(entrada: unknown, cartao?: number): Promise<{ ok: true; codigo: string } | { ok: false; erro: string }> {
  const perfil = await exigirModulo("reservas");
  const admin = createAdminClient();
  if (!admin) return { ok: false, erro: "Servidor sem configuração." };
  const codigo = await codigoNovo(admin);
  const bruto = { ...(entrada as Record<string, unknown>), tipo: "reserva", codigo, origem: "loja", atendente: perfil.nome.slice(0, 30) };
  const r = reservaSiteSchema.safeParse(bruto);
  if (!r.success) {
    const campo = r.error.issues[0]?.path.join(".") ?? "";
    return { ok: false, erro: `Confira o campo: ${campo || "dados da reserva"}.` };
  }
  // "Refazer reserva" do funil: o cartão antigo passa a ser o da reserva nova
  const religado = cartao ? await religarCartao(await createClient(), admin, Number(cartao), codigo, String(r.data.contratante.cpf ?? ""), perfil.nome) : null;
  let res;
  try {
    res = await registrarReserva(admin, r.data, JSON.stringify(bruto), bruto);
  } catch (e) {
    await religado?.desfazer();
    throw e;
  }
  if (res.ok) await religado?.anotar();
  else await religado?.desfazer();
  if (!res.ok) return { ok: false, erro: res.esgotado ? "Essa viagem está lotada." : "Não foi possível salvar a reserva. Tente de novo." };
  revalidatePath("/reservas");
  revalidatePath("/pacotes");
  if (religado) revalidatePath("/funil");
  return { ok: true, codigo };
}

/**
 * Cliente que já viajou, só para a equipe logada: o CPF completo basta; pelo RG (que se repete entre estados)
 * continua precisando do nascimento. No site público nada muda: lá é sempre CPF ou RG + nascimento.
 */
export async function buscarCadastroLoja(doc: string, nascimento = ""): Promise<Record<string, string> | null> {
  await exigirModulo("reservas");
  const d = String(doc ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  const porCpf = cpfValido(doc);
  if (!porCpf && (d.length < 5 || !/^\d{4}-\d{2}-\d{2}$/.test(nascimento))) return null;
  const admin = createAdminClient();
  if (!admin) return null;
  const nascBr = nascimento.split("-").reverse().join("/");
  const norm = (v: unknown) => String(v ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  const fichas = admin.from("clientes").select("nome, cpf, nascimento, rg, telefone, email, cep, rua, numero, complemento, bairro, cidade, emg_nome, emg_tel");
  const { data: clientes } = await (porCpf ? fichas.eq("cpf", soDigitos(doc)) : fichas.eq("nascimento", nascimento)).limit(50);
  const c = (clientes ?? []).find((x) => norm(x.cpf) === d || norm(x.rg) === d) as Record<string, string | null> | undefined;
  const reservas = admin.from("reservas").select("tipo, cpf, dados, recebido_em");
  const { data } = await (porCpf ? reservas.eq("cpf", formatarCpf(doc)) : reservas.eq("dados->>Nascimento", nascBr)).order("recebido_em", { ascending: false }).limit(50);
  // como contratante a pessoa deu os próprios contatos; como acompanhante a linha pode trazer os do contratante
  const ehContratante = (x: { tipo: unknown }) => /^Contratante/.test(String(x.tipo ?? ""));
  const rs = [...(data ?? [])].sort((a, b) => Number(ehContratante(b)) - Number(ehContratante(a)));
  const r = rs.find((x) => norm(x.cpf ?? (x.dados as Record<string, unknown>)?.CPF) === d || norm((x.dados as Record<string, unknown>)?.RG) === d || (c?.cpf && norm(x.cpf) === norm(c.cpf)));
  if (!c && !r) return null;
  const dr = ((r?.dados ?? {}) as Record<string, string>);
  const e = /^(.*?),\s*([^,]+?)(?:\s+-\s+(.*?))?\s+-\s+([^,]+),\s*(.*?)\s+-\s+CEP\s*([0-9.-]+)\s*$/.exec(dr["Endereço"] ?? "");
  const pick = (...v: (string | null | undefined)[]) => v.find((x) => x && String(x).trim()) ?? "";
  return {
    nome: pick(c?.nome, dr.Nome),
    cpf: pick(c?.cpf, dr.CPF).replace(/\D/g, ""),
    nascimento: pick(c?.nascimento, nascimentoIso(dr.Nascimento)),
    rg: pick(c?.rg, dr.RG),
    telefone: pick(c?.telefone, dr.Telefone),
    email: pick(c?.email, dr["E-mail"]),
    cep: pick(c?.cep, e?.[6]),
    rua: pick(c?.rua, e?.[1]),
    numero: pick(c?.numero, e?.[2]),
    complemento: pick(c?.complemento, e?.[3]),
    bairro: pick(c?.bairro, e?.[4]),
    cidade: pick(c?.cidade, e?.[5]),
    emgNome: pick(c?.emg_nome, dr["Emergência (nome)"]),
    emgTel: pick(c?.emg_tel, dr["Emergência (tel.)"]),
    embarque: pick(dr.Embarque),
  };
}

/**
 * Corrige os dados de um passageiro (telefone, nome, documentos, endereço…). WhatsApp, contrato e mensagens
 * passam a usar o dado novo; a ficha do cliente também é atualizada. Contrato já assinado continua como foi assinado.
 */
export async function editarPassageiroReserva(codigo: string, ordem: number, entrada: Record<string, string>): Promise<{ ok: boolean; mensagem: string }> {
  await exigirModulo("reservas");
  if (!CODIGO.test(codigo) || !Number.isInteger(ordem)) return { ok: false, mensagem: "Reserva inválida." };
  const supabase = await createClient();
  const { data } = await supabase.from("reservas").select("id").eq("codigo", codigo).limit(1);
  if (!data?.length) return { ok: false, mensagem: "Reserva não encontrada." };
  const admin = createAdminClient();
  if (!admin) return { ok: false, mensagem: "Servidor sem configuração." };
  const ed: Edicao = {};
  for (const k of CAMPOS_EDITAVEIS) if (typeof entrada[k] === "string") ed[k] = entrada[k].slice(0, k === "Endereço" ? 400 : 150).trim();
  if (ed.Nome !== undefined && ed.Nome.length < 2) return { ok: false, mensagem: "Informe o nome." };
  if (ed.Telefone !== undefined && ed.Telefone && ed.Telefone.replace(/\D/g, "").length < 10) return { ok: false, mensagem: "Confira o WhatsApp (DDD + número)." };
  const { clienteId } = await editarPassageiro(admin, codigo, ordem, ed);
  // a ficha do cliente acompanha (quem é contratante leva telefone e e-mail)
  if (clienteId) {
    const c: Record<string, string | null> = {};
    if (ed.Telefone) c.telefone = ed.Telefone;
    if (ed["E-mail"] !== undefined) c.email = ed["E-mail"] || null;
    if (ed.CPF && ed.CPF.replace(/\D/g, "").length === 11) c.cpf = ed.CPF.replace(/\D/g, "");
    const n = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(ed.Nascimento ?? "");
    if (n) c.nascimento = `${n[3]}-${n[2]}-${n[1]}`;
    if (ed.Nome) c.nome = ed.Nome;
    if (Object.keys(c).length) await admin.from("clientes").update(c).eq("id", clienteId);
  }
  revalidatePath("/reservas");
  revalidatePath(`/reservas/${codigo}`);
  revalidatePath("/clientes/[id]", "page");
  return { ok: true, mensagem: "Dados corrigidos. WhatsApp, contrato e mensagens já usam os dados novos." };
}

/** Gestor corrige o valor de cada passageiro (contratante ou acompanhante); total, sinal e restante são recalculados. */
export async function editarValoresReserva(codigo: string, entrada: Record<string, string>): Promise<{ ok: boolean; mensagem: string }> {
  const p = await podeMexer(codigo);
  if ("erro" in p) return { ok: false, mensagem: p.erro ?? "Erro." };
  const linhas = await linhasDaReserva(p.admin, codigo);
  const novos: Record<number, number> = {};
  for (const [o, txt] of Object.entries(entrada ?? {})) {
    const l = linhas.find((x) => String(x.ordem) === o);
    if (!l) return { ok: false, mensagem: "Passageiro não encontrado. Atualize a página." };
    const v = lerValorDigitado(txt);
    if (v === null) return { ok: false, mensagem: `Confira o valor de ${l.nome ?? "passageiro"} (ex.: 230,00).` };
    novos[l.ordem] = v;
  }
  if (!Object.keys(novos).length) return { ok: false, mensagem: "Nenhum valor mudou." };
  const r = await editarValores(p.admin, linhas, novos, p.perfil.nome);
  revalidarReserva(codigo);
  return r;
}

/** Apaga um comprovante colocado errado; se ele confirmou o pagamento, o gestor escolhe se a situação volta. */
export async function apagarComprovanteReserva(codigo: string, caminho: string, voltar: boolean): Promise<{ ok: boolean; mensagem: string }> {
  const p = await podeMexer(codigo);
  if ("erro" in p) return { ok: false, mensagem: p.erro ?? "Erro." };
  const r = await apagarComprovante(p.admin, codigo, String(caminho ?? ""), voltar === true, p.perfil.nome);
  revalidarReserva(codigo);
  return r;
}

/** Comprovante antigo, da pasta do Drive: sai da reserva e a cópia da planilha não traz de volta. O arquivo fica no Drive. */
export async function tirarComprovanteDoDrive(codigo: string): Promise<{ ok: boolean; mensagem: string }> {
  const p = await podeMexer(codigo);
  if ("erro" in p) return { ok: false, mensagem: p.erro ?? "Erro." };
  const c = (await linhasDaReserva(p.admin, codigo)).find((l) => /^Contratante/.test(l.tipo ?? ""));
  const url = String(c?.dados._comprovante_url ?? "");
  if (!c || !url) return { ok: false, mensagem: "Comprovante não encontrado. Atualize a página." };
  const vazio = { _comprovante_url: "", _comprovante_leitura: "" };
  const antigos = Array.isArray(c.dados._crm_comprovantes_apagados) ? c.dados._crm_comprovantes_apagados.slice(-19) : [];
  const { error } = await p.admin
    .from("reservas")
    .update({
      dados: {
        ...c.dados,
        ...vazio,
        _crm_editado: { ...((c.dados._crm_editado as Record<string, string> | undefined) ?? {}), ...vazio },
        _crm_comprovantes_apagados: [...antigos, { em: new Date().toISOString(), por: p.perfil.nome, drive: url, situacao: c.status ?? "" }],
      },
    })
    .eq("id", c.id);
  revalidarReserva(codigo);
  return error ? { ok: false, mensagem: "Não foi possível excluir agora. Tente de novo." } : { ok: true, mensagem: "Comprovante tirado da reserva." };
}

/** Inclui um acompanhante ou uma criança de colo numa reserva já feita (loja ou site). */
export async function adicionarPassageiroReserva(codigo: string, novo: NovoPassageiro): Promise<{ ok: boolean; mensagem: string }> {
  const p = await podeMexer(codigo);
  if ("erro" in p) return { ok: false, mensagem: p.erro ?? "Erro." };
  const r = await adicionarPassageiro(p.admin, codigo, novo, p.perfil.nome);
  if (r.ok) revalidarLista(codigo);
  return r;
}

/** Tira um passageiro que foi incluído pelo CRM por engano. */
export async function tirarPassageiroReserva(codigo: string, ordem: number): Promise<{ ok: boolean; mensagem: string }> {
  const p = await podeMexer(codigo);
  if ("erro" in p) return { ok: false, mensagem: p.erro ?? "Erro." };
  const r = await tirarPassageiro(p.admin, codigo, ordem, p.perfil.nome);
  if (r.ok) revalidarLista(codigo);
  return r;
}

function revalidarLista(codigo: string) {
  revalidarReserva(codigo);
  revalidatePath("/pacotes/[id]/embarque", "page");
}

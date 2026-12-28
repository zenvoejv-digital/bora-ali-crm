import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";
import { brl, numeroBr } from "@/lib/contrato";
import { formatarCpf, soDigitos } from "@/lib/cpf";
import { editarValores } from "@/lib/editar-reserva";
import { idadeNaViagem, isentaAteDa } from "@/lib/preco-passageiro";
import { cabeNaViagem, linhasDaReserva, lugares, viagemDa, type LinhaComId } from "@/lib/reserva-servidor";
import { textoAniversario } from "@/lib/reserva-site";
import { calcularValores, lerValorDigitado } from "@/lib/valores-reserva";
import { paraSite, STATUS_SEM_VAGA } from "@/lib/viagens";

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
type Resposta = { ok: boolean; mensagem: string };
export type NovoPassageiro = { colo: boolean; nome: string; /** AAAA-MM-DD */ nascimento: string; cpf: string; valor: string };

const contratante = (ls: LinhaComId[]) => ls.find((l) => /^Contratante/.test(l.tipo ?? ""));

/**
 * Mais um passageiro numa reserva já feita. Acompanhante usa vaga e soma no total; criança de colo não paga,
 * não usa vaga e fica marcada (_crm_colo) na lista de embarque.
 */
export async function adicionarPassageiro(admin: Admin, codigo: string, n: NovoPassageiro, por: string): Promise<Resposta> {
  const erro = (mensagem: string): Resposta => ({ ok: false, mensagem });
  const nome = String(n.nome ?? "").trim().replace(/\s+/g, " ").slice(0, 150);
  if (nome.length < 2) return erro("Informe o nome completo.");
  const nascIso = String(n.nascimento ?? "");
  if (!/^(19|20)\d{2}-\d{2}-\d{2}$/.test(nascIso) || Number.isNaN(Date.parse(nascIso)) || Date.parse(nascIso) > Date.now()) return erro("Confira a data de nascimento.");
  const cpf = soDigitos(String(n.cpf ?? ""));
  if (cpf && cpf.length !== 11) return erro("O CPF precisa ter 11 números (ou deixe vazio).");

  const linhas = await linhasDaReserva(admin, codigo);
  const c = contratante(linhas);
  if (!c) return erro("Reserva não encontrada.");
  if (STATUS_SEM_VAGA.includes(c.status ?? "")) return erro(`A reserva está como ${c.status}: volte a reserva antes de incluir alguém.`);
  const { viagem } = await viagemDa(admin, c.viagem_id);
  if (!viagem) return erro("Viagem não encontrada.");
  const s = paraSite(viagem);
  if (cpf) {
    const { data: mesma } = await admin.from("reservas").select("nome, status, cpf").eq("viagem_id", viagem.id);
    const ja = (mesma ?? []).find((l) => !STATUS_SEM_VAGA.includes(l.status ?? "") && soDigitos(String(l.cpf ?? "")) === cpf);
    if (ja) return erro(`Este CPF já está nesta viagem: ${ja.nome}.`);
  }

  const idade = idadeNaViagem(nascIso, s) ?? 0;
  let valor = 0;
  if (n.colo) {
    const ate = Math.max(isentaAteDa(s), 0);
    if (idade > ate) return erro(`Terá ${idade} anos na viagem, e o colo vai até ${ate}. Inclua como acompanhante.`);
  } else {
    const v = lerValorDigitado(n.valor);
    if (v === null) return erro("Confira o valor (ex.: 230,00).");
    valor = v;
    if (!(await cabeNaViagem(admin, c.viagem_id, codigo, lugares(linhas.filter((l) => l.status !== "Cancelada")) + 1))) return erro("A viagem está lotada: não há vaga para mais um acompanhante.");
  }

  const d = c.dados;
  const ordem = Math.max(...linhas.map((l) => l.ordem)) + 1;
  const nascimento = nascIso.split("-").reverse().join("/");
  const tipo = `Acompanhante de ${String(d.Nome ?? c.nome ?? "")}`;
  const copia = Object.fromEntries(
    ["Recebido em", "Código", "Status", "ID viagem", "Destino", "Data", "Feita em", "Telefone", "Embarque", "Emergência (nome)", "Emergência (tel.)", "WhatsApp que recebeu", "Aceita novidades", "_crm_origem", "_crm_valor_viagem"]
      .filter((k) => d[k] != null)
      .map((k) => [k, d[k]]),
  );
  const { data: col } = await admin.from("reservas").select("recebido_em, destino, data_viagem, telefone, embarque, aceita_novidades").eq("id", c.id).maybeSingle();
  const { error } = await admin.from("reservas").insert({
    ...(col ?? {}),
    codigo, ordem, tipo, nome, nascimento,
    status: c.status, viagem_id: c.viagem_id, cpf: cpf ? formatarCpf(cpf) : null, valor_passageiro: valor,
    dados: {
      ...copia, Status: c.status, Tipo: tipo, Nome: nome, RG: "", CPF: cpf ? formatarCpf(cpf) : "", Nascimento: nascimento, Idade: String(idade),
      "Valor do passageiro": brl(valor), "Aniversariante do mês": n.colo ? "" : textoAniversario(nascimento, s.data),
      _crm_adicionado: true, _crm_adicionado_por: por, _crm_adicionado_em: new Date().toISOString(), ...(n.colo ? { _crm_colo: true } : {}),
    },
  });
  if (error) return erro(error.code === "23505" ? "Alguém incluiu um passageiro agora mesmo. Tente de novo." : "Não foi possível incluir agora. Tente de novo.");

  const contrato = d._crm_contrato_em || String(d["Contrato assinado em"] ?? "") ? " O contrato já assinado não tem este passageiro." : "";
  if (n.colo) return { ok: true, mensagem: `Criança de colo na lista: ${nome}. Não conta e não paga.${contrato}` };
  const r = await editarValores(admin, await linhasDaReserva(admin, codigo), { [ordem]: valor }, por);
  return { ok: true, mensagem: `Acompanhante na lista: ${nome}. ${r.ok ? r.mensagem : "Mas o total não foi atualizado: abra a reserva e use Editar valores."}` };
}

/** Tira só quem foi incluído pelo CRM; os passageiros da reserva original também estão na planilha. */
export async function tirarPassageiro(admin: Admin, codigo: string, ordem: number, por: string): Promise<Resposta> {
  const linhas = await linhasDaReserva(admin, codigo);
  const alvo = linhas.find((l) => l.ordem === ordem);
  if (!alvo || alvo.dados._crm_adicionado !== true) return { ok: false, mensagem: "Só dá para tirar por aqui quem foi incluído pelo CRM." };
  const resto = linhas.filter((l) => l !== alvo);
  const paga = numeroBr(alvo.dados["Valor do passageiro"]) > 0;
  if (paga) {
    const conta = calcularValores(resto, {});
    if (!conta.ok) return { ok: false, mensagem: conta.erro };
  }
  const { error } = await admin.from("reservas").delete().eq("id", alvo.id);
  if (error) return { ok: false, mensagem: "Não foi possível tirar agora. Tente de novo." };
  if (!paga) return { ok: true, mensagem: `${alvo.nome} saiu da lista.` };
  const r = await editarValores(admin, resto, {}, por);
  return { ok: true, mensagem: `${alvo.nome} saiu da lista. ${r.mensagem}` };
}

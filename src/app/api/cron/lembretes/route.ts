import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { enviarPush } from "@/lib/web-push";
import { montarAvisos, montarAvisosLotadas, montarAvisosQuitacao, type ItemVencido, type Pessoa } from "@/lib/push-lembretes";
import { quitacoesProximas, viagensLotadas } from "@/lib/lembretes-servidor";
import { sincronizarLembretesAutomaticos } from "@/lib/lembretes-automaticos";

/** Compara sem vazar pelo tempo de resposta. */
function iguais(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/**
 * Chamado pelo Supabase (pg_cron) a cada 5 minutos. Manda aviso no celular/computador
 * de cada lembrete que venceu, para o responsável e para os gestores.
 */
export async function POST(request: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ erro: "sem configuração" }, { status: 503 });

  const { data: cfg } = await admin.rpc("push_config");
  const config = (cfg ?? {}) as Record<string, string>;
  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!config.push_cron_token || !token || !iguais(token, config.push_cron_token)) {
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  }
  const chaves = { publica: config.push_vapid_publica, privada: config.push_vapid_privada, contato: "mailto:contato@boraaliexcursoes.com.br" };

  const agora = new Date();
  // o que o sino avisa (e o que pede decisão) também vira lembrete na agenda da gestão
  const auto = await sincronizarLembretesAutomaticos(admin, agora).catch(() => ({ criados: 0, concluidos: 0 }));
  const desde = new Date(agora.getTime() - 30 * 86400000).toISOString();
  const [itensR, pessoasR, inscR, enviadosR] = await Promise.all([
    admin
      .from("agenda_itens")
      .select("id, titulo, quando, responsavel_id, cliente:clientes ( nome ), responsavel:crm_usuarios!agenda_itens_responsavel_id_fkey ( nome )")
      .is("concluido_em", null)
      .lte("quando", agora.toISOString())
      .gte("quando", desde)
      .limit(500),
    admin.from("crm_usuarios").select("user_id, papel").eq("ativo", true),
    admin.from("push_inscricoes").select("id, user_id, endpoint, p256dh, auth"),
    admin.from("push_enviados").select("user_id, chave").gte("enviado_em", desde),
  ]);

  const inscricoes = inscR.data ?? [];
  if (!inscricoes.length) return NextResponse.json({ enviados: 0, motivo: "nenhum aparelho inscrito", agenda: auto });

  type Linha = { id: number; titulo: string; quando: string; responsavel_id: string; cliente: { nome: string } | null; responsavel: { nome: string } | null };
  const itens: ItemVencido[] = ((itensR.data ?? []) as unknown as Linha[]).map((l) => ({
    id: l.id,
    titulo: l.titulo,
    quando: l.quando,
    responsavelId: l.responsavel_id,
    cliente: l.cliente?.nome ?? null,
    responsavel: l.responsavel?.nome ?? null,
  }));
  const pessoas = (pessoasR.data ?? []) as { user_id: string; papel: Pessoa["papel"] }[];
  const avisos = montarAvisos(
    itens,
    pessoas.map((p) => ({ userId: p.user_id, papel: p.papel })),
    new Set(inscricoes.map((i) => i.user_id as string)),
    new Set((enviadosR.data ?? []).map((e) => `${e.user_id}|${e.chave}`)),
    agora,
  ).slice(0, 100);
  const comAparelho = new Set(inscricoes.map((i) => i.user_id as string));
  const jaEnviados = new Set((enviadosR.data ?? []).map((e) => `${e.user_id}|${e.chave}`));
  avisos.push(...montarAvisosQuitacao(await quitacoesProximas(admin, agora), pessoas.map((p) => ({ userId: p.user_id, papel: p.papel })), comAparelho, jaEnviados, agora).slice(0, 100));
  avisos.push(...montarAvisosLotadas(await viagensLotadas(admin, agora), pessoas.map((p) => ({ userId: p.user_id, papel: p.papel })), comAparelho, jaEnviados).slice(0, 50));

  let enviados = 0;
  const expiradas: number[] = [];
  const registrados: { user_id: string; chave: string }[] = [];
  for (const a of avisos) {
    let algum = false;
    for (const ins of inscricoes.filter((i) => i.user_id === a.userId)) {
      try {
        const r = await enviarPush({ endpoint: ins.endpoint, p256dh: ins.p256dh, auth: ins.auth }, { titulo: a.titulo, texto: a.texto, url: a.url, tag: a.tag }, chaves);
        if (r.ok) {
          algum = true;
          enviados++;
        } else if (r.expirada) expiradas.push(ins.id as number);
      } catch {
        /* um aparelho com problema não impede os outros */
      }
    }
    // Registra mesmo sem aparelho válido, para não tentar de novo a cada 5 minutos.
    if (algum || inscricoes.some((i) => i.user_id === a.userId)) registrados.push({ user_id: a.userId, chave: a.chave });
  }
  if (registrados.length) await admin.from("push_enviados").upsert(registrados, { onConflict: "user_id,chave", ignoreDuplicates: true });
  if (expiradas.length) await admin.from("push_inscricoes").delete().in("id", expiradas);
  return NextResponse.json({ enviados, avisos: avisos.length, expiradas: expiradas.length });
}

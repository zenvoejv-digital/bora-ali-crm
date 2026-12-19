"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ExternalLink, ImagePlus, Loader2, Trash2, TriangleAlert } from "lucide-react";
import { Campo, FormAcao } from "@/components/form-acao";
import { createClient } from "@/lib/supabase/client";
import { CATEGORIAS, NOME_CATEGORIA_VIAGEM, dataTextoAuto, diaAuto, escreverFaixas, idSugerido, mesAuto, type ViagemAgenda } from "@/lib/viagens";
import { salvarViagem, viagensParecidas, type ViagemParecida } from "./actions";

const CENAS = ["", "copacabana", "ipanema", "rio", "boraceia", "ilhabela", "prumirim", "guaruja", "maresias", "olimpia", "thermasmata", "thermassp", "castelo", "hopihari", "wetnwild", "maeda", "criancas", "greencamp", "holambra", "extrema", "picolopo", "campos", "zoo", "aparecida", "serranegra", "rincao", "ctn", "saothome"];

const MAX_FOTO = 5 * 1024 * 1024;

/** Diminui fotos grandes antes de enviar (lado maior 1600 px, JPEG). */
async function prepararFoto(arquivo: File): Promise<Blob> {
  if (arquivo.size < 600 * 1024 || !/^image\/(jpeg|png|webp)$/.test(arquivo.type)) return arquivo;
  const img = await createImageBitmap(arquivo);
  const escala = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * escala);
  c.height = Math.round(img.height * escala);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return await new Promise((ok) => c.toBlob((b) => ok(b ?? arquivo), "image/jpeg", 0.85));
}

export function FormViagem({ viagem }: { viagem?: ViagemAgenda }) {
  const editando = !!viagem;
  const [destino, setDestino] = useState(viagem?.destino ?? "");
  const [ida, setIda] = useState(viagem?.data_ida ?? "");
  const [volta, setVolta] = useState(viagem?.data_volta ?? "");
  const [codigo, setCodigo] = useState(viagem?.id ?? "");
  const [codigoMexido, setCodigoMexido] = useState(false);
  const [fotos, setFotos] = useState<string[]>(viagem?.fotos ?? []);
  const [enviando, setEnviando] = useState(false);
  const [erroFoto, setErroFoto] = useState("");
  const [repetidas, setRepetidas] = useState<ViagemParecida[]>([]);
  const [outraViagem, setOutraViagem] = useState(false);

  // avisa na hora se já existe viagem com o mesmo destino e a mesma data
  useEffect(() => {
    if (destino.trim().length < 2 || !/^\d{4}-\d{2}-\d{2}$/.test(ida)) return;
    let vivo = true;
    const t = setTimeout(() => {
      viagensParecidas(destino, ida, viagem?.id)
        .then((r) => vivo && setRepetidas(r))
        .catch(() => undefined);
    }, 400);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [destino, ida, viagem?.id]);
  const repetidasAgora = destino.trim().length >= 2 && ida ? repetidas : [];
  const arquivoRef = useRef<HTMLInputElement>(null);

  const codigoAuto = destino && ida ? idSugerido(destino, ida) : "";
  const codigoFinal = editando ? viagem.id : codigoMexido ? codigo : codigoAuto;
  const auto = useMemo(
    () => (ida ? { data: dataTextoAuto(ida, volta || null), dia: diaAuto(ida, volta || null), mes: mesAuto(ida) } : null),
    [ida, volta],
  );

  async function enviarFotos(lista: FileList | null) {
    if (!lista?.length) return;
    setErroFoto("");
    setEnviando(true);
    const supabase = createClient();
    const novas: string[] = [];
    try {
      for (const arq of Array.from(lista).slice(0, 5 - fotos.length)) {
        const blob = await prepararFoto(arq);
        if (blob.size > MAX_FOTO) {
          setErroFoto(`"${arq.name}" passa de 5 MB.`);
          continue;
        }
        const pasta = codigoFinal || "sem-codigo";
        const caminho = `${pasta}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`;
        const { error } = await supabase.storage.from("viagens").upload(caminho, blob, { contentType: blob.type || "image/jpeg", upsert: false });
        if (error) {
          setErroFoto(`Não consegui enviar "${arq.name}": ${error.message}`);
          continue;
        }
        novas.push(supabase.storage.from("viagens").getPublicUrl(caminho).data.publicUrl);
      }
      setFotos((f) => [...f, ...novas].slice(0, 5));
    } finally {
      setEnviando(false);
      if (arquivoRef.current) arquivoRef.current.value = "";
    }
  }

  const mover = (i: number, d: number) =>
    setFotos((f) => {
      const n = [...f];
      const j = i + d;
      if (j < 0 || j >= n.length) return f;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  return (
    <FormAcao acao={salvarViagem} botao={editando ? "Salvar viagem" : "Cadastrar viagem"} className="space-y-6" limparAoSalvar={false}>
      {editando ? <input type="hidden" name="id_original" value={viagem.id} /> : null}
      <input type="hidden" name="id" value={codigoFinal} />
      <input type="hidden" name="fotos" value={fotos.join("\n")} />

      <fieldset className="cartao grid gap-4 p-5 sm:grid-cols-2">
        <legend className="sr-only">Viagem</legend>
        <div className="sm:col-span-2">
          <Campo rotulo="Destino *">
            <input name="destino" required maxLength={120} className="campo" value={destino} onChange={(e) => setDestino(e.target.value)} placeholder="Ex.: Ilhabela" />
          </Campo>
        </div>
        <Campo rotulo="Data da ida *"><input name="data_ida" type="date" required className="campo" value={ida} onChange={(e) => setIda(e.target.value)} /></Campo>
        <Campo rotulo="Data da volta" dica="Só se dormir fora. Bate e volta: deixe vazio.">
          <input name="data_volta" type="date" min={ida || undefined} className="campo" value={volta} onChange={(e) => setVolta(e.target.value)} />
        </Campo>
        {auto ? (
          <p className="text-xs text-slate-500 sm:col-span-2">
            No site: <strong className="text-slate-700">{auto.data}</strong> · {auto.dia} · grupo de <strong className="text-slate-700">{auto.mes}</strong>
          </p>
        ) : null}
        {repetidasAgora.length ? (
          <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 sm:col-span-2">
            <p className="flex items-center gap-1.5 font-semibold">
              <TriangleAlert className="size-4" aria-hidden /> Já existe {repetidasAgora.length === 1 ? "uma viagem" : `${repetidasAgora.length} viagens`} para esse destino nessa data
            </p>
            <ul className="mt-1.5 space-y-1">
              {repetidasAgora.map((r) => (
                <li key={r.id}>
                  <Link href={`/pacotes/${encodeURIComponent(r.id)}`} target="_blank" className="inline-flex items-center gap-1 font-medium underline">
                    {r.destino} · {r.id} <ExternalLink className="size-3" aria-hidden />
                  </Link>
                  {r.ativo ? null : <span className="ml-1 text-amber-700">(fora do site)</span>}
                </li>
              ))}
            </ul>
            <label className="mt-2 flex items-center gap-2 font-medium">
              <input type="checkbox" name="confirmar_repetida" value="1" checked={outraViagem} onChange={(e) => setOutraViagem(e.target.checked)} className="size-4" /> É outra viagem, pode salvar
            </label>
          </div>
        ) : null}
        <Campo rotulo="Categoria">
          <select name="categoria" className="campo" defaultValue={viagem?.categoria ?? "passeios"}>
            {CATEGORIAS.map((c) => <option key={c} value={c}>{NOME_CATEGORIA_VIAGEM[c]}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Preço por pessoa (R$) *">
          <input name="valor" required inputMode="decimal" className="campo" defaultValue={viagem ? String(viagem.valor).replace(".", ",") : ""} placeholder="199,99" />
        </Campo>
        <Campo rotulo="Vagas no ônibus" dica="Vazio = não controlar vagas.">
          <input name="vagas" type="number" min={1} max={500} className="campo" defaultValue={viagem?.vagas ?? ""} />
        </Campo>
        <Campo rotulo="Texto curto" dica='Ex.: "Bate e volta", "Reveillon".'><input name="obs" maxLength={80} className="campo" defaultValue={viagem?.obs ?? ""} /></Campo>
        <Campo rotulo="Selo (etiqueta)" dica='Ex.: "Carnaval", "Últimas vagas".'><input name="selo" maxLength={40} className="campo" defaultValue={viagem?.selo ?? ""} /></Campo>
        <label className="flex items-center gap-2 self-end pb-2.5 text-sm font-medium text-slate-700 sm:col-span-2">
          <input type="checkbox" name="ativo" defaultChecked={viagem?.ativo ?? true} className="size-4 accent-[var(--cor-primaria)]" /> Mostrar no site
        </label>
      </fieldset>

      <fieldset className="cartao space-y-4 p-5">
        <legend className="text-sm font-semibold text-slate-900">Fotos e descrição</legend>
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">Fotos (até 5 · a 1ª é a capa)</p>
          <div className="flex flex-wrap gap-3">
            {fotos.map((u, i) => (
              <div key={u} className="relative w-32 overflow-hidden rounded-xl ring-1 ring-slate-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={u} alt={`Foto ${i + 1}`} className="h-24 w-32 object-cover" />
                {i === 0 ? <span className="absolute left-1 top-1 rounded bg-primaria px-1.5 text-[10px] font-bold text-white">CAPA</span> : null}
                <div className="flex justify-between bg-white px-1 py-0.5">
                  <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} className="p-1 text-slate-500 disabled:opacity-30" aria-label="Mover para a esquerda"><ArrowUp className="size-3.5 -rotate-90" aria-hidden /></button>
                  <button type="button" onClick={() => mover(i, 1)} disabled={i === fotos.length - 1} className="p-1 text-slate-500 disabled:opacity-30" aria-label="Mover para a direita"><ArrowDown className="size-3.5 -rotate-90" aria-hidden /></button>
                  <button type="button" onClick={() => setFotos((f) => f.filter((x) => x !== u))} className="p-1 text-red-500" aria-label="Tirar foto"><Trash2 className="size-3.5" aria-hidden /></button>
                </div>
              </div>
            ))}
            {fotos.length < 5 ? (
              <label className="grid h-[7.5rem] w-32 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-slate-300 text-center text-xs text-slate-500 hover:border-primaria hover:text-primaria">
                {enviando ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <span><ImagePlus className="mx-auto mb-1 size-5" aria-hidden />Enviar fotos</span>}
                <input ref={arquivoRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={enviando} onChange={(e) => enviarFotos(e.target.files)} />
              </label>
            ) : null}
          </div>
          {erroFoto ? <p className="mt-2 text-xs text-red-700">{erroFoto}</p> : null}
        </div>
        <Campo rotulo="Curiosidades (site)" dica='Fatos interessantes do destino. Aparece em "Curiosidades" nos detalhes da viagem e ao passar o mouse no card.'>
          <textarea name="curiosidades" rows={4} maxLength={2000} className="campo" defaultValue={viagem?.curiosidades ?? ""} placeholder="Ex.: a balsa leva 15 minutos; a praia do Curral tem água calma, boa para crianças." />
        </Campo>
        <Campo rotulo="Sobre a viagem (site e reserva)" dica="Como é o passeio, roteiro e dicas. Aparece nos detalhes da viagem e na tela de reserva do site.">
          <textarea name="descricao" rows={5} maxLength={4000} className="campo" defaultValue={viagem?.descricao ?? ""} />
        </Campo>
        <Campo rotulo="Animação do card (quando não há foto)">
          <select name="cena" className="campo" defaultValue={viagem?.cena ?? ""}>
            {CENAS.map((c) => <option key={c} value={c}>{c || "Genérica da categoria"}</option>)}
          </select>
        </Campo>
      </fieldset>

      <fieldset className="cartao grid gap-4 p-5 sm:grid-cols-2">
        <legend className="text-sm font-semibold text-slate-900">Saída, embarque e serviços inclusos (aparece nos detalhes da viagem no site)</legend>
        <Campo rotulo="Saída do ônibus" dica='Ex.: "05:00 de Sorocaba" ou "Sexta às 22h".'>
          <input name="horario_saida" maxLength={120} className="campo" defaultValue={viagem?.horario_saida ?? ""} />
        </Campo>
        <Campo rotulo="Retorno previsto" dica='Ex.: "Domingo, chegada por volta das 23h".'>
          <input name="horario_retorno" maxLength={120} className="campo" defaultValue={viagem?.horario_retorno ?? ""} />
        </Campo>
        <div className="sm:col-span-2">
          <Campo rotulo="Pontos de embarque só desta viagem" dica='Um por linha: cidade · ponto · rua (opcional) · horário (opcional). Ex.: "Salto · Rodoviária · Av. Getúlio Vargas, 200 · 05:30". Pode separar com · ou . ou - : ao salvar, o CRM arruma tudo no mesmo formato (e os pontos de sempre ficam com o nome e a rua oficiais). Vazio = os pontos de sempre.'>
            <textarea name="embarques" rows={4} className="campo" defaultValue={(viagem?.embarques ?? []).join("\n")} />
          </Campo>
        </div>
        <div className="sm:col-span-2">
          <Campo rotulo="Serviços inclusos na viagem (contrato e site)" dica="Vazio = transporte rodoviário de ida e volta.">
            <textarea name="inclusos" rows={2} maxLength={1000} className="campo" defaultValue={viagem?.inclusos ?? ""} />
          </Campo>
        </div>
        <div className="sm:col-span-2">
          <Campo rotulo="Não inclusos (contrato e site)" dica="Vazio = texto padrão.">
            <textarea name="nao_inclusos" rows={2} maxLength={1000} className="campo" defaultValue={viagem?.nao_inclusos ?? ""} />
          </Campo>
        </div>
      </fieldset>

      <fieldset className="cartao grid gap-4 p-5 sm:grid-cols-2">
        <legend className="text-sm font-semibold text-slate-900">Crianças</legend>
        <Campo rotulo="Não paga até (anos)" dica="Vazio = regra geral do site.">
          <input name="criancas_isenta_ate" type="number" min={0} max={17} className="campo" defaultValue={viagem?.criancas_isenta_ate ?? ""} />
        </Campo>
        <Campo rotulo="Aviso para criança"><input name="criancas_aviso" maxLength={300} className="campo" defaultValue={viagem?.criancas_aviso ?? ""} /></Campo>
        <div className="sm:col-span-2">
          <Campo rotulo="Preço de criança por idade" dica='Uma faixa por linha. Ex.: "5 a 7 anos: 199,99" ou "8 a 11 anos: 50%".'>
            <textarea name="criancas_faixas_texto" rows={3} className="campo" defaultValue={escreverFaixas(viagem?.criancas_faixas ?? [])} />
          </Campo>
        </div>
      </fieldset>

      <details className="cartao p-5">
        <summary className="cursor-pointer text-sm font-semibold text-slate-900">Grupo mínimo, onde fica e ajustes do site</summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Grupo mínimo para sair"><input name="grupo_minimo" type="number" min={1} max={500} className="campo" defaultValue={viagem?.grupo_minimo ?? ""} /></Campo>
          <Campo rotulo="Onde fica (aparece no card)"><input name="local" maxLength={120} className="campo" defaultValue={viagem?.local ?? ""} placeholder="Ilhabela - SP" /></Campo>
          <Campo rotulo="Texto da data no card" dica={auto ? `Vazio = "${auto.data}"` : "Vazio = automático"}>
            <input name="data_texto" maxLength={40} className="campo" defaultValue={viagem?.data_texto ?? ""} />
          </Campo>
          <Campo rotulo="Dia da semana" dica={auto ? `Vazio = "${auto.dia}"` : "Vazio = automático"}>
            <input name="dia" maxLength={40} className="campo" defaultValue={viagem?.dia ?? ""} />
          </Campo>
          <Campo rotulo="Grupo do mês no site" dica={auto ? `Vazio = "${auto.mes}"` : "Vazio = automático"}>
            <input name="mes" maxLength={40} className="campo" defaultValue={viagem?.mes ?? ""} />
          </Campo>
          <Campo rotulo="Código da viagem" dica={editando ? "Não muda depois de criada: liga as reservas." : "Gerado sozinho pelo destino e data."}>
            <input
              className="campo font-mono text-xs"
              value={codigoFinal}
              readOnly={editando}
              onChange={(e) => {
                setCodigoMexido(true);
                setCodigo(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
              }}
            />
          </Campo>
        </div>
      </details>
    </FormAcao>
  );
}

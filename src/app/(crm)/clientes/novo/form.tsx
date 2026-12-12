"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Campo, FormAcao } from "@/components/form-acao";
import { criarCliente } from "../actions";

export function FormNovoCliente() {
  const [viagens, setViagens] = useState(1);
  return (
    <FormAcao acao={criarCliente} botao="Salvar cliente" className="space-y-5" limparAoSalvar={false}>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-slate-900">Dados do cliente</legend>
        <div className="sm:col-span-2">
          <Campo rotulo="Nome completo *"><input name="nome" required minLength={3} maxLength={150} className="campo" autoComplete="off" /></Campo>
        </div>
        <Campo rotulo="CPF" dica="Se souber, informe: é o que junta com as reservas do site."><input name="cpf" inputMode="numeric" maxLength={14} className="campo" placeholder="000.000.000-00" /></Campo>
        <Campo rotulo="Data de nascimento"><input name="nascimento" type="date" className="campo" /></Campo>
        <Campo rotulo="WhatsApp"><input name="telefone" type="tel" maxLength={30} className="campo" placeholder="(11) 90000-0000" /></Campo>
        <Campo rotulo="E-mail"><input name="email" type="email" maxLength={150} className="campo" /></Campo>
        <Campo rotulo="Cidade"><input name="cidade" maxLength={100} className="campo" defaultValue="Salto" /></Campo>
        <label className="flex items-center gap-2 self-end pb-2.5 text-sm text-slate-700">
          <input type="checkbox" name="aceita_novidades" defaultChecked className="size-4 accent-[var(--cor-primaria)]" /> Aceita receber novidades
        </label>
        <div className="sm:col-span-2">
          <Campo rotulo="Observações"><textarea name="observacoes" rows={2} maxLength={2000} className="campo" placeholder="Ex.: prefere viagens de praia, sempre vai com a irmã" /></Campo>
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-semibold text-slate-900">Viagens que já fez com a Bora Ali</legend>
        {Array.from({ length: viagens }, (_, i) => (
          <div key={i} className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-[2fr_1fr_1fr]">
            <Campo rotulo={`Destino ${i + 1}`}><input name={`v_destino_${i}`} maxLength={150} className="campo" placeholder="Ex.: Copacabana" /></Campo>
            <Campo rotulo="Data da viagem"><input name={`v_data_${i}`} type="date" className="campo" /></Campo>
            <Campo rotulo="Valor pago (R$)"><input name={`v_valor_${i}`} inputMode="decimal" className="campo" placeholder="0,00" /></Campo>
          </div>
        ))}
        {viagens < 8 ? (
          <button type="button" onClick={() => setViagens((n) => n + 1)} className="botao-secundario">
            <Plus className="size-4" aria-hidden /> Outra viagem
          </button>
        ) : null}
      </fieldset>
    </FormAcao>
  );
}

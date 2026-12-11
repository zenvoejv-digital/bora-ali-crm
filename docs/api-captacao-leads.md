# API de Captação de Leads — CRM Bora Ali

Recebe os pedidos de orçamento do site e os registra no funil comercial, na etapa **Novos Leads**.
Segue o mesmo contrato da versão feita no Lovable (campos, regras e respostas), com dois acréscimos
por causa do site estático: login opcional pelo **Turnstile** e resposta **429** (limite por IP).

> Status: no ar. Rota em `src/app/api/publico/orcamentos/route.ts`; regras em `src/lib/api/processar-orcamento.ts`;
> gravação pela função `public.registrar_lead_site` (só a chave secreta executa). Limite: 5 pedidos por minuto por IP.
> O formulário do site está em `assets/js/orcamento.js` (repositório do site), com a chave pública do Turnstile `0x4AAAAAAGrZ_C2U7-5HEQ4Y`.

## Endpoint

```
POST https://crm.boraaliexcursoes.com.br/api/publico/orcamentos
```

(Troque pelo endereço do Worker se o domínio próprio ainda não estiver ligado.)

## Autenticação: uma das duas formas

| Quem chama | Como | Uso |
|---|---|---|
| **Servidor** (Worker, PHP, Node, WordPress) | chave `CRM_SITE_API_KEY` em `x-api-key: SUA_CHAVE` ou `Authorization: Bearer SUA_CHAVE` | igual ao contrato original |
| **Navegador** (formulário do site estático) | token do Cloudflare Turnstile no campo `cf_turnstile_response` | a chave nunca vai para o navegador |

O site da Bora Ali é estático, então o formulário usa o Turnstile. **Nunca** coloque a chave no HTML ou JS do site.

## Corpo (JSON)

| Campo | Tipo | Obrigatório | Regras |
|---|---|---|---|
| `nome` | texto | sim | 2 a 120 caracteres |
| `telefone` | texto | sim | qualquer formato; sem os não-dígitos, de 10 a 13 dígitos |
| `email` | texto | não | e-mail válido, até 255 caracteres |
| `cidade` | texto | não | até 100 caracteres |
| `destino` | texto | não | até 150 caracteres |
| `data_viagem` | texto | não | `AAAA-MM-DD`, data real, de hoje em diante |
| `num_pessoas` | número | não | inteiro de 1 a 999 (aceita também `"4"`) |
| `mensagem` | texto | não | até 2000 caracteres |
| `aceita_novidades` | booleano | não | padrão `false` |
| `website` | texto | não | **anti-spam**: campo oculto; deve ficar vazio |
| `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content` | texto | não | até 150 caracteres (acréscimo) |
| `pagina` | texto | não | página de onde veio o pedido, até 500 (acréscimo) |
| `consentimento_lgpd` | booleano | não | aceite da política de privacidade (acréscimo) |
| `cf_turnstile_response` | texto | quando vier do navegador | token do Turnstile (acréscimo) |

Texto vazio (`""`) conta como campo não enviado. Campos desconhecidos são ignorados. Corpo máximo: 20 KB.

Se o `website` vier preenchido, a API responde `201 {"ok": true}` mas **não grava nada** (o robô não percebe que foi barrado).

## O que acontece no CRM

1. O cliente é cadastrado (origem `site`) ou reaproveitado se o telefone/e-mail já existir.
2. Uma negociação é criada na etapa **Novos Leads**, com origem, UTMs, data e um **responsável**
   escolhido pela distribuição automática (vendedores ativos com "recebe leads").
3. O primeiro registro aparece no histórico da negociação.

## Respostas

| Status | Corpo | Significado |
|---|---|---|
| `201` | `{"ok": true}` | Lead registrado |
| `400` | `{"ok": false, "erro": "JSON inválido"}` | Corpo não é JSON |
| `401` | `{"ok": false, "erro": "Não autorizado"}` | Sem chave válida e sem Turnstile válido |
| `413` | `{"ok": false, "erro": "Payload muito grande"}` | Corpo acima de 20 KB |
| `422` | `{"ok": false, "erro": "Dados inválidos", "campos": ["telefone"]}` | Campos com problema |
| `429` | `{"ok": false, "erro": "Muitas tentativas"}` + `Retry-After` | Limite por IP (acréscimo) |
| `500` | `{"ok": false, "erro": "Erro ao registrar"}` | Falha interna; tente de novo |
| `503` | `{"ok": false, "erro": "Integração não configurada"}` | Chave/Turnstile não configurados no servidor |

CORS liberado (`POST`, `OPTIONS`) para qualquer origem.

## Exemplos

### Formulário do site (navegador, com Turnstile)
```html
<form id="orcamento">
  <input name="nome" required> <input name="telefone" required>
  <input name="destino"> <textarea name="mensagem"></textarea>
  <input type="text" name="website" tabindex="-1" autocomplete="off"
         style="position:absolute;left:-9999px" aria-hidden="true">
  <div class="cf-turnstile" data-sitekey="SUA_SITE_KEY"></div>
  <button>Pedir orçamento</button>
</form>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
<script>
document.getElementById("orcamento").addEventListener("submit", async (e) => {
  e.preventDefault();
  const dados = Object.fromEntries(new FormData(e.target));
  const utm = Object.fromEntries([...new URLSearchParams(location.search)].filter(([k]) => k.startsWith("utm_")));
  const r = await fetch("https://crm.boraaliexcursoes.com.br/api/publico/orcamentos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...dados, ...utm, pagina: location.pathname,
      cf_turnstile_response: dados["cf-turnstile-response"] }),
  });
  // 201 = enviado; 422 = mostrar os campos de (await r.json()).campos
});
</script>
```

### Servidor (cURL)
```bash
curl -X POST "https://crm.boraaliexcursoes.com.br/api/publico/orcamentos" \
  -H "Content-Type: application/json" \
  -H "x-api-key: SUA_CHAVE" \
  -d '{"nome":"Maria Souza","telefone":"11987654321","destino":"Porto Seguro"}'
```

## Segredos (Cloudflare › Worker › Settings › Variables and Secrets)

| Nome | Para quê |
|---|---|
| `CRM_SITE_API_KEY` | chave para chamadas de servidor |
| `TURNSTILE_SECRET_KEY` | validar o token do formulário |
| `SUPABASE_SECRET_KEY` | gravar o lead no banco |

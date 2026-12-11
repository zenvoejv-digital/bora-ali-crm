# CRM Bora Ali Excursões

CRM da Bora Ali Excursões (Salto/SP). Next.js 16 + TypeScript + Tailwind 4 + Supabase, publicado na
**Cloudflare Workers** com `@opennextjs/cloudflare`.

**No ar:** https://crm.boraaliexcursoes.com.br (também em https://bora-ali-crm.zenvoejv.workers.dev). Cada push na `main` publica sozinho pela Cloudflare.

O CRM **convive** com o sistema atual: a planilha Google continua sendo o sistema de reservas
(vagas, contratos, sinal Pix, lista de embarque) e o site continua com a página `gestao/clientes`.
O CRM usa o mesmo banco Supabase (`bora-ali-excursoes`, id `vwndhjoqzecepqbglgbl`) e só **acrescenta** tabelas.

## Etapas

| # | Etapa | Status |
|---|-------|--------|
| 1 | Estrutura, login, papéis, layout com menu lateral | ✅ pronta |
| 2 | Clientes (sobre a tabela existente) + histórico de atendimentos + WhatsApp | próxima |
| 3 | Leads + API pública do site + formulário no site — contrato em [`docs/api-captacao-leads.md`](docs/api-captacao-leads.md) | ✅ pronta |
| 4 | Funil Kanban (arrastar e soltar) | |
| 5 | Pacotes, orçamentos e propostas em PDF | |
| 6 | Reservas e viagens (dados da planilha) | |
| 7 | Financeiro e comissões | |
| 8 | Agenda e lembretes | |
| 9 | Dashboard completo e relatórios | |
| 10 | Usuários, configurações de marca e LGPD (consentimento, exclusão a pedido) | |

Cada etapa só avança com `npm run check` passando (tipos + lint + testes + build).

## Estrutura

```
bora-ali-crm/
├─ src/
│  ├─ proxy.ts                  # renova a sessão e manda para /login quem não está logado
│  ├─ app/
│  │  ├─ layout.tsx             # raiz (pt-BR, fonte)
│  │  ├─ globals.css            # tema; cores da marca em variáveis CSS
│  │  ├─ login/                 # tela de login + server actions (entrar/sair)
│  │  ├─ sem-acesso/            # conta logada mas sem cadastro ativo no CRM
│  │  └─ (crm)/                 # área privada: layout com menu lateral
│  │     ├─ page.tsx            # dashboard
│  │     └─ clientes/, funil/, leads/, ...   # um diretório por módulo
│  ├─ components/               # sidebar, cabeçalho, ícones, módulo em construção
│  └─ lib/
│     ├─ supabase/              # clientes do navegador e do servidor
│     ├─ sessao.ts              # perfil logado, exigirPerfil(), exigirModulo(), marca
│     ├─ permissoes.ts          # módulos e papéis (admin, gestor, vendedor)
│     ├─ marca.ts               # nome, logo e cores (validados)
│     ├─ rotas.ts               # rotas públicas e ?next= seguro
│     └─ validacao/             # esquemas zod
├─ supabase/
│  ├─ migrations/               # SQL de cada etapa (já aplicado no projeto)
│  └─ tests/                    # testes de RLS para rodar no SQL Editor
├─ tests/                       # testes unitários (vitest)
├─ wrangler.jsonc               # Worker da Cloudflare
├─ open-next.config.ts
├─ .env.example / .dev.vars.example
└─ .env.production              # só valores públicos usados no build
```

## Papéis e acesso

| Módulo | admin | gestor | vendedor |
|---|:-:|:-:|:-:|
| Dashboard, Funil, Leads, Clientes, Orçamentos, Pacotes, Reservas, Agenda, Atendimentos | ✓ | ✓ | ✓ |
| Financeiro, Relatórios | ✓ | ✓ | |
| Usuários, Configurações | ✓ | | |

A proteção é em três camadas: o `proxy.ts` exige login; cada página chama `exigirModulo()` no servidor;
e o banco tem **RLS** em todas as tabelas (funções `private.crm_papel()` e `private.crm_tem_papel()`).

## Banco de dados (Supabase)

A etapa 1 criou (migração `supabase/migrations/20261211170000_crm_usuarios_config.sql`, **já aplicada**):

- `crm_usuarios` — quem usa o CRM e com qual papel. A gestora (`boraaliexcursoes@bol.com.br`) entrou como **admin**.
- `crm_config` — nome, cores e logo do CRM (padrão: azul `#0A4D8C`, laranja `#F47B20`).

Nada foi alterado em `gestores`, `clientes`, `reservas`, `viagens_anteriores`, `clientes_resumo` ou
`buscar_cliente`: a página `gestao/clientes` e a cópia da planilha seguem funcionando igual.

### Dar acesso a alguém da equipe (até a tela de Usuários ficar pronta)

1. Supabase › **Authentication › Users › Add user › Create new user** (e-mail + senha, marque *Auto Confirm User*).
2. **SQL Editor** (troque e-mail, nome e papel: `admin`, `gestor` ou `vendedor`):
   ```sql
   insert into public.crm_usuarios (user_id, nome, email, papel)
   select id, 'Nome da Pessoa', email, 'vendedor' from auth.users where email = 'pessoa@exemplo.com';
   ```

Recomendado em **Authentication**: desligar *Allow new users to sign up* (só a equipe cria contas) e
ligar *Leaked password protection* (aparece como aviso no painel de segurança).

### Configurar as URLs de login

Supabase › **Authentication › URL Configuration**:
- *Site URL*: o endereço do CRM (ex.: `https://crm.boraaliexcursoes.com.br`)
- *Redirect URLs*: o mesmo endereço e `http://localhost:3000/**`

## Rodar no computador

```bash
npm install
cp .env.example .env.local     # preencha a chave publicável (Supabase › Project Settings › API Keys)
npm run dev                    # http://localhost:3000
npm run check                  # tipos + lint + testes + build
npm run preview                # roda o Worker da Cloudflare localmente
```

## Publicar na Cloudflare

**Opção A — pelo painel (recomendado, publica a cada push no GitHub)**

1. Cloudflare › **Workers & Pages › Create › Import a repository** › escolha `bora-ali-crm`.
2. *Build command*: `npx opennextjs-cloudflare build` · *Deploy command*: `npx opennextjs-cloudflare deploy`.
3. Em **Settings › Variables and Secrets**, adicione os segredos `SUPABASE_SECRET_KEY` (chave secreta `crm-orcamentos` do Supabase) e `TURNSTILE_SECRET_KEY` (widget "Bora Ali - formulario de orcamento"). Opcional: `CRM_SITE_API_KEY` para chamadas de servidor.
4. Em **Settings › Domains & Routes**, adicione `crm.boraaliexcursoes.com.br`.

**Opção B — pelo terminal**

```bash
npx wrangler login
npx wrangler secret put SUPABASE_SECRET_KEY
npm run deploy
```

As variáveis públicas (`NEXT_PUBLIC_*`) já estão em `.env.production` e `wrangler.jsonc`.
A chave secreta **nunca** vai para o Git nem para variáveis `NEXT_PUBLIC_`.

## Observações técnicas

- `proxy.ts` (antigo middleware) roda no runtime Node, que o OpenNext marca como experimental na Cloudflare.
  Foi testado no `wrangler` local (redireciona corretamente). Mesmo que falhe, as páginas continuam protegidas
  por `exigirModulo()` e pela RLS.
- Imagens sem otimização no servidor (`images.unoptimized`), para não depender do binding de imagens.

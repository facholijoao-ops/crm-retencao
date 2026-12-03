# CRM Retenção

CRM interno da revenda para que nenhum cliente fique sem recontato. Meta: retenção de 61% para 75%+ em uma safra.

Stack: Next.js (App Router) + TypeScript + Tailwind + shadcn/ui na Vercel; Supabase (Postgres, Auth, RLS, Cron, Edge Functions).

## O que já existe (Fase 1 · Base)

| Tela | Perfil | Rota |
| --- | --- | --- |
| Login com código de 6 dígitos por e-mail | todos | `/login` |
| Minha carteira / Clientes da região / Clientes | vendedor / chefe / gerência | `/clientes` |
| Ficha do cliente (dados, Ligar, WhatsApp, compras por ano, contatos, trocar vendedor) | todos | `/clientes/[id]` |
| Importar ERP (.xlsx ou .csv, prévia, erros por linha, modelo vazio) | gerência | `/importar` |
| Configurações: usuários e regiões | gerência | `/configuracoes` |

Quem vê o quê é garantido no banco (RLS), não só na tela: veja `supabase/migrations/*_rls.sql` e
`supabase/tests/01_rls_test.sql`.

## Rodar localmente

Pré-requisitos: Node 22+, Docker e [Supabase CLI](https://supabase.com/docs/guides/local-development).

```bash
npm install
supabase start                 # sobe Postgres, Auth etc., aplica migrations e seed
cp .env.example .env.local     # preencha com a URL e as chaves que o `supabase start` mostra
npm run dev                    # http://localhost:3000
```

Para entrar, use um e-mail do seed (por exemplo `gerencia@example.com`); o código chega no
caixa de e-mails local do Supabase CLI em http://localhost:54324.

### Testes

```bash
npm run lint && npm run typecheck && npm test   # app
supabase test db                                 # pgTAP: RLS, importação, ciclo de compra
```

Sem Docker, `npm run db:test:sem-docker` roda as mesmas migrations, seed e testes num Postgres 16
comum (com uma imitação mínima do `auth` do Supabase e do pgTAP). Serve para desenvolvimento; o CI
usa o Supabase de verdade.

## Banco

- `supabase/migrations/`: uma migration por assunto, nunca editada depois de aplicada.
- `supabase/seed.sql`: **gerado** por `scripts/gerar_seed.py` (`npm run db:seed:gerar`). Dados
  100% fictícios: e-mails `@example.com`, telefones com DDD 00. Nunca use dados reais aqui.
- `supabase/tests/`: testes pgTAP.

Regras principais:

- `ciclo_dias` = média de dias entre as datas de compra (mínimo 30; 90 com uma compra só), recalculado a cada importação.
- Compra nova importada volta o cliente para `ativo` e conclui as tarefas abertas dele.
- Vendedor edita só dados de contato dos próprios clientes; chefe também troca o vendedor, dentro da região;
  gerência edita tudo, importa, cadastra usuários e regiões (trigger `travar_colunas_cliente`).
- Importação: upsert por `codigo_erp`, compras repetidas ignoradas, linhas com erro não são gravadas e
  voltam no relatório. E-mail de vendedor vazio na planilha mantém o vendedor atual (que pode ter sido
  trocado pelo chefe no app).

## Layout da planilha de importação

Um `.xlsx` com as abas `clientes` e `compras` (ou dois `.csv` com `;`). A tela de importação tem o botão
**Baixar modelo vazio**.

- **clientes**: `codigo_erp`*, `nome`*, `cidade`, `uf`, `cultura`, `telefone`, `email_vendedor`, `regiao`*
- **compras**: `codigo_erp_cliente`*, `data`* (dd/mm/aaaa), `valor`* (vírgula decimal, sem R$)

## Supabase hospedado (dev e produção)

1. Rodar as migrations (`supabase db push`) e, só no ambiente de desenvolvimento, o seed.
2. **Authentication > Sign In / Providers**: desligar "Allow new users to sign up" (a gerência cadastra).
3. **Authentication > Emails > Magic Link**: colar `supabase/templates/codigo-login.html` (precisa ter `{{ .Token }}`).
   Conferir "Email OTP Length" = 6.
4. Antes do piloto: SMTP próprio (Resend) e plano Pro.

### Variáveis de ambiente (Vercel e `.env.local`)

| Variável | Onde |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | pública |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | pública (a RLS protege os dados) |
| `SUPABASE_SERVICE_ROLE_KEY` | **só servidor**: usada para criar logins em Configurações |
| `NEXT_PUBLIC_SITE_URL` | endereço público do app |

Nenhuma chave vai para o código. `RESEND_API_KEY` entra na Fase 2.

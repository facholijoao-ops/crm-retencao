-- 02 · Tabelas
-- Segue o modelo do projeto, com estes acréscimos:
--   regioes.gerente_id   gerente responsável pelas escaladas da região (decisão 7)
--   usuarios.ativo       vendedor desligado continua no histórico, mas sai das listas
--   clientes.uf          coluna nova do layout de importação
--   tarefas.concluida_em quando a tarefa foi concluída
--   regras_regua         linha única (id = 1)

create table public.regioes (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  chefe_id uuid,
  gerente_id uuid
);

create table public.usuarios (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null,
  email text not null unique,
  perfil public.perfil not null,
  regiao_id uuid references public.regioes (id),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  constraint usuarios_regiao_por_perfil check (
    (perfil = 'gerencia') or (regiao_id is not null)
  )
);

alter table public.regioes
  add constraint regioes_chefe_id_fkey foreign key (chefe_id) references public.usuarios (id) on delete set null,
  add constraint regioes_gerente_id_fkey foreign key (gerente_id) references public.usuarios (id) on delete set null;

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  codigo_erp text unique not null,
  nome text not null,
  cidade text,
  uf char(2),
  cultura text,
  telefone text,
  vendedor_id uuid references public.usuarios (id) on delete set null,
  regiao_id uuid references public.regioes (id) not null,
  ultima_compra date,
  ciclo_dias int not null default 90 check (ciclo_dias > 0),
  status public.status_cliente not null default 'ativo',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.compras (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references public.clientes (id) on delete cascade not null,
  data date not null,
  valor numeric(14, 2) not null,
  importada_em timestamptz not null default now(),
  unique (cliente_id, data, valor)
);

create table public.contatos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references public.clientes (id) on delete cascade not null,
  usuario_id uuid references public.usuarios (id) not null,
  tipo public.tipo_contato not null,
  data timestamptz not null default now(),
  resultado text,
  observacao text
);

create table public.tarefas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references public.clientes (id) on delete cascade not null,
  responsavel_id uuid references public.usuarios (id) not null,
  nivel public.nivel_tarefa not null,
  prazo date not null,
  status public.status_tarefa not null default 'aberta',
  origem text not null default 'regua' check (origem in ('regua', 'manual')),
  criada_em timestamptz not null default now(),
  concluida_em timestamptz
);

create table public.regras_regua (
  id int primary key default 1 check (id = 1),
  prazo_vendedor_dias int not null default 3 check (prazo_vendedor_dias > 0),
  prazo_chefe_dias int not null default 7 check (prazo_chefe_dias > 0),
  multiplicador_inativo numeric not null default 2 check (multiplicador_inativo >= 1)
);

insert into public.regras_regua (id) values (1);

comment on column public.clientes.ciclo_dias is
  'Média de dias entre compras (mínimo 30; 90 quando há só uma compra). Recalculado a cada importação.';

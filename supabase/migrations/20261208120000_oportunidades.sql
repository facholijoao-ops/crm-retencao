-- Fase 5 · Oportunidades e pedidos
-- produtos            catálogo (vem do ERP pela importação; a gerência também pode ajustar)
-- etapas_funil        etapas do kanban, configuráveis; uma de ganho e uma de perda, fixas
-- oportunidades       venda em andamento de um cliente; ganho vira pedido e se liga à compra importada
-- itens_oportunidade  produtos da proposta; o valor previsto é a soma dos itens
-- empresa             dados e logo que vão no PDF da proposta
-- Quem vê o quê segue a carteira: vendedor as dele, chefe as da região, gerência todas.

-- ---------- produtos ----------
create table public.produtos (
  id uuid primary key default gen_random_uuid(),
  codigo_erp text not null unique,
  nome text not null,
  categoria text not null default 'outro'
    check (categoria in ('semente', 'defensivo', 'fertilizante', 'nutricao_animal', 'maquinario', 'outro')),
  unidade text not null default 'un',
  preco_tabela numeric(14, 2) not null default 0 check (preco_tabela >= 0),
  ativo boolean not null default true,
  atualizado_em timestamptz not null default now()
);

create index produtos_nome_idx on public.produtos (lower(nome));

create trigger produtos_atualizado_em
  before update on public.produtos
  for each row execute function public.tocar_atualizado_em();

-- ---------- etapas do funil ----------
create table public.etapas_funil (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  ordem int not null,
  tipo text not null default 'aberta' check (tipo in ('aberta', 'ganho', 'perdido')),
  ativa boolean not null default true
);

-- uma etapa de ganho e uma de perda, nunca mais
create unique index etapas_funil_tipo_fechada on public.etapas_funil (tipo) where tipo <> 'aberta';

insert into public.etapas_funil (nome, ordem, tipo) values
  ('Prospecção', 10, 'aberta'),
  ('Proposta', 20, 'aberta'),
  ('Negociação', 30, 'aberta'),
  ('Ganho', 90, 'ganho'),
  ('Perdido', 100, 'perdido');

-- ---------- dados da empresa (cabeçalho da proposta) ----------
create table public.empresa (
  id int primary key default 1 check (id = 1),
  nome text not null default 'Nossa empresa',
  cnpj text,
  telefone text,
  endereco text,
  -- imagem PNG ou JPEG em data URL, até ~300 KB
  logo text check (logo is null or (logo ~ '^data:image/(png|jpeg);base64,' and length(logo) <= 400000)),
  validade_proposta_dias int not null default 15 check (validade_proposta_dias between 1 and 180),
  condicoes text
);
insert into public.empresa (id) values (1);

-- ---------- safra de uma data (ex.: 03/12/2026 com início em julho → '2026/27') ----------
create or replace function public.safra_de(p_data date)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when m = 1 then extract(year from p_data)::int::text
    when extract(month from p_data)::int >= m
      then extract(year from p_data)::int || '/' || lpad(((extract(year from p_data)::int + 1) % 100)::text, 2, '0')
    else (extract(year from p_data)::int - 1) || '/' || lpad((extract(year from p_data)::int % 100)::text, 2, '0')
  end
  from (select coalesce((select inicio_safra_mes from public.regras_regua where id = 1), 7) as m) r
$$;

grant execute on function public.safra_de(date) to authenticated, service_role;

-- ---------- oportunidades ----------
create table public.oportunidades (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity unique,
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  vendedor_id uuid not null references public.usuarios (id),
  titulo text,
  safra text not null,
  etapa_id uuid not null references public.etapas_funil (id),
  valor_previsto numeric(14, 2) not null default 0 check (valor_previsto >= 0),
  data_prevista date,
  observacao text,
  motivo_perda text check (motivo_perda in ('preco', 'prazo', 'concorrente', 'credito', 'outro')),
  obs_perda text,
  criada_em timestamptz not null default now(),
  atualizada_em timestamptz not null default now(),
  fechada_em timestamptz,
  -- compra do ERP que faturou este pedido (ligada sozinha na importação)
  compra_id uuid unique references public.compras (id) on delete set null
);

create index oportunidades_cliente_idx on public.oportunidades (cliente_id);
create index oportunidades_vendedor_idx on public.oportunidades (vendedor_id);
create index oportunidades_etapa_idx on public.oportunidades (etapa_id);
create index oportunidades_safra_idx on public.oportunidades (safra);

create table public.itens_oportunidade (
  id uuid primary key default gen_random_uuid(),
  oportunidade_id uuid not null references public.oportunidades (id) on delete cascade,
  produto_id uuid references public.produtos (id) on delete set null,
  descricao text not null,
  unidade text not null default 'un',
  quantidade numeric(14, 3) not null check (quantidade > 0),
  preco_unitario numeric(14, 2) not null check (preco_unitario >= 0),
  desconto_pct numeric(5, 2) not null default 0 check (desconto_pct between 0 and 100),
  valor numeric(14, 2) generated always as (round(quantidade * preco_unitario * (1 - desconto_pct / 100), 2)) stored,
  ordem int not null default 0
);

create index itens_oportunidade_op_idx on public.itens_oportunidade (oportunidade_id);

-- ---------- regras da oportunidade ----------
-- etapa de perda exige motivo; fechar marca a data; reabrir limpa; vendedor precisa ser da região do cliente;
-- ninguém liga compra à mão (só a importação)
create or replace function public.regras_oportunidade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tipo text;
  v_tipo_antes text;
  v_regiao uuid;
  v_interno boolean := coalesce(current_setting('crm.interno', true), '') = 'on';
begin
  select e.tipo into v_tipo from public.etapas_funil e where e.id = new.etapa_id;
  if tg_op = 'UPDATE' then
    select e.tipo into v_tipo_antes from public.etapas_funil e where e.id = old.etapa_id;
  end if;

  if new.safra is null or btrim(new.safra) = '' then
    new.safra := public.safra_de(coalesce(new.data_prevista, (now() at time zone 'America/Sao_Paulo')::date));
  end if;

  if v_tipo = 'perdido' then
    if new.motivo_perda is null then
      raise exception 'Informe o motivo da perda' using errcode = '23514';
    end if;
    if new.motivo_perda = 'outro' and nullif(btrim(coalesce(new.obs_perda, '')), '') is null then
      raise exception 'Descreva o motivo da perda' using errcode = '23514';
    end if;
  else
    new.motivo_perda := null;
    new.obs_perda := null;
  end if;

  if v_tipo = 'aberta' then
    new.fechada_em := null;
  elsif tg_op = 'INSERT' or v_tipo_antes is distinct from v_tipo then
    new.fechada_em := now();
  else
    new.fechada_em := old.fechada_em;
  end if;

  if not v_interno and (tg_op = 'INSERT' and new.compra_id is not null
                        or tg_op = 'UPDATE' and new.compra_id is distinct from old.compra_id) then
    raise exception 'A compra é ligada ao pedido pela importação do ERP' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' or new.vendedor_id is distinct from old.vendedor_id or new.cliente_id is distinct from old.cliente_id then
    select c.regiao_id into v_regiao from public.clientes c where c.id = new.cliente_id;
    if not exists (
      select 1 from public.usuarios u
      where u.id = new.vendedor_id and u.ativo
        and (u.perfil <> 'vendedor' or u.regiao_id = v_regiao)
    ) then
      raise exception 'O vendedor da oportunidade precisa estar ativo e ser da região do cliente' using errcode = '23514';
    end if;
  end if;

  new.atualizada_em := now();
  return new;
end;
$$;

create trigger oportunidades_regras
  before insert or update on public.oportunidades
  for each row execute function public.regras_oportunidade();

-- valor previsto = soma dos itens (quando há itens); itens só mudam com a oportunidade aberta
create or replace function public.itens_oportunidade_mudaram()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_op uuid := coalesce(new.oportunidade_id, old.oportunidade_id);
begin
  if exists (
    select 1 from public.oportunidades o join public.etapas_funil e on e.id = o.etapa_id
    where o.id = v_op and e.tipo <> 'aberta'
  ) and coalesce(current_setting('crm.interno', true), '') <> 'on' then
    raise exception 'Oportunidade fechada: volte para uma etapa em andamento para mudar os itens' using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' and new.oportunidade_id is distinct from old.oportunidade_id then
    raise exception 'Item não muda de oportunidade' using errcode = '23514';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger itens_oportunidade_travar
  before insert or update or delete on public.itens_oportunidade
  for each row execute function public.itens_oportunidade_mudaram();

create or replace function public.somar_itens_oportunidade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.oportunidades o
  set valor_previsto = coalesce((select sum(i.valor) from public.itens_oportunidade i where i.oportunidade_id = o.id), 0)
  where o.id = coalesce(new.oportunidade_id, old.oportunidade_id);
  return null;
end;
$$;

create trigger itens_oportunidade_somar
  after insert or update or delete on public.itens_oportunidade
  for each row execute function public.somar_itens_oportunidade();

-- ---------- ganho → pedido → compra importada ----------
-- Compra nova de um cliente liga ao pedido ganho mais antigo ainda sem compra, ganho até 7 dias depois
-- da data da compra e no máximo 120 dias antes dela.
create or replace function public.ligar_compra_pedido()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_op uuid;
begin
  select o.id into v_op
  from public.oportunidades o
  join public.etapas_funil e on e.id = o.etapa_id
  where o.cliente_id = new.cliente_id
    and e.tipo = 'ganho'
    and o.compra_id is null
    and (o.fechada_em at time zone 'America/Sao_Paulo')::date between new.data - 120 and new.data + 7
  order by o.fechada_em, o.numero
  limit 1
  for update of o skip locked;

  if v_op is not null then
    perform set_config('crm.interno', 'on', true);
    update public.oportunidades set compra_id = new.id where id = v_op;
  end if;
  return null;
end;
$$;

create trigger compras_ligar_pedido
  after insert on public.compras
  for each row execute function public.ligar_compra_pedido();

revoke execute on function public.regras_oportunidade() from public, anon, authenticated;
revoke execute on function public.itens_oportunidade_mudaram() from public, anon, authenticated;
revoke execute on function public.somar_itens_oportunidade() from public, anon, authenticated;
revoke execute on function public.ligar_compra_pedido() from public, anon, authenticated;

-- ---------- importação do catálogo ----------
create or replace function public.importar_produtos(p_produtos jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  v_linha int;
  v_codigo text;
  v_nome text;
  v_cat text;
  v_preco numeric;
  v_vistos text[] := '{}';
  v_inserido boolean;
  v_erros jsonb := '[]'::jsonb;
  n_criados int := 0;
  n_atualizados int := 0;
begin
  if public.meu_perfil() is distinct from 'gerencia' then
    raise exception 'Só a gerência pode importar dados do ERP' using errcode = '42501';
  end if;

  for r in select * from jsonb_array_elements(coalesce(p_produtos, '[]'::jsonb)) loop
    v_linha := nullif(r ->> 'linha', '')::int;
    v_codigo := nullif(btrim(r ->> 'codigo_erp'), '');
    v_nome := nullif(btrim(r ->> 'nome'), '');
    v_cat := coalesce(nullif(btrim(r ->> 'categoria'), ''), 'outro');
    v_preco := public.ler_valor_br(r -> 'preco_tabela');
    begin
      if v_codigo is null then raise exception 'codigo_erp vazio'; end if;
      if v_codigo = any (v_vistos) then raise exception 'codigo_erp % repetido na planilha', v_codigo; end if;
      if v_nome is null then raise exception 'nome vazio'; end if;
      if v_cat not in ('semente', 'defensivo', 'fertilizante', 'nutricao_animal', 'maquinario', 'outro') then
        raise exception 'categoria "%" inválida', v_cat;
      end if;
      if v_preco is null or v_preco < 0 then raise exception 'preco_tabela inválido'; end if;

      insert into public.produtos (codigo_erp, nome, categoria, unidade, preco_tabela, ativo)
      values (v_codigo, v_nome, v_cat, coalesce(nullif(btrim(r ->> 'unidade'), ''), 'un'), v_preco, true)
      on conflict (codigo_erp) do update
        set nome = excluded.nome, categoria = excluded.categoria, unidade = excluded.unidade,
            preco_tabela = excluded.preco_tabela, ativo = true
      returning (xmax = 0) into v_inserido;
      if v_inserido then n_criados := n_criados + 1; else n_atualizados := n_atualizados + 1; end if;
      v_vistos := v_vistos || v_codigo;
    exception when others then
      v_erros := v_erros || jsonb_build_object('aba', 'produtos', 'linha', v_linha, 'motivo', sqlerrm);
    end;
  end loop;

  return jsonb_build_object('produtos_criados', n_criados, 'produtos_atualizados', n_atualizados, 'erros', v_erros);
end;
$$;

revoke execute on function public.importar_produtos(jsonb) from public, anon;
grant execute on function public.importar_produtos(jsonb) to authenticated, service_role;

-- ---------- RLS ----------
alter table public.produtos enable row level security;
alter table public.etapas_funil enable row level security;
alter table public.empresa enable row level security;
alter table public.oportunidades enable row level security;
alter table public.itens_oportunidade enable row level security;

-- quem pode mexer numa oportunidade (usada nas policies dos itens)
create or replace function public.posso_editar_oportunidade(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.oportunidades o
    join public.clientes c on c.id = o.cliente_id
    where o.id = p_id
      and (public.meu_perfil() = 'gerencia'
           or o.vendedor_id = (select auth.uid())
           or (public.meu_perfil() = 'chefe' and c.regiao_id = public.minha_regiao()))
  )
$$;
revoke execute on function public.posso_editar_oportunidade(uuid) from public, anon;
grant execute on function public.posso_editar_oportunidade(uuid) to authenticated, service_role;

create policy produtos_select on public.produtos for select to authenticated
  using ((select public.meu_perfil()) is not null);
create policy produtos_gerencia_all on public.produtos for all to authenticated
  using ((select public.meu_perfil()) = 'gerencia') with check ((select public.meu_perfil()) = 'gerencia');

create policy etapas_select on public.etapas_funil for select to authenticated
  using ((select public.meu_perfil()) is not null);
create policy etapas_gerencia_all on public.etapas_funil for all to authenticated
  using ((select public.meu_perfil()) = 'gerencia') with check ((select public.meu_perfil()) = 'gerencia');

create policy empresa_select on public.empresa for select to authenticated
  using ((select public.meu_perfil()) is not null);
create policy empresa_gerencia_update on public.empresa for update to authenticated
  using ((select public.meu_perfil()) = 'gerencia') with check ((select public.meu_perfil()) = 'gerencia');

create policy oportunidades_select on public.oportunidades for select to authenticated
  using (
    vendedor_id = (select auth.uid())
    or exists (select 1 from public.clientes c where c.id = oportunidades.cliente_id)
  );

-- vendedor cria só em nome próprio, para cliente da carteira; chefe e gerência para quem quiserem
create policy oportunidades_insert on public.oportunidades for insert to authenticated
  with check (
    exists (select 1 from public.clientes c where c.id = oportunidades.cliente_id)
    and ((select public.meu_perfil()) in ('chefe', 'gerencia') or vendedor_id = (select auth.uid()))
  );

create policy oportunidades_update on public.oportunidades for update to authenticated
  using (
    (select public.meu_perfil()) = 'gerencia'
    or vendedor_id = (select auth.uid())
    or ((select public.meu_perfil()) = 'chefe' and exists (select 1 from public.clientes c where c.id = oportunidades.cliente_id))
  )
  with check (
    (select public.meu_perfil()) = 'gerencia'
    or ((select public.meu_perfil()) = 'chefe' and exists (select 1 from public.clientes c where c.id = oportunidades.cliente_id))
    or (vendedor_id = (select auth.uid()) and exists (select 1 from public.clientes c where c.id = oportunidades.cliente_id))
  );

create policy oportunidades_delete on public.oportunidades for delete to authenticated
  using ((select public.meu_perfil()) = 'gerencia' or (vendedor_id = (select auth.uid()) and compra_id is null));

create policy itens_select on public.itens_oportunidade for select to authenticated
  using (exists (select 1 from public.oportunidades o where o.id = itens_oportunidade.oportunidade_id));
create policy itens_insert on public.itens_oportunidade for insert to authenticated
  with check (public.posso_editar_oportunidade(oportunidade_id));
create policy itens_update on public.itens_oportunidade for update to authenticated
  using (public.posso_editar_oportunidade(oportunidade_id)) with check (public.posso_editar_oportunidade(oportunidade_id));
create policy itens_delete on public.itens_oportunidade for delete to authenticated
  using (public.posso_editar_oportunidade(oportunidade_id));

grant select, insert, update, delete on public.produtos, public.etapas_funil, public.oportunidades, public.itens_oportunidade
  to authenticated;
grant select, update on public.empresa to authenticated;
grant usage on sequence public.oportunidades_numero_seq to authenticated;
grant select, insert, update, delete on public.produtos, public.etapas_funil, public.empresa, public.oportunidades,
  public.itens_oportunidade to service_role;

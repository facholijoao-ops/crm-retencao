-- Fase 6 · Calendário agrícola e régua por safra
-- O cliente agro compra em janelas (pré-plantio, plantio, cobertura, colheita…). A régua passa a saber disso.
--
-- culturas            ticket médio anual por hectare (ou por cabeça, na pecuária), editável pela gerência
-- calendario_safra    janelas de cada cultura por região (sem região = vale para todas), editável pela gerência
-- clientes            ganha culturas[], area_ha e cabecas; a coluna cultura passa a ser a safra principal
-- regras_regua        antecedencia_janela_dias: quantos dias antes da janela de compra a régua avisa
-- potencial_clientes  potencial = área × ticket/ha (+ cabeças × ticket/cabeça); share of wallet = compras 12 meses ÷ potencial
-- janelas_chegando()  clientes com janela de compra nos próximos dias e o potencial ainda não capturado
-- rodar_regua()       novo passo: cria tarefa de recontato antes da janela de compra (origem 'janela')

-- ---------- culturas ----------
create table public.culturas (
  nome text primary key check (nome = lower(btrim(nome)) and nome <> ''),
  base text not null default 'ha' check (base in ('ha', 'cabeca')),
  ticket_medio numeric(14, 2) not null default 0 check (ticket_medio >= 0),
  atualizada_em timestamptz not null default now()
);
comment on table public.culturas is 'Ticket médio anual de compra por hectare (ou por cabeça) de cada cultura.';

-- valores de exemplo para começar: a gerência ajusta em Configurações
insert into public.culturas (nome, base, ticket_medio) values
  ('soja', 'ha', 2500),
  ('milho', 'ha', 2200),
  ('algodão', 'ha', 6000),
  ('cana', 'ha', 1800),
  ('café', 'ha', 5000),
  ('hortifruti', 'ha', 8000),
  ('gado de corte', 'cabeca', 250),
  ('gado de leite', 'cabeca', 900);

-- ---------- calendário da safra ----------
create table public.calendario_safra (
  id uuid primary key default gen_random_uuid(),
  cultura text not null references public.culturas (nome) on update cascade on delete cascade,
  regiao_id uuid references public.regioes (id) on delete cascade,
  etapa text not null check (etapa in ('pre_plantio', 'plantio', 'cobertura', 'colheita', 'seca', 'aguas', 'outra')),
  mes_inicio int not null check (mes_inicio between 1 and 12),
  mes_fim int not null check (mes_fim between 1 and 12),
  -- janela em que o cliente compra insumos: a régua avisa antes dela
  compra boolean not null default true
);

-- uma linha por cultura, etapa e região (a linha sem região é o padrão de todas)
create unique index calendario_safra_unico
  on public.calendario_safra (cultura, etapa, coalesce(regiao_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index calendario_safra_regiao_idx on public.calendario_safra (regiao_id);

insert into public.calendario_safra (cultura, etapa, mes_inicio, mes_fim, compra) values
  ('soja', 'pre_plantio', 7, 8, true),
  ('soja', 'plantio', 9, 11, false),
  ('soja', 'cobertura', 12, 1, true),
  ('soja', 'colheita', 1, 4, false),
  ('milho', 'pre_plantio', 12, 1, true),
  ('milho', 'plantio', 1, 3, false),
  ('milho', 'cobertura', 3, 4, true),
  ('milho', 'colheita', 6, 8, false),
  ('algodão', 'pre_plantio', 10, 11, true),
  ('algodão', 'plantio', 12, 1, false),
  ('algodão', 'cobertura', 2, 3, true),
  ('algodão', 'colheita', 6, 8, false),
  ('cana', 'pre_plantio', 2, 3, true),
  ('cana', 'plantio', 3, 5, false),
  ('cana', 'cobertura', 10, 12, true),
  ('cana', 'colheita', 4, 11, false),
  ('café', 'cobertura', 10, 12, true),
  ('café', 'colheita', 5, 8, false),
  ('gado de corte', 'seca', 5, 9, true),
  ('gado de corte', 'aguas', 11, 3, true),
  ('gado de leite', 'seca', 5, 9, true);

-- ---------- campos novos no cliente ----------
alter table public.clientes
  add column culturas text[] not null default '{}',
  add column area_ha numeric(12, 2) check (area_ha is null or area_ha >= 0),
  add column cabecas int check (cabecas is null or cabecas >= 0);

comment on column public.clientes.cultura is 'Safra principal do cliente (também entra em culturas).';
comment on column public.clientes.culturas is 'Todas as culturas/atividades do cliente, em minúsculas.';

-- culturas em minúsculas, sem repetidas; a safra principal sempre está na lista (e é a primeira)
create or replace function public.normalizar_culturas_cliente()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_lista text[];
begin
  new.cultura := nullif(lower(btrim(coalesce(new.cultura, ''))), '');
  select coalesce(array_agg(x order by ord), '{}') into v_lista
  from (
    select x, min(ord) as ord
    from unnest(new.culturas) with ordinality as u(x0, ord), lateral (select nullif(lower(btrim(x0)), '') as x) l
    where x is not null
    group by x
  ) s;
  if new.cultura is null then
    -- a planilha pode limpar a safra principal; só preenche sozinha quando a lista muda (ou no cadastro)
    if tg_op = 'INSERT' or new.culturas is distinct from old.culturas then
      new.cultura := v_lista[1];
    end if;
  elsif not new.cultura = any (v_lista) then
    v_lista := array_prepend(new.cultura, v_lista);
  end if;
  new.culturas := v_lista;
  return new;
end;
$$;

create trigger clientes_culturas
  before insert or update of cultura, culturas on public.clientes
  for each row execute function public.normalizar_culturas_cliente();

update public.clientes set culturas = array[cultura] where cultura is not null;

create index clientes_culturas_idx on public.clientes using gin (culturas);

-- ---------- regra da régua ----------
alter table public.regras_regua
  add column antecedencia_janela_dias int not null default 30 check (antecedencia_janela_dias between 0 and 120);
comment on column public.regras_regua.antecedencia_janela_dias is
  'Dias antes da janela de compra em que a régua cria o recontato (0 = desligado).';

-- tarefas que nascem da janela de compra
alter table public.tarefas drop constraint tarefas_origem_check;
alter table public.tarefas
  add constraint tarefas_origem_check check (origem in ('regua', 'manual', 'janela')),
  add column janela_inicio date,
  add column janela_cultura text,
  add column janela_etapa text;

create index tarefas_janela_idx on public.tarefas (cliente_id, janela_inicio) where origem = 'janela';

-- ---------- janelas de um cliente ----------
-- Primeiro dia do próximo mes_inicio a partir de p_data (hoje conta).
create or replace function public.proximo_inicio(p_mes int, p_data date)
returns date
language sql
immutable
set search_path = ''
as $$
  select case
    when make_date(extract(year from p_data)::int, p_mes, 1) >= p_data
      then make_date(extract(year from p_data)::int, p_mes, 1)
    else make_date(extract(year from p_data)::int + 1, p_mes, 1)
  end
$$;

-- Calendário que vale para a região: a linha da região substitui a padrão da mesma cultura e etapa.
create or replace view public.calendario_efetivo
with (security_invoker = true) as
select g.id as regiao_id, c.id, c.cultura, c.etapa, c.mes_inicio, c.mes_fim, c.compra
from public.regioes g
join public.calendario_safra c on c.regiao_id = g.id
   or (c.regiao_id is null and not exists (
         select 1 from public.calendario_safra c2
         where c2.regiao_id = g.id and c2.cultura = c.cultura and c2.etapa = c.etapa));

-- ---------- potencial e share of wallet ----------
-- potencial anual = área × soma dos tickets/ha das culturas agrícolas + cabeças × soma dos tickets/cabeça
-- comprado_12m = compras dos últimos 12 meses; share = comprado ÷ potencial
create or replace view public.potencial_clientes
with (security_invoker = true) as
select
  c.id as cliente_id,
  p.potencial,
  coalesce(v.comprado, 0)::numeric(14, 2) as comprado_12m,
  case when p.potencial > 0 then round(coalesce(v.comprado, 0) / p.potencial, 4) end as share,
  case when p.potencial > 0 then greatest(p.potencial - coalesce(v.comprado, 0), 0)::numeric(14, 2) end as nao_capturado
from public.clientes c
cross join lateral (
  select nullif(
    coalesce(c.area_ha, 0) * coalesce(sum(k.ticket_medio) filter (where k.base = 'ha'), 0)
    + coalesce(c.cabecas, 0) * coalesce(sum(k.ticket_medio) filter (where k.base = 'cabeca'), 0),
    0)::numeric(14, 2) as potencial
  from public.culturas k
  where k.nome = any (c.culturas)
) p
left join lateral (
  select sum(x.valor) as comprado
  from public.compras x
  where x.cliente_id = c.id
    and x.data > (now() at time zone 'America/Sao_Paulo')::date - 365
) v on true;

-- ---------- janelas chegando ----------
-- Próxima janela de compra de cada cliente (a mais próxima, entre as culturas dele) dentro de p_dias.
-- security invoker: cada perfil vê só a própria carteira.
create or replace function public.janelas_chegando(
  p_dias int default 60,
  p_regiao uuid default null,
  p_data date default null
)
returns table (
  cliente_id uuid,
  nome text,
  cidade text,
  uf text,
  regiao_id uuid,
  vendedor_id uuid,
  status public.status_cliente,
  cultura text,
  etapa text,
  inicio date,
  dias int,
  potencial numeric,
  comprado_12m numeric,
  share numeric,
  nao_capturado numeric
)
language sql
stable
set search_path = ''
as $$
  with d as (select coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date) as hoje),
  prox as (
    select distinct on (c.id)
      c.id, c.nome, c.cidade, c.uf::text, c.regiao_id, c.vendedor_id, c.status,
      e.cultura, e.etapa, public.proximo_inicio(e.mes_inicio, d.hoje) as inicio
    from public.clientes c
    cross join d
    join public.calendario_efetivo e on e.regiao_id = c.regiao_id and e.compra and e.cultura = any (c.culturas)
    where p_regiao is null or c.regiao_id = p_regiao
    order by c.id, public.proximo_inicio(e.mes_inicio, d.hoje), e.cultura
  )
  select p.id, p.nome, p.cidade, p.uf, p.regiao_id, p.vendedor_id, p.status, p.cultura, p.etapa, p.inicio,
         (p.inicio - d.hoje)::int, pc.potencial, pc.comprado_12m, pc.share, pc.nao_capturado
  from prox p
  cross join d
  left join public.potencial_clientes pc on pc.cliente_id = p.id
  where p.inicio - d.hoje <= greatest(p_dias, 0)
  order by p.inicio, pc.nao_capturado desc nulls last, p.nome
$$;

grant execute on function public.janelas_chegando(int, uuid, date) to authenticated, service_role;
grant execute on function public.proximo_inicio(int, date) to authenticated, service_role;

-- ---------- importação: culturas, área e cabeças ----------
-- Recebe as linhas da aba clientes que trazem culturas, area_ha ou cabecas (as outras colunas já
-- passaram pelo importar_erp). Coluna vazia mantém o que está no CRM.
create or replace function public.importar_perfil_agro(p_linhas jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  v_linha int;
  v_codigo text;
  v_culturas text[];
  v_area numeric;
  v_cabecas numeric;
  v_n int := 0;
  v_erros jsonb := '[]'::jsonb;
begin
  if public.meu_perfil() is distinct from 'gerencia' then
    raise exception 'Só a gerência pode importar dados do ERP' using errcode = '42501';
  end if;
  perform set_config('crm.interno', 'on', true);

  for r in select * from jsonb_array_elements(coalesce(p_linhas, '[]'::jsonb)) loop
    v_linha := nullif(r ->> 'linha', '')::int;
    v_codigo := nullif(btrim(r ->> 'codigo_erp'), '');
    begin
      if v_codigo is null then raise exception 'codigo_erp vazio'; end if;
      v_culturas := case when nullif(btrim(r ->> 'culturas'), '') is null then null
                         else regexp_split_to_array(r ->> 'culturas', '\s*[;,/]\s*') end;
      v_area := case when nullif(btrim(r ->> 'area_ha'), '') is null then null
                     else public.ler_valor_br(r -> 'area_ha') end;
      if nullif(btrim(r ->> 'area_ha'), '') is not null and (v_area is null or v_area < 0) then
        raise exception 'area_ha "%" inválida', r ->> 'area_ha';
      end if;
      v_cabecas := case when nullif(btrim(r ->> 'cabecas'), '') is null then null
                        else public.ler_valor_br(r -> 'cabecas') end;
      if nullif(btrim(r ->> 'cabecas'), '') is not null and (v_cabecas is null or v_cabecas < 0 or v_cabecas <> trunc(v_cabecas)) then
        raise exception 'cabecas "%" inválida (número inteiro)', r ->> 'cabecas';
      end if;

      update public.clientes c
      set culturas = coalesce(v_culturas, c.culturas),
          area_ha = coalesce(v_area, c.area_ha),
          cabecas = coalesce(v_cabecas::int, c.cabecas)
      where c.codigo_erp = v_codigo;
      if not found then raise exception 'cliente % não encontrado', v_codigo; end if;
      v_n := v_n + 1;
    exception when others then
      v_erros := v_erros || jsonb_build_object('aba', 'clientes', 'linha', v_linha, 'motivo', sqlerrm);
    end;
  end loop;

  return jsonb_build_object('perfis_atualizados', v_n, 'erros', v_erros);
end;
$$;

revoke execute on function public.importar_perfil_agro(jsonb) from public, anon;
grant execute on function public.importar_perfil_agro(jsonb) to authenticated, service_role;

-- ---------- a régua, com o passo da janela de compra ----------
create or replace function public.rodar_regua(p_data date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_data date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);
  r public.regras_regua;
  v_cli record;
  v_tar record;
  v_resp record;
  v_em_risco int := 0;
  v_novas int := 0;
  v_janela int := 0;
  v_para_chefe int := 0;
  v_para_gerencia int := 0;
  v_inativos int := 0;
  v_resumo jsonb;
begin
  perform set_config('crm.interno', 'on', true);
  select * into r from public.regras_regua where id = 1;

  -- 1. Passou do ritmo de compra: vira "em risco" e ganha tarefa.
  --    Uma tarefa por episódio: se já houve tarefa da régua depois da última compra
  --    (e alguém já conversou com o cliente), não cria outra até ele comprar de novo.
  for v_cli in
    select c.id, c.vendedor_id, c.regiao_id, c.ultima_compra, c.ciclo_dias, c.status
    from public.clientes c
    where c.ultima_compra is not null
      and v_data > c.ultima_compra + c.ciclo_dias
    order by c.id
  loop
    if v_cli.status = 'ativo' then
      update public.clientes set status = 'em_risco' where id = v_cli.id;
      v_em_risco := v_em_risco + 1;
    end if;

    if public.regiao_na_regua(v_cli.regiao_id) and not exists (
      select 1 from public.tarefas t
      where t.cliente_id = v_cli.id
        and (t.status = 'aberta'
             or (t.origem = 'regua' and (t.criada_em at time zone 'America/Sao_Paulo')::date >= v_cli.ultima_compra))
    ) then
      select * into v_resp from public.responsavel_da_regua(v_cli.vendedor_id, v_cli.regiao_id, 1);
      if v_resp.id is not null then
        insert into public.tarefas (cliente_id, responsavel_id, nivel, prazo, origem, motivo)
        values (
          v_cli.id, v_resp.id, v_resp.nivel, v_data + r.prazo_vendedor_dias, 'regua',
          format('Sem comprar há %s dias (ritmo normal: %s dias)', v_data - v_cli.ultima_compra, v_cli.ciclo_dias)
        );
        v_novas := v_novas + 1;
      end if;
    end if;
  end loop;

  -- 1b. Janela de compra chegando (calendário da safra): recontato antes dela.
  --     Uma tarefa por janela (data de início); não cria se o cliente já comprou nesse intervalo
  --     ou se já tem tarefa aberta.
  if r.antecedencia_janela_dias > 0 then
    for v_cli in
      select distinct on (c.id)
        c.id, c.vendedor_id, c.regiao_id, e.cultura, e.etapa,
        public.proximo_inicio(e.mes_inicio, v_data) as inicio
      from public.clientes c
      join public.calendario_efetivo e on e.regiao_id = c.regiao_id and e.compra and e.cultura = any (c.culturas)
      where public.regiao_na_regua(c.regiao_id)
        and public.proximo_inicio(e.mes_inicio, v_data) - v_data <= r.antecedencia_janela_dias
      order by c.id, public.proximo_inicio(e.mes_inicio, v_data), e.cultura
    loop
      continue when exists (select 1 from public.tarefas t where t.cliente_id = v_cli.id and t.status = 'aberta');
      continue when exists (
        select 1 from public.tarefas t
        where t.cliente_id = v_cli.id and t.origem = 'janela' and t.janela_inicio = v_cli.inicio);
      continue when exists (
        select 1 from public.compras p
        where p.cliente_id = v_cli.id and p.data >= v_cli.inicio - r.antecedencia_janela_dias);

      select * into v_resp from public.responsavel_da_regua(v_cli.vendedor_id, v_cli.regiao_id, 1);
      continue when v_resp.id is null;

      insert into public.tarefas
        (cliente_id, responsavel_id, nivel, prazo, origem, motivo, janela_inicio, janela_cultura, janela_etapa)
      values (
        v_cli.id, v_resp.id, v_resp.nivel,
        least(v_data + r.prazo_vendedor_dias, greatest(v_cli.inicio - 1, v_data)),
        'janela',
        format('%s de %s começa em %s', case v_cli.etapa
            when 'pre_plantio' then 'Pré-plantio' when 'plantio' then 'Plantio' when 'cobertura' then 'Cobertura'
            when 'colheita' then 'Colheita' when 'seca' then 'Período seco' when 'aguas' then 'Período das águas'
            else 'Janela de compra' end,
          v_cli.cultura, to_char(v_cli.inicio, 'DD/MM/YYYY')),
        v_cli.inicio, v_cli.cultura, v_cli.etapa
      );
      v_janela := v_janela + 1;
    end loop;
  end if;

  -- 2 e 3. Tarefa da régua vencida e ainda aberta (ninguém conversou com o cliente): sobe um nível.
  --        vendedor → chefe da região; chefe → gerente da região. Tarefa da gerência não sobe mais.
  --        Tarefa da janela de compra sobe só até o chefe (não é receita em risco).
  for v_tar in
    select t.id, t.cliente_id, t.nivel, t.origem, t.janela_inicio, t.janela_cultura, t.janela_etapa, t.motivo,
           c.regiao_id
    from public.tarefas t
    join public.clientes c on c.id = t.cliente_id
    where t.status = 'aberta'
      and ((t.origem = 'regua' and t.nivel in ('vendedor', 'chefe'))
           or (t.origem = 'janela' and t.nivel = 'vendedor'))
      and t.prazo < v_data
      and public.regiao_na_regua(c.regiao_id)
    order by t.prazo, t.id
  loop
    select * into v_resp
    from public.responsavel_da_regua(null, v_tar.regiao_id, case when v_tar.nivel = 'vendedor' then 2 else 3 end);
    continue when v_resp.id is null;

    update public.tarefas set status = 'escalada' where id = v_tar.id;
    insert into public.tarefas
      (cliente_id, responsavel_id, nivel, prazo, origem, motivo, escalada_de, janela_inicio, janela_cultura, janela_etapa)
    values (
      v_tar.cliente_id, v_resp.id, v_resp.nivel, v_data + r.prazo_chefe_dias, v_tar.origem,
      case
        when v_tar.origem = 'janela' then 'Escalada: janela de compra chegando e o vendedor não fez contato · '
          || coalesce(v_tar.motivo, '')
        when v_tar.nivel = 'vendedor' then 'Escalada: o vendedor não conseguiu contato no prazo'
        else 'Escalada: sem contato depois do chefe regional · receita em risco' end,
      v_tar.id, v_tar.janela_inicio, v_tar.janela_cultura, v_tar.janela_etapa
    );
    if v_resp.nivel = 'chefe' then v_para_chefe := v_para_chefe + 1; else v_para_gerencia := v_para_gerencia + 1; end if;
  end loop;

  -- 4. Passou do ritmo × multiplicador: inativo.
  update public.clientes c
  set status = 'inativo'
  where c.status <> 'inativo'
    and c.ultima_compra is not null
    and v_data > c.ultima_compra + ceil(c.ciclo_dias * r.multiplicador_inativo)::int;
  get diagnostics v_inativos = row_count;

  v_resumo := jsonb_build_object(
    'data', v_data,
    'novos_em_risco', v_em_risco,
    'tarefas_novas', v_novas,
    'tarefas_janela', v_janela,
    'escaladas_para_chefe', v_para_chefe,
    'escaladas_para_gerencia', v_para_gerencia,
    'novos_inativos', v_inativos
  );
  insert into public.regua_execucoes (data_ref, resumo) values (v_data, v_resumo);
  return v_resumo;
end;
$$;

revoke execute on function public.rodar_regua(date) from public, anon, authenticated;
grant execute on function public.rodar_regua(date) to service_role;

-- ---------- RLS ----------
alter table public.culturas enable row level security;
alter table public.calendario_safra enable row level security;

create policy culturas_select on public.culturas for select to authenticated
  using ((select public.meu_perfil()) is not null);
create policy culturas_gerencia_all on public.culturas for all to authenticated
  using ((select public.meu_perfil()) = 'gerencia') with check ((select public.meu_perfil()) = 'gerencia');

create policy calendario_select on public.calendario_safra for select to authenticated
  using ((select public.meu_perfil()) is not null);
create policy calendario_gerencia_all on public.calendario_safra for all to authenticated
  using ((select public.meu_perfil()) = 'gerencia') with check ((select public.meu_perfil()) = 'gerencia');

grant select, insert, update, delete on public.culturas, public.calendario_safra to authenticated;
grant select, insert, update, delete on public.culturas, public.calendario_safra to service_role;
grant select on public.calendario_efetivo, public.potencial_clientes to authenticated, service_role;

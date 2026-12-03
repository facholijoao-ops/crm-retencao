-- Fase 3 · Painéis: retenção, receita em risco e evolução da carteira.
-- Todas as funções são security invoker: a RLS de cada perfil continua valendo
-- (vendedor vê a própria carteira, chefe a região, gerência tudo).

-- Período da retenção: safra (12 meses) ou semestre (6), começando no mês configurado.
alter table public.regras_regua
  add column inicio_safra_mes int not null default 7 check (inicio_safra_mes between 1 and 12),
  add column periodo_meses int not null default 12 check (periodo_meses in (6, 12));

comment on column public.regras_regua.inicio_safra_mes is 'Mês em que a safra começa (7 = 01/07 a 30/06).';
comment on column public.regras_regua.periodo_meses is 'Tamanho do período da retenção: 12 (safra) ou 6 meses.';

-- Início do período que contém p_data.
create or replace function public.inicio_periodo(p_data date)
returns date
language sql
stable
set search_path = ''
as $$
  select make_date(i / 12, i % 12 + 1, 1)
  from (
    select (floor(((extract(year from p_data)::int * 12 + extract(month from p_data)::int - 1) - (r.inicio_safra_mes - 1))::numeric
                  / r.periodo_meses) * r.periodo_meses + (r.inicio_safra_mes - 1))::int as i
    from public.regras_regua r
    where r.id = 1
  ) x
$$;

-- Os três últimos períodos: atual (até p_data), anterior (fechado) e o de antes dele.
create or replace function public.periodos_retencao(p_data date default null)
returns table (atual_inicio date, atual_fim date, anterior_inicio date, anterior_fim date, retrasado_inicio date)
language sql
stable
set search_path = ''
as $$
  with b as (
    select coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date) as d,
           public.inicio_periodo(coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date)) as ini,
           (select make_interval(months => periodo_meses) from public.regras_regua where id = 1) as tam
  )
  select ini, d, (ini - tam)::date, ini - 1, (ini - tam - tam)::date from b
$$;

/*
  Números da carteira agrupados por região e vendedor (o app soma como precisar).
  - retenção do período atual = compraram no anterior E no atual (até hoje) ÷ compraram no anterior
  - retenção do período fechado = compraram no retrasado E no anterior ÷ compraram no retrasado
  - receita em risco = valor médio anual (compras dos últimos 24 meses ÷ 2) dos clientes em risco e inativos
  - tarefas contam pela carteira do cliente (região/vendedor do cliente), não por quem está com ela
*/
create or replace function public.resumo_carteira(p_data date default null)
returns table (
  regiao_id uuid,
  vendedor_id uuid,
  carteira int,
  ativos int,
  em_risco int,
  inativos int,
  sem_compra int,
  base_atual int,
  retidos_atual int,
  base_fechado int,
  retidos_fechado int,
  receita_em_risco numeric,
  em_risco_sem_tarefa int,
  tarefas_abertas int,
  tarefas_atrasadas int,
  tarefas_hoje int,
  tarefas_escaladas int,
  pendencia_mais_antiga date,
  concluidas_mes int,
  escaladas_mes int
)
language sql
stable
set search_path = ''
as $$
  with p as (select * from public.periodos_retencao(p_data)),
  cli as (
    select
      c.id, c.regiao_id, c.vendedor_id, c.status, c.ultima_compra,
      exists (select 1 from public.compras k where k.cliente_id = c.id and k.data between p.retrasado_inicio and p.anterior_inicio - 1) as comprou_retrasado,
      exists (select 1 from public.compras k where k.cliente_id = c.id and k.data between p.anterior_inicio and p.anterior_fim) as comprou_anterior,
      exists (select 1 from public.compras k where k.cliente_id = c.id and k.data between p.atual_inicio and p.atual_fim) as comprou_atual,
      coalesce((select sum(k.valor) from public.compras k
                where k.cliente_id = c.id and k.data > p.atual_fim - 730 and k.data <= p.atual_fim), 0) / 2 as valor_anual,
      exists (select 1 from public.tarefas t where t.cliente_id = c.id and t.status = 'aberta') as tem_tarefa
    from public.clientes c, p
  ),
  base as (
    select
      cli.regiao_id, cli.vendedor_id,
      count(*)::int as carteira,
      count(*) filter (where cli.status = 'ativo' and cli.ultima_compra is not null)::int as ativos,
      count(*) filter (where cli.status = 'em_risco')::int as em_risco,
      count(*) filter (where cli.status = 'inativo')::int as inativos,
      count(*) filter (where cli.ultima_compra is null)::int as sem_compra,
      count(*) filter (where cli.comprou_anterior)::int as base_atual,
      count(*) filter (where cli.comprou_anterior and cli.comprou_atual)::int as retidos_atual,
      count(*) filter (where cli.comprou_retrasado)::int as base_fechado,
      count(*) filter (where cli.comprou_retrasado and cli.comprou_anterior)::int as retidos_fechado,
      coalesce(sum(cli.valor_anual) filter (where cli.status in ('em_risco', 'inativo')), 0)::numeric(14, 2) as receita_em_risco,
      count(*) filter (where cli.status in ('em_risco', 'inativo') and not cli.tem_tarefa)::int as em_risco_sem_tarefa
    from cli
    group by cli.regiao_id, cli.vendedor_id
  ),
  tar as (
    select
      c.regiao_id, c.vendedor_id,
      count(*) filter (where t.status = 'aberta')::int as abertas,
      count(*) filter (where t.status = 'aberta' and t.prazo < p.atual_fim)::int as atrasadas,
      count(*) filter (where t.status = 'aberta' and t.prazo = p.atual_fim)::int as hoje,
      count(*) filter (where t.status = 'aberta' and t.nivel <> 'vendedor')::int as escaladas,
      min(t.prazo) filter (where t.status = 'aberta' and t.prazo < p.atual_fim) as mais_antiga,
      count(*) filter (where t.status = 'concluida'
                       and (t.concluida_em at time zone 'America/Sao_Paulo')::date >= date_trunc('month', p.atual_fim)::date)::int as concluidas_mes,
      count(*) filter (where t.status = 'escalada'
                       and (t.criada_em at time zone 'America/Sao_Paulo')::date >= date_trunc('month', p.atual_fim)::date)::int as escaladas_mes
    from public.tarefas t
    join public.clientes c on c.id = t.cliente_id
    cross join p
    group by c.regiao_id, c.vendedor_id
  )
  select
    b.regiao_id, b.vendedor_id, b.carteira, b.ativos, b.em_risco, b.inativos, b.sem_compra,
    b.base_atual, b.retidos_atual, b.base_fechado, b.retidos_fechado, b.receita_em_risco, b.em_risco_sem_tarefa,
    coalesce(t.abertas, 0), coalesce(t.atrasadas, 0), coalesce(t.hoje, 0), coalesce(t.escaladas, 0),
    t.mais_antiga, coalesce(t.concluidas_mes, 0), coalesce(t.escaladas_mes, 0)
  from base b
  left join tar t on t.regiao_id = b.regiao_id and t.vendedor_id is not distinct from b.vendedor_id
$$;

/*
  Situação da carteira no fim de cada um dos últimos p_meses meses (o mês atual vai até hoje),
  recalculada a partir das compras: em risco = passou do ciclo; inativo = passou do ciclo × multiplicador.
  Usa o ciclo atual de cada cliente, então é uma aproximação do que o sistema mostrava naquela data.
*/
create or replace function public.evolucao_carteira(p_meses int default 6, p_regiao uuid default null, p_data date default null)
returns table (mes date, clientes int, em_risco int, inativos int)
language sql
stable
set search_path = ''
as $$
  with hoje as (select coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date) as d),
  datas as (
    select least((date_trunc('month', h.d) - make_interval(months => g) + interval '1 month - 1 day')::date, h.d) as d
    from hoje h, generate_series(0, greatest(least(p_meses, 24), 1) - 1) g
  ),
  r as (select multiplicador_inativo as m from public.regras_regua where id = 1),
  sit as (
    select dt.d, c.ciclo_dias, u.ultima
    from datas dt
    cross join public.clientes c
    cross join lateral (select max(k.data) as ultima from public.compras k where k.cliente_id = c.id and k.data <= dt.d) u
    where (p_regiao is null or c.regiao_id = p_regiao) and u.ultima is not null
  )
  select
    s.d,
    count(*)::int,
    count(*) filter (where s.d > s.ultima + s.ciclo_dias and s.d <= s.ultima + ceil(s.ciclo_dias * r.m)::int)::int,
    count(*) filter (where s.d > s.ultima + ceil(s.ciclo_dias * r.m)::int)::int
  from sit s, r
  group by s.d
  order by s.d
$$;

revoke execute on function public.inicio_periodo(date) from public, anon;
revoke execute on function public.periodos_retencao(date) from public, anon;
revoke execute on function public.resumo_carteira(date) from public, anon;
revoke execute on function public.evolucao_carteira(int, uuid, date) from public, anon;
grant execute on function public.inicio_periodo(date) to authenticated, service_role;
grant execute on function public.periodos_retencao(date) to authenticated, service_role;
grant execute on function public.resumo_carteira(date) to authenticated, service_role;
grant execute on function public.evolucao_carteira(int, uuid, date) to authenticated, service_role;

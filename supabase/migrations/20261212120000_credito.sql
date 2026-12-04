-- Fase 10 · Crédito e financeiro do cliente
-- clientes            ganha limite_credito (vem do ERP) e a situação calculada: situacao_credito e bom_pagador
-- titulos             contas a receber do cliente (vem do ERP): em aberto, vencidos e o histórico de pagamento
-- regras_regua        tolerância de atraso, alerta de limite e o que conta como "bom pagador"
-- credito_de()        limite, usado, disponível, vencidos e histórico de cada cliente (respeita a RLS)
-- recalcular_credito  grava a situação em clientes (a régua roda todo dia; a importação também chama)
-- oportunidades       guarda a situação de crédito que o vendedor viu ao criar a proposta;
--                     cliente estourado ou inadimplente só recebe proposta depois de o vendedor conferir
-- rodar_regua()       "bom pagador sumido" vira prioridade máxima

-- ---------- regras ----------
alter table public.regras_regua
  add column credito_tolerancia_dias int not null default 5 check (credito_tolerancia_dias between 0 and 60),
  add column credito_alerta_pct int not null default 90 check (credito_alerta_pct between 50 and 100),
  add column bom_pagador_pct int not null default 90 check (bom_pagador_pct between 50 and 100);
comment on column public.regras_regua.credito_tolerancia_dias is
  'Dias de atraso tolerados antes de o cliente contar como inadimplente.';
comment on column public.regras_regua.credito_alerta_pct is
  'Uso do limite (%) a partir do qual a ficha avisa que o crédito está acabando.';
comment on column public.regras_regua.bom_pagador_pct is
  'Bom pagador: pelo menos 3 títulos pagos em 24 meses e esta % deles pagos em dia (com a tolerância).';

-- ---------- cliente ----------
alter table public.clientes
  add column limite_credito numeric(14, 2) check (limite_credito is null or limite_credito >= 0),
  add column situacao_credito text not null default 'sem_dados'
    check (situacao_credito in ('sem_dados', 'ok', 'atencao', 'estourado', 'inadimplente')),
  add column bom_pagador boolean not null default false,
  add column credito_atualizado_em timestamptz;

comment on column public.clientes.limite_credito is 'Limite de crédito aprovado no ERP (null = não informado).';
comment on column public.clientes.situacao_credito is 'Calculada por recalcular_credito(); não editar à mão.';

create index clientes_bom_pagador_idx on public.clientes (status) where bom_pagador;

-- limite só a gerência (ou a importação); situação só o próprio banco
create or replace function public.travar_credito_cliente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or coalesce(current_setting('crm.interno', true), '') = 'on' then
    return new;
  end if;
  if new.situacao_credito is distinct from old.situacao_credito
     or new.bom_pagador is distinct from old.bom_pagador
     or new.credito_atualizado_em is distinct from old.credito_atualizado_em then
    raise exception 'A situação de crédito é calculada pelo sistema' using errcode = '42501';
  end if;
  if new.limite_credito is distinct from old.limite_credito and public.meu_perfil() is distinct from 'gerencia' then
    raise exception 'Só a gerência altera o limite de crédito' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.travar_credito_cliente() from public, anon, authenticated;

create trigger clientes_travar_credito
  before update of limite_credito, situacao_credito, bom_pagador, credito_atualizado_em on public.clientes
  for each row execute function public.travar_credito_cliente();

-- ---------- títulos (contas a receber) ----------
create table public.titulos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  documento text not null check (btrim(documento) <> ''),
  emissao date,
  vencimento date not null,
  valor numeric(14, 2) not null check (valor > 0),
  -- data em que foi quitado (vazio = em aberto)
  pago_em date,
  -- pagamento parcial de um título ainda em aberto, ou o valor efetivamente pago
  valor_pago numeric(14, 2) check (valor_pago is null or valor_pago >= 0),
  importado_em timestamptz not null default now(),
  unique (cliente_id, documento)
);
comment on table public.titulos is 'Contas a receber do cliente, importadas do ERP.';

create index titulos_abertos_idx on public.titulos (cliente_id, vencimento) where pago_em is null;
create index titulos_pagos_idx on public.titulos (cliente_id, pago_em) where pago_em is not null;

-- ---------- situação de crédito ----------
-- saldo em aberto = valor − valor_pago (título sem data de pagamento)
-- inadimplente = algum título vencido há mais que a tolerância
-- estourado    = usado acima do limite
-- atencao      = sem limite liberado, uso acima do alerta, ou título vencido ainda dentro da tolerância
-- bom pagador  = 3+ títulos pagos em 24 meses, bom_pagador_pct% deles em dia (com tolerância) e nada vencido além dela
-- security invoker: cada perfil só calcula para os clientes que enxerga
create or replace function public.credito_de(p_cliente uuid default null, p_data date default null)
returns table (
  cliente_id uuid,
  limite numeric,
  usado numeric,
  disponivel numeric,
  a_vencer numeric,
  vencido numeric,
  vencidos int,
  maior_atraso_dias int,
  pagos_24m int,
  pagos_em_dia_24m int,
  atraso_medio_dias numeric,
  ultimo_pagamento date,
  situacao text,
  bom_pagador boolean
)
language sql
stable
set search_path = ''
as $$
  with d as (
    select coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date) as hoje,
           coalesce(r.credito_tolerancia_dias, 5) as tol,
           coalesce(r.credito_alerta_pct, 90) as alerta,
           coalesce(r.bom_pagador_pct, 90) as bom
    from (select 1) x left join public.regras_regua r on r.id = 1
  ),
  base as (
    select
      c.id,
      c.limite_credito as limite,
      coalesce(a.usado, 0) as usado,
      coalesce(a.a_vencer, 0) as a_vencer,
      coalesce(a.vencido, 0) as vencido,
      coalesce(a.vencidos, 0) as vencidos,
      a.maior_atraso,
      coalesce(p.pagos, 0) as pagos,
      coalesce(p.em_dia, 0) as em_dia,
      p.atraso_medio,
      p.ultimo,
      exists (select 1 from public.titulos t where t.cliente_id = c.id) as tem_titulos
    from public.clientes c
    cross join d
    left join lateral (
      select
        sum(greatest(t.valor - coalesce(t.valor_pago, 0), 0)) as usado,
        sum(greatest(t.valor - coalesce(t.valor_pago, 0), 0)) filter (where t.vencimento >= d.hoje) as a_vencer,
        sum(greatest(t.valor - coalesce(t.valor_pago, 0), 0)) filter (where t.vencimento < d.hoje) as vencido,
        count(*) filter (where t.vencimento < d.hoje)::int as vencidos,
        max(d.hoje - t.vencimento) filter (where t.vencimento < d.hoje) as maior_atraso
      from public.titulos t
      where t.cliente_id = c.id and t.pago_em is null and t.valor > coalesce(t.valor_pago, 0)
    ) a on true
    left join lateral (
      select
        count(*)::int as pagos,
        count(*) filter (where t.pago_em <= t.vencimento + d.tol)::int as em_dia,
        round(avg(greatest(t.pago_em - t.vencimento, 0)), 1) as atraso_medio,
        max(t.pago_em) as ultimo
      from public.titulos t
      where t.cliente_id = c.id and t.pago_em is not null and t.pago_em > d.hoje - 730 and t.pago_em <= d.hoje
    ) p on true
    where p_cliente is null or c.id = p_cliente
  )
  select
    b.id,
    b.limite,
    b.usado::numeric(14, 2),
    case when b.limite is not null then (b.limite - b.usado)::numeric(14, 2) end,
    b.a_vencer::numeric(14, 2),
    b.vencido::numeric(14, 2),
    b.vencidos,
    b.maior_atraso,
    b.pagos,
    b.em_dia,
    b.atraso_medio,
    b.ultimo,
    case
      when b.limite is null and not b.tem_titulos then 'sem_dados'
      when coalesce(b.maior_atraso, 0) > d.tol then 'inadimplente'
      when b.limite is not null and b.usado > b.limite then 'estourado'
      when b.limite = 0 or b.vencidos > 0 or (b.limite > 0 and b.usado >= b.limite * d.alerta / 100.0) then 'atencao'
      else 'ok'
    end,
    b.pagos >= 3 and b.em_dia * 100 >= b.pagos * d.bom and coalesce(b.maior_atraso, 0) <= d.tol
  from base b cross join d
$$;

revoke execute on function public.credito_de(uuid, date) from public, anon;
grant execute on function public.credito_de(uuid, date) to authenticated, service_role;

-- Grava a situação calculada em clientes (para a régua, filtros e listas). Devolve quantos mudaram.
create or replace function public.recalcular_credito(p_data date default null, p_clientes uuid[] default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  perform set_config('crm.interno', 'on', true);
  update public.clientes c
  set situacao_credito = k.situacao,
      bom_pagador = k.bom_pagador,
      credito_atualizado_em = now()
  from public.credito_de(null, p_data) k
  where k.cliente_id = c.id
    and (p_clientes is null or c.id = any (p_clientes))
    and (c.situacao_credito is distinct from k.situacao or c.bom_pagador is distinct from k.bom_pagador
         or c.credito_atualizado_em is null);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke execute on function public.recalcular_credito(date, uuid[]) from public, anon, authenticated;
grant execute on function public.recalcular_credito(date, uuid[]) to service_role;

-- ---------- importação: limite (aba clientes) e títulos (aba titulos) ----------
-- p_limites: [{linha, codigo_erp, limite_credito}]  (texto no padrão brasileiro)
-- p_titulos: [{linha, codigo_erp_cliente, documento, emissao, vencimento, valor, pagamento, valor_pago}]
--            datas em aaaa-mm-dd; pagamento vazio = em aberto. Reimportar atualiza pelo (cliente, documento).
create or replace function public.importar_credito(
  p_limites jsonb default '[]'::jsonb,
  p_titulos jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  v_linha int;
  v_cliente uuid;
  v_codigo text;
  v_valor numeric;
  v_pago numeric;
  v_venc date;
  v_emissao date;
  v_pagamento date;
  v_novo boolean;
  v_limites int := 0;
  v_novos int := 0;
  v_atualizados int := 0;
  v_tocados uuid[] := '{}';
  v_erros jsonb := '[]'::jsonb;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if public.meu_perfil() is distinct from 'gerencia' then
    raise exception 'Só a gerência pode importar dados do ERP' using errcode = '42501';
  end if;
  perform set_config('crm.interno', 'on', true);

  for r in select * from jsonb_array_elements(coalesce(p_limites, '[]'::jsonb)) loop
    v_linha := nullif(r ->> 'linha', '')::int;
    v_codigo := nullif(btrim(r ->> 'codigo_erp'), '');
    begin
      v_valor := public.ler_valor_br(r -> 'limite_credito');
      if v_valor is null or v_valor < 0 then
        raise exception 'limite_credito "%" inválido', r ->> 'limite_credito';
      end if;
      update public.clientes set limite_credito = v_valor where codigo_erp = v_codigo returning id into v_cliente;
      if v_cliente is null then raise exception 'cliente % não encontrado', v_codigo; end if;
      v_tocados := v_tocados || v_cliente;
      v_limites := v_limites + 1;
    exception when others then
      v_erros := v_erros || jsonb_build_object('aba', 'clientes', 'linha', v_linha, 'motivo', sqlerrm);
    end;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_titulos, '[]'::jsonb)) loop
    v_linha := nullif(r ->> 'linha', '')::int;
    v_codigo := nullif(btrim(r ->> 'codigo_erp_cliente'), '');
    begin
      select id into v_cliente from public.clientes where codigo_erp = v_codigo;
      if v_cliente is null then raise exception 'cliente % não encontrado', coalesce(v_codigo, '(vazio)'); end if;
      if nullif(btrim(r ->> 'documento'), '') is null then raise exception 'documento vazio'; end if;
      v_venc := nullif(r ->> 'vencimento', '')::date;
      if v_venc is null then raise exception 'vencimento vazio'; end if;
      v_emissao := nullif(r ->> 'emissao', '')::date;
      v_pagamento := nullif(r ->> 'pagamento', '')::date;
      if v_pagamento > v_hoje then raise exception 'pagamento % está no futuro', to_char(v_pagamento, 'DD/MM/YYYY'); end if;
      v_valor := public.ler_valor_br(r -> 'valor');
      if v_valor is null or v_valor <= 0 then raise exception 'valor "%" inválido (maior que zero)', r ->> 'valor'; end if;
      v_pago := case when nullif(btrim(coalesce(r ->> 'valor_pago', '')), '') is null then null
                     else public.ler_valor_br(r -> 'valor_pago') end;
      if nullif(btrim(coalesce(r ->> 'valor_pago', '')), '') is not null and (v_pago is null or v_pago < 0) then
        raise exception 'valor_pago "%" inválido', r ->> 'valor_pago';
      end if;

      insert into public.titulos as t (cliente_id, documento, emissao, vencimento, valor, pago_em, valor_pago)
      values (v_cliente, btrim(r ->> 'documento'), v_emissao, v_venc, v_valor, v_pagamento, v_pago)
      on conflict (cliente_id, documento) do update
        set emissao = excluded.emissao, vencimento = excluded.vencimento, valor = excluded.valor,
            pago_em = excluded.pago_em, valor_pago = excluded.valor_pago, importado_em = now()
        where (t.emissao, t.vencimento, t.valor, t.pago_em, t.valor_pago)
              is distinct from (excluded.emissao, excluded.vencimento, excluded.valor, excluded.pago_em, excluded.valor_pago)
      returning (xmax = 0) into v_novo;
      if found then
        if v_novo then v_novos := v_novos + 1; else v_atualizados := v_atualizados + 1; end if;
      end if;
      v_tocados := v_tocados || v_cliente;
    exception when others then
      v_erros := v_erros || jsonb_build_object('aba', 'titulos', 'linha', v_linha, 'motivo', sqlerrm);
    end;
  end loop;

  if cardinality(v_tocados) > 0 then
    perform public.recalcular_credito(null, v_tocados);
  end if;

  return jsonb_build_object(
    'limites_atualizados', v_limites,
    'titulos_novos', v_novos,
    'titulos_atualizados', v_atualizados,
    'erros', v_erros
  );
end;
$$;

revoke execute on function public.importar_credito(jsonb, jsonb) from public, anon;
grant execute on function public.importar_credito(jsonb, jsonb) to authenticated, service_role;

-- ---------- proposta: o vendedor vê o crédito antes ----------
alter table public.oportunidades
  add column credito_situacao text,
  add column credito_conferido_em timestamptz;
comment on column public.oportunidades.credito_situacao is 'Situação de crédito do cliente quando a oportunidade foi criada.';
comment on column public.oportunidades.credito_conferido_em is
  'Quando o vendedor confirmou que viu o crédito (obrigatório se o cliente estava estourado ou inadimplente).';

create or replace function public.conferir_credito_oportunidade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    select c.situacao_credito into new.credito_situacao from public.clientes c where c.id = new.cliente_id;
    if new.credito_conferido_em is not null then new.credito_conferido_em := now(); end if;
    if new.credito_situacao in ('estourado', 'inadimplente') and new.credito_conferido_em is null
       and coalesce(current_setting('crm.interno', true), '') <> 'on' then
      raise exception 'Confira a situação de crédito do cliente antes de fazer a proposta' using errcode = '23514';
    end if;
  else
    -- o registro do que foi visto não muda; só dá para conferir depois quem ainda não tinha conferido
    new.credito_situacao := old.credito_situacao;
    new.credito_conferido_em := case when old.credito_conferido_em is not null then old.credito_conferido_em
                                     when new.credito_conferido_em is not null then now() end;
  end if;
  return new;
end;
$$;
revoke execute on function public.conferir_credito_oportunidade() from public, anon, authenticated;

create trigger oportunidades_credito
  before insert or update of credito_situacao, credito_conferido_em on public.oportunidades
  for each row execute function public.conferir_credito_oportunidade();

-- ---------- tarefas: prioridade ----------
alter table public.tarefas
  add column prioridade smallint not null default 2 check (prioridade between 1 and 3);
comment on column public.tarefas.prioridade is '1 = máxima (bom pagador sumido), 2 = normal, 3 = baixa.';
create index tarefas_prioridade_idx on public.tarefas (responsavel_id, prioridade, prazo) where status = 'aberta';

-- ---------- a régua, com crédito e prioridade ----------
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
  v_bons int := 0;
  v_resumo jsonb;
begin
  perform set_config('crm.interno', 'on', true);
  select * into r from public.regras_regua where id = 1;

  -- 0. Crédito do dia: títulos vencem com o passar dos dias.
  perform public.recalcular_credito(v_data);

  -- 1. Passou do ritmo de compra: vira "em risco" e ganha tarefa.
  --    Uma tarefa por episódio: se já houve tarefa da régua depois da última compra
  --    (e alguém já conversou com o cliente), não cria outra até ele comprar de novo.
  --    Bom pagador sumido: prioridade máxima.
  for v_cli in
    select c.id, c.vendedor_id, c.regiao_id, c.ultima_compra, c.ciclo_dias, c.status, c.bom_pagador
    from public.clientes c
    where c.ultima_compra is not null
      and v_data > c.ultima_compra + c.ciclo_dias
    order by c.bom_pagador desc, c.id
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
        insert into public.tarefas (cliente_id, responsavel_id, nivel, prazo, origem, motivo, prioridade)
        values (
          v_cli.id, v_resp.id, v_resp.nivel, v_data + r.prazo_vendedor_dias, 'regua',
          case when v_cli.bom_pagador then 'Bom pagador sumido · ' else '' end
            || format('Sem comprar há %s dias (ritmo normal: %s dias)', v_data - v_cli.ultima_compra, v_cli.ciclo_dias),
          case when v_cli.bom_pagador then 1 else 2 end
        );
        v_novas := v_novas + 1;
        if v_cli.bom_pagador then v_bons := v_bons + 1; end if;
      end if;
    end if;
  end loop;

  -- 1a. Tarefa aberta de cliente sumido que virou bom pagador (ou deixou de ser): ajusta a prioridade.
  update public.tarefas t
  set prioridade = case when c.bom_pagador and c.status <> 'ativo' then 1 else 2 end
  from public.clientes c
  where c.id = t.cliente_id
    and t.status = 'aberta'
    and t.origem = 'regua'
    and t.prioridade <> case when c.bom_pagador and c.status <> 'ativo' then 1 else 2 end;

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
  --        Tarefa da janela de compra sobe só até o chefe (não é receita em risco). A prioridade vai junto.
  for v_tar in
    select t.id, t.cliente_id, t.nivel, t.origem, t.janela_inicio, t.janela_cultura, t.janela_etapa, t.motivo,
           t.prioridade, c.regiao_id
    from public.tarefas t
    join public.clientes c on c.id = t.cliente_id
    where t.status = 'aberta'
      and ((t.origem = 'regua' and t.nivel in ('vendedor', 'chefe'))
           or (t.origem = 'janela' and t.nivel = 'vendedor'))
      and t.prazo < v_data
      and public.regiao_na_regua(c.regiao_id)
    order by t.prioridade, t.prazo, t.id
  loop
    select * into v_resp
    from public.responsavel_da_regua(null, v_tar.regiao_id, case when v_tar.nivel = 'vendedor' then 2 else 3 end);
    continue when v_resp.id is null;

    update public.tarefas set status = 'escalada' where id = v_tar.id;
    insert into public.tarefas
      (cliente_id, responsavel_id, nivel, prazo, origem, motivo, escalada_de, janela_inicio, janela_cultura, janela_etapa,
       prioridade)
    values (
      v_tar.cliente_id, v_resp.id, v_resp.nivel, v_data + r.prazo_chefe_dias, v_tar.origem,
      case
        when v_tar.origem = 'janela' then 'Escalada: janela de compra chegando e o vendedor não fez contato · '
          || coalesce(v_tar.motivo, '')
        when v_tar.nivel = 'vendedor' then 'Escalada: o vendedor não conseguiu contato no prazo'
        else 'Escalada: sem contato depois do chefe regional · receita em risco' end
        || case when v_tar.prioridade = 1 and v_tar.origem = 'regua' then ' · bom pagador sumido' else '' end,
      v_tar.id, v_tar.janela_inicio, v_tar.janela_cultura, v_tar.janela_etapa, v_tar.prioridade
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
    'tarefas_bom_pagador', v_bons,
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
alter table public.titulos enable row level security;

-- vê os títulos de quem vê o cliente; só a gerência (ou a importação) mexe
create policy titulos_select on public.titulos for select to authenticated
  using (exists (select 1 from public.clientes c where c.id = titulos.cliente_id));
create policy titulos_gerencia_all on public.titulos for all to authenticated
  using ((select public.meu_perfil()) = 'gerencia') with check ((select public.meu_perfil()) = 'gerencia');

grant select, insert, update, delete on public.titulos to authenticated;
grant select, insert, update, delete on public.titulos to service_role;

-- situação atual para os clientes que já existem
select public.recalcular_credito();

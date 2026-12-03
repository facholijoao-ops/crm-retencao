-- Piloto: marcar as regiões que usam o sistema primeiro (2 de 8) e comparar com as outras.
-- Enquanto houver alguma região marcada, a régua só cria e escala tarefas nas regiões do piloto
-- (as outras seguem como grupo de comparação: o status em risco/inativo continua sendo calculado
-- para todas, para os painéis). Sem nenhuma região marcada, a régua vale para todas.

alter table public.regioes add column piloto boolean not null default false;
comment on column public.regioes.piloto is 'Região do piloto: a régua só gera tarefas nelas enquanto houver alguma marcada.';

create or replace function public.regiao_na_regua(p_regiao uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.regioes where piloto)
      or exists (select 1 from public.regioes where id = p_regiao and piloto)
$$;

revoke execute on function public.regiao_na_regua(uuid) from public, anon;
grant execute on function public.regiao_na_regua(uuid) to authenticated, service_role;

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

  -- 2 e 3. Tarefa da régua vencida e ainda aberta (ninguém conversou com o cliente): sobe um nível.
  --        vendedor → chefe da região; chefe → gerente da região. Tarefa da gerência não sobe mais.
  for v_tar in
    select t.id, t.cliente_id, t.nivel, c.regiao_id
    from public.tarefas t
    join public.clientes c on c.id = t.cliente_id
    where t.status = 'aberta'
      and t.origem = 'regua'
      and t.nivel in ('vendedor', 'chefe')
      and t.prazo < v_data
      and public.regiao_na_regua(c.regiao_id)
    order by t.prazo, t.id
  loop
    select * into v_resp
    from public.responsavel_da_regua(null, v_tar.regiao_id, case when v_tar.nivel = 'vendedor' then 2 else 3 end);
    continue when v_resp.id is null;

    update public.tarefas set status = 'escalada' where id = v_tar.id;
    insert into public.tarefas (cliente_id, responsavel_id, nivel, prazo, origem, motivo, escalada_de)
    values (
      v_tar.cliente_id, v_resp.id, v_resp.nivel, v_data + r.prazo_chefe_dias, 'regua',
      case when v_tar.nivel = 'vendedor'
        then 'Escalada: o vendedor não conseguiu contato no prazo'
        else 'Escalada: sem contato depois do chefe regional · receita em risco' end,
      v_tar.id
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

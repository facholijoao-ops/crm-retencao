-- 10 · Régua de recontato (Fase 2)
--
-- Acréscimos:
--   contatos.resultado   conversou | sem_resposta | precisa_retornar | outro
--   tarefas.motivo       texto que aparece na lista de tarefas
--   tarefas.escalada_de  tarefa que gerou esta, quando veio de escalonamento
--   tarefas.contato_id   contato que concluiu a tarefa
--   regua_execucoes      registro de cada rodada (para conferência e para o e-mail diário)
--
-- Regras:
--   * Registrar contato conclui as tarefas abertas do cliente, MENOS quando o resultado é
--     "sem_resposta" (decisão 6: "não atendeu" não conclui).
--   * Uma tarefa aberta por cliente, no máximo (índice único parcial).
--   * rodar_regua(data) é idempotente: rodar duas vezes no mesmo dia não duplica nada.
--   * Só tarefas da régua escalam. Lembretes manuais ("marcar próximo contato") ficam atrasados,
--     mas não sobem para o chefe.

-- ---------- colunas novas ----------
alter table public.contatos
  add constraint contatos_resultado_valido
  check (resultado is null or resultado in ('conversou', 'sem_resposta', 'precisa_retornar', 'outro'));

alter table public.tarefas
  add column motivo text,
  add column escalada_de uuid references public.tarefas (id) on delete set null,
  add column contato_id uuid references public.contatos (id) on delete set null;

create unique index tarefas_uma_aberta_por_cliente on public.tarefas (cliente_id) where status = 'aberta';
create index tarefas_abertas_prazo_idx on public.tarefas (prazo) where status = 'aberta';

-- ---------- contato: validação e conclusão de tarefas ----------
create or replace function public.validar_contato()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.data > now() + interval '10 minutes' then
    raise exception 'A data do contato não pode ser no futuro' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger contatos_validar
  before insert or update on public.contatos
  for each row execute function public.validar_contato();

-- security definer: o vendedor conclui também a tarefa que já subiu para o chefe ou para a gerência
create or replace function public.concluir_tarefas_do_contato()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.resultado is distinct from 'sem_resposta' then
    update public.tarefas t
    set status = 'concluida', concluida_em = now(), contato_id = new.id
    where t.cliente_id = new.cliente_id
      and t.status = 'aberta'
      -- contato lançado com data antiga não conclui tarefa criada depois dele
      and (t.criada_em at time zone 'America/Sao_Paulo')::date <= (new.data at time zone 'America/Sao_Paulo')::date;
  end if;
  return new;
end;
$$;

create trigger contatos_concluir_tarefas
  after insert on public.contatos
  for each row execute function public.concluir_tarefas_do_contato();

revoke execute on function public.validar_contato() from public, anon, authenticated;
revoke execute on function public.concluir_tarefas_do_contato() from public, anon, authenticated;

-- ---------- quem recebe a tarefa ----------
-- p_nivel_minimo: 1 = começa pelo vendedor, 2 = chefe, 3 = gerência.
-- Cada nível cai para o seguinte quando não há ninguém ativo (cliente sem vendedor vai para o chefe;
-- região sem chefe vai para o gerente; sem gerente, para a gerência mais antiga).
create or replace function public.responsavel_da_regua(p_vendedor uuid, p_regiao uuid, p_nivel_minimo int)
returns table (id uuid, nivel public.nivel_tarefa)
language sql
stable
security definer
set search_path = ''
as $$
  select x.id, x.nivel
  from (
    select u.id, 'vendedor'::public.nivel_tarefa as nivel, 1 as ordem
    from public.usuarios u
    where u.id = p_vendedor and u.ativo and u.perfil = 'vendedor'
    union all
    select u.id, 'chefe'::public.nivel_tarefa, 2
    from public.regioes g join public.usuarios u on u.id = g.chefe_id
    where g.id = p_regiao and u.ativo
    union all
    select u.id, 'gerencia'::public.nivel_tarefa, 3
    from public.regioes g join public.usuarios u on u.id = g.gerente_id
    where g.id = p_regiao and u.ativo
    union all
    (select u.id, 'gerencia'::public.nivel_tarefa, 4
     from public.usuarios u
     where u.perfil = 'gerencia' and u.ativo
     order by u.criado_em, u.id
     limit 1)
  ) x
  where x.ordem >= p_nivel_minimo
  order by x.ordem
  limit 1;
$$;

revoke execute on function public.responsavel_da_regua(uuid, uuid, int) from public, anon, authenticated;

-- ---------- registro das rodadas ----------
create table public.regua_execucoes (
  id bigint generated always as identity primary key,
  data_ref date not null,
  executada_em timestamptz not null default now(),
  resumo jsonb not null
);

alter table public.regua_execucoes enable row level security;

create policy regua_execucoes_gerencia_select on public.regua_execucoes
  for select to authenticated
  using ((select public.meu_perfil()) = 'gerencia');

grant select on public.regua_execucoes to authenticated;
grant select, insert, update, delete on public.regua_execucoes to service_role;

-- ---------- a régua ----------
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

    if not exists (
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

-- Botão "Rodar régua agora" das Configurações: só a gerência, sempre com a data de hoje.
create or replace function public.rodar_regua_agora()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.meu_perfil() is distinct from 'gerencia' then
    raise exception 'Só a gerência pode rodar a régua' using errcode = '42501';
  end if;
  return public.rodar_regua(null);
end;
$$;

revoke execute on function public.rodar_regua_agora() from public, anon;
grant execute on function public.rodar_regua_agora() to authenticated;

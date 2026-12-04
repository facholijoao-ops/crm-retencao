-- Hierarquia de vendas (continuação): equipe do supervisor, acesso e escalada da régua.
--   representante (vendedor)   a própria carteira
--   supervisor                 a carteira dos representantes da equipe dele (usuarios.supervisor_id)
--   gerente regional (chefe)   tudo da região
--   gerência                   tudo
-- Régua: representante → supervisor → gerente regional → gerente da região (gerência).

-- ---------- equipe ----------
alter table public.usuarios
  add column supervisor_id uuid references public.usuarios (id) on delete set null;
comment on column public.usuarios.supervisor_id is 'Supervisor do representante (perfil supervisor da mesma região).';
create index usuarios_supervisor_idx on public.usuarios (supervisor_id) where supervisor_id is not null;

-- supervisor precisa de região, como representante e gerente regional (a check antiga já exige: só gerência fica sem)
-- só representante tem supervisor, e ele é um supervisor da mesma região
create or replace function public.validar_supervisor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.supervisor_id is not null then
    if new.perfil <> 'vendedor' then
      new.supervisor_id := null; -- quem deixa de ser representante sai da equipe
    elsif not exists (
      select 1 from public.usuarios s
      where s.id = new.supervisor_id and s.perfil = 'supervisor' and s.regiao_id = new.regiao_id
    ) then
      raise exception 'O supervisor precisa ter perfil de supervisor e ser da mesma região do representante'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.validar_supervisor() from public, anon, authenticated;

create trigger usuarios_validar_supervisor
  before insert or update of supervisor_id, perfil, regiao_id on public.usuarios
  for each row execute function public.validar_supervisor();

-- supervisor que muda de perfil ou de região solta a equipe
create or replace function public.soltar_equipe()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.perfil = 'supervisor' and (new.perfil <> 'supervisor' or new.regiao_id is distinct from old.regiao_id) then
    update public.usuarios set supervisor_id = null where supervisor_id = new.id;
  end if;
  return null;
end;
$$;
revoke execute on function public.soltar_equipe() from public, anon, authenticated;

create trigger usuarios_soltar_equipe
  after update of perfil, regiao_id on public.usuarios
  for each row execute function public.soltar_equipe();

-- O representante é da equipe de quem está logado (supervisor)?
create or replace function public.da_minha_equipe(p_vendedor uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_vendedor is not null and exists (
    select 1 from public.usuarios u
    join public.usuarios s on s.id = u.supervisor_id
    where u.id = p_vendedor and s.id = (select auth.uid()) and s.perfil = 'supervisor' and s.ativo
  )
$$;
revoke execute on function public.da_minha_equipe(uuid) from public, anon;
grant execute on function public.da_minha_equipe(uuid) to authenticated, service_role;

-- ---------- usuarios ----------
drop policy usuarios_select on public.usuarios;
create policy usuarios_select on public.usuarios
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select public.meu_perfil()) = 'gerencia'
    or ((select public.meu_perfil()) = 'chefe' and regiao_id = (select public.minha_regiao()))
    or ((select public.meu_perfil()) = 'supervisor' and supervisor_id = (select auth.uid()))
  );

-- ---------- clientes ----------
drop policy clientes_select on public.clientes;
create policy clientes_select on public.clientes
  for select to authenticated
  using (
    (select public.meu_perfil()) = 'gerencia'
    or ((select public.meu_perfil()) = 'chefe' and regiao_id = (select public.minha_regiao()))
    or ((select public.meu_perfil()) = 'supervisor' and public.da_minha_equipe(vendedor_id))
    or ((select public.meu_perfil()) = 'vendedor' and vendedor_id = (select auth.uid()))
  );

drop policy clientes_update on public.clientes;
create policy clientes_update on public.clientes
  for update to authenticated
  using (
    (select public.meu_perfil()) = 'gerencia'
    or ((select public.meu_perfil()) = 'chefe' and regiao_id = (select public.minha_regiao()))
    or ((select public.meu_perfil()) = 'supervisor' and public.da_minha_equipe(vendedor_id))
    or ((select public.meu_perfil()) = 'vendedor' and vendedor_id = (select auth.uid()))
  )
  with check (
    (select public.meu_perfil()) = 'gerencia'
    or ((select public.meu_perfil()) = 'chefe' and regiao_id = (select public.minha_regiao()))
    or ((select public.meu_perfil()) = 'supervisor' and public.da_minha_equipe(vendedor_id))
    or ((select public.meu_perfil()) = 'vendedor' and vendedor_id = (select auth.uid()))
  );

-- ---------- tarefas: supervisor cria lembrete e mexe nas tarefas da equipe, como o gerente regional ----------
drop policy tarefas_insert on public.tarefas;
create policy tarefas_insert on public.tarefas
  for insert to authenticated
  with check (
    (select public.meu_perfil()) = 'gerencia'
    or (
      origem = 'manual'
      and exists (select 1 from public.clientes c where c.id = tarefas.cliente_id)
      and ((select public.meu_perfil()) in ('chefe', 'supervisor') or responsavel_id = (select auth.uid()))
    )
  );

drop policy tarefas_update on public.tarefas;
create policy tarefas_update on public.tarefas
  for update to authenticated
  using (
    (select public.meu_perfil()) = 'gerencia'
    or responsavel_id = (select auth.uid())
    or ((select public.meu_perfil()) in ('chefe', 'supervisor')
        and exists (select 1 from public.clientes c where c.id = tarefas.cliente_id))
  )
  with check (
    (select public.meu_perfil()) = 'gerencia'
    or responsavel_id = (select auth.uid())
    or ((select public.meu_perfil()) in ('chefe', 'supervisor')
        and exists (select 1 from public.clientes c where c.id = tarefas.cliente_id))
  );

-- ---------- oportunidades ----------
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
           or (public.meu_perfil() = 'chefe' and c.regiao_id = public.minha_regiao())
           or (public.meu_perfil() = 'supervisor' and public.da_minha_equipe(c.vendedor_id)))
  )
$$;

drop policy oportunidades_insert on public.oportunidades;
create policy oportunidades_insert on public.oportunidades for insert to authenticated
  with check (
    exists (select 1 from public.clientes c where c.id = oportunidades.cliente_id)
    and ((select public.meu_perfil()) in ('chefe', 'gerencia')
         or vendedor_id = (select auth.uid())
         or ((select public.meu_perfil()) = 'supervisor' and public.da_minha_equipe(vendedor_id)))
  );

drop policy oportunidades_update on public.oportunidades;
create policy oportunidades_update on public.oportunidades for update to authenticated
  using (
    (select public.meu_perfil()) = 'gerencia'
    or vendedor_id = (select auth.uid())
    or ((select public.meu_perfil()) in ('chefe', 'supervisor')
        and exists (select 1 from public.clientes c where c.id = oportunidades.cliente_id))
  )
  with check (
    (select public.meu_perfil()) = 'gerencia'
    or ((select public.meu_perfil()) = 'chefe' and exists (select 1 from public.clientes c where c.id = oportunidades.cliente_id))
    or ((select public.meu_perfil()) = 'supervisor' and public.da_minha_equipe(vendedor_id)
        and exists (select 1 from public.clientes c where c.id = oportunidades.cliente_id))
    or (vendedor_id = (select auth.uid()) and exists (select 1 from public.clientes c where c.id = oportunidades.cliente_id))
  );

-- ---------- visitas: supervisor planeja para a equipe ----------
drop policy visitas_insert on public.visitas;
create policy visitas_insert on public.visitas for insert to authenticated
  with check (
    exists (select 1 from public.clientes c where c.id = visitas.cliente_id)
    and (usuario_id = (select auth.uid())
         or (select public.meu_perfil()) in ('chefe', 'gerencia')
         or ((select public.meu_perfil()) = 'supervisor' and public.da_minha_equipe(usuario_id)))
  );

drop policy visitas_update on public.visitas;
create policy visitas_update on public.visitas for update to authenticated
  using (usuario_id = (select auth.uid())
         or (select public.meu_perfil()) = 'gerencia'
         or ((select public.meu_perfil()) in ('chefe', 'supervisor')
             and exists (select 1 from public.clientes c where c.id = visitas.cliente_id)))
  with check (exists (select 1 from public.clientes c where c.id = visitas.cliente_id)
              and (usuario_id = (select auth.uid())
                   or (select public.meu_perfil()) in ('chefe', 'gerencia')
                   or ((select public.meu_perfil()) = 'supervisor' and public.da_minha_equipe(usuario_id))));

drop policy visitas_delete on public.visitas;
create policy visitas_delete on public.visitas for delete to authenticated
  using (status in ('planejada', 'cancelada')
         and (usuario_id = (select auth.uid())
              or (select public.meu_perfil()) in ('chefe', 'gerencia')
              or ((select public.meu_perfil()) = 'supervisor' and public.da_minha_equipe(usuario_id)))
         and exists (select 1 from public.clientes c where c.id = visitas.cliente_id));

create or replace function public.posso_editar_visita(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.visitas v
    join public.clientes c on c.id = v.cliente_id
    where v.id = p_id
      and (v.usuario_id = (select auth.uid())
           or public.meu_perfil() = 'gerencia'
           or (public.meu_perfil() = 'chefe' and c.regiao_id = public.minha_regiao())
           or (public.meu_perfil() = 'supervisor' and public.da_minha_equipe(c.vendedor_id)))
  )
$$;

-- ---------- WhatsApp ----------
create or replace function public.vejo_conversa(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversas cv
    left join public.clientes c on c.id = cv.cliente_id
    where cv.id = p_id
      and (cv.responsavel_id = (select auth.uid())
           or public.meu_perfil() = 'gerencia'
           or (c.id is not null and public.meu_perfil() = 'chefe' and c.regiao_id = public.minha_regiao())
           or (c.id is not null and public.meu_perfil() = 'supervisor' and public.da_minha_equipe(c.vendedor_id))
           or (c.id is not null and c.vendedor_id = (select auth.uid())))
  )
$$;

drop policy envios_select on public.envios_sugeridos;
create policy envios_select on public.envios_sugeridos for select to authenticated
  using (responsavel_id = (select auth.uid())
         or exists (select 1 from public.clientes c where c.id = envios_sugeridos.cliente_id
                    and (select public.meu_perfil()) in ('chefe', 'supervisor', 'gerencia')));

-- transferir conversa: representante, supervisor e gerente regional da região do cliente, e a gerência
create or replace function public.destinos_transferencia(p_conversa uuid)
returns table (id uuid, nome text, perfil public.perfil, atual boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.nome, u.perfil, u.id = cv.responsavel_id
  from public.conversas cv
  left join public.clientes c on c.id = cv.cliente_id
  join public.usuarios u on (u.ativo and (u.perfil = 'gerencia' or (c.id is not null and u.regiao_id = c.regiao_id)))
    or u.id = cv.responsavel_id
  where cv.id = p_conversa and public.vejo_conversa(cv.id)
  order by case u.perfil when 'supervisor' then 0 when 'chefe' then 1 when 'vendedor' then 2 else 3 end, u.nome
$$;

-- ---------- régua: quem recebe a tarefa em cada nível ----------
-- p_nivel_minimo: 1 = representante, 2 = supervisor dele, 3 = gerente regional, 4 = gerente da região (gerência).
-- Cada nível cai para o seguinte quando não há ninguém ativo (sem supervisor vai para o gerente regional;
-- região sem gerente regional vai para o gerente da região; sem ele, para a gerência mais antiga).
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
    select s.id, 'supervisor'::public.nivel_tarefa, 2
    from public.usuarios u join public.usuarios s on s.id = u.supervisor_id
    where u.id = p_vendedor and s.ativo and s.perfil = 'supervisor' and s.regiao_id = p_regiao
    union all
    select u.id, 'chefe'::public.nivel_tarefa, 3
    from public.regioes g join public.usuarios u on u.id = g.chefe_id
    where g.id = p_regiao and u.ativo
    union all
    select u.id, 'gerencia'::public.nivel_tarefa, 4
    from public.regioes g join public.usuarios u on u.id = g.gerente_id
    where g.id = p_regiao and u.ativo
    union all
    (select u.id, 'gerencia'::public.nivel_tarefa, 5
     from public.usuarios u
     where u.perfil = 'gerencia' and u.ativo
     order by u.criado_em, u.id
     limit 1)
  ) x
  where x.ordem >= p_nivel_minimo
  order by x.ordem
  limit 1;
$$;

-- ---------- a régua, com o nível do supervisor ----------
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
  v_para_supervisor int := 0;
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
  --        representante → supervisor dele → gerente regional (chefe) → gerente da região (gerência).
  --        Sem supervisor, pula direto para o gerente regional. Tarefa da gerência não sobe mais.
  --        Tarefa da janela de compra sobe só até o gerente regional (não é receita em risco).
  for v_tar in
    select t.id, t.cliente_id, t.nivel, t.origem, t.janela_inicio, t.janela_cultura, t.janela_etapa, t.motivo,
           t.prioridade, c.regiao_id, c.vendedor_id
    from public.tarefas t
    join public.clientes c on c.id = t.cliente_id
    where t.status = 'aberta'
      and ((t.origem = 'regua' and t.nivel in ('vendedor', 'supervisor', 'chefe'))
           or (t.origem = 'janela' and t.nivel in ('vendedor', 'supervisor')))
      and t.prazo < v_data
      and public.regiao_na_regua(c.regiao_id)
    order by t.prioridade, t.prazo, t.id
  loop
    select * into v_resp
    from public.responsavel_da_regua(v_tar.vendedor_id, v_tar.regiao_id,
                                     case v_tar.nivel when 'vendedor' then 2 when 'supervisor' then 3 else 4 end);
    continue when v_resp.id is null;

    update public.tarefas set status = 'escalada' where id = v_tar.id;
    insert into public.tarefas
      (cliente_id, responsavel_id, nivel, prazo, origem, motivo, escalada_de, janela_inicio, janela_cultura, janela_etapa,
       prioridade)
    values (
      v_tar.cliente_id, v_resp.id, v_resp.nivel, v_data + r.prazo_chefe_dias, v_tar.origem,
      case
        when v_tar.origem = 'janela' then 'Escalada: janela de compra chegando e '
          || case when v_tar.nivel = 'vendedor' then 'o representante' else 'o supervisor' end
          || ' não fez contato · ' || regexp_replace(coalesce(v_tar.motivo, ''), '^Escalada: .*? · ', '')
        when v_tar.nivel = 'vendedor' then 'Escalada: o representante não conseguiu contato no prazo'
        when v_tar.nivel = 'supervisor' then 'Escalada: sem contato depois do supervisor'
        else 'Escalada: sem contato depois do gerente regional · receita em risco' end
        || case when v_tar.prioridade = 1 and v_tar.origem = 'regua' then ' · bom pagador sumido' else '' end,
      v_tar.id, v_tar.janela_inicio, v_tar.janela_cultura, v_tar.janela_etapa, v_tar.prioridade
    );
    if v_resp.nivel = 'supervisor' then v_para_supervisor := v_para_supervisor + 1;
    elsif v_resp.nivel = 'chefe' then v_para_chefe := v_para_chefe + 1;
    else v_para_gerencia := v_para_gerencia + 1; end if;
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
    'escaladas_para_supervisor', v_para_supervisor,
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

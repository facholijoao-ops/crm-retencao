-- 07 · Importação do ERP
-- recalcular_cliente(): ultima_compra, ciclo_dias e status a partir das compras
-- importar_erp():      recebe as linhas já lidas da planilha (em lotes), valida cada linha,
--                      faz upsert de clientes por codigo_erp, insere compras ignorando duplicadas
--                      e devolve o relatório com os erros por linha. Só a gerência executa.

create or replace function public.recalcular_cliente(p_cliente_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_anterior date;
  v_ultima date;
  v_primeira date;
  v_datas int;
  v_ciclo int;
  v_compra_nova boolean;
begin
  select c.ultima_compra into v_anterior
  from public.clientes c
  where c.id = p_cliente_id
  for update;

  if not found then
    return;
  end if;

  select max(p.data), min(p.data), count(distinct p.data)
    into v_ultima, v_primeira, v_datas
  from public.compras p
  where p.cliente_id = p_cliente_id;

  -- média de dias entre compras; mínimo 30; 90 quando há uma compra só (ou nenhuma)
  v_ciclo := case
    when v_datas < 2 then 90
    else greatest(30, round((v_ultima - v_primeira)::numeric / (v_datas - 1))::int)
  end;

  v_compra_nova := v_ultima is not null and (v_anterior is null or v_ultima > v_anterior);

  perform set_config('crm.interno', 'on', true);

  update public.clientes c
  set ultima_compra = v_ultima,
      ciclo_dias = v_ciclo,
      status = case when v_compra_nova then 'ativo'::public.status_cliente else c.status end
  where c.id = p_cliente_id
    and (c.ultima_compra is distinct from v_ultima
         or c.ciclo_dias is distinct from v_ciclo
         or (v_compra_nova and c.status <> 'ativo'));

  -- compra nova conclui as tarefas abertas do cliente
  if v_compra_nova then
    update public.tarefas t
    set status = 'concluida', concluida_em = now()
    where t.cliente_id = p_cliente_id and t.status = 'aberta';
  end if;
end;
$$;

revoke execute on function public.recalcular_cliente(uuid) from public, anon, authenticated;
grant execute on function public.recalcular_cliente(uuid) to service_role;

-- Converte 'dd/mm/aaaa' ou 'aaaa-mm-dd' em date; null se inválida
create or replace function public.ler_data_br(p text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := btrim(coalesce(p, ''));
begin
  if v ~ '^\d{1,2}/\d{1,2}/\d{4}$' then
    return to_date(v, 'DD/MM/YYYY');
  elsif v ~ '^\d{4}-\d{2}-\d{2}$' then
    return v::date;
  end if;
  return null;
exception when others then
  return null;
end;
$$;

-- Converte número JSON ou texto '18.450,90' / '18450,90' / '18450.90' em numeric; null se inválido
create or replace function public.ler_valor_br(p jsonb)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text;
begin
  if p is null or jsonb_typeof(p) = 'null' then
    return null;
  elsif jsonb_typeof(p) = 'number' then
    return (p #>> '{}')::numeric;
  end if;
  v := regexp_replace(btrim(p #>> '{}'), '^R\$\s*', '');
  if v ~ '^-?\d{1,3}(\.\d{3})*(,\d+)?$' or v ~ '^-?\d+(,\d+)?$' then
    return replace(replace(v, '.', ''), ',', '.')::numeric;
  elsif v ~ '^-?\d+(\.\d+)?$' then
    return v::numeric;
  end if;
  return null;
exception when others then
  return null;
end;
$$;

create or replace function public.importar_erp(
  p_clientes jsonb default '[]'::jsonb,
  p_compras jsonb default '[]'::jsonb
)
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
  v_uf text;
  v_tel text;
  v_email text;
  v_regiao_nome text;
  v_regiao_id uuid;
  v_vendedor_id uuid;
  v_vendedor_regiao uuid;
  v_cliente_id uuid;
  v_inserido boolean;
  v_data date;
  v_valor numeric;
  v_vistos text[] := '{}';
  v_afetados uuid[] := '{}';
  v_erros jsonb := '[]'::jsonb;
  n_criados int := 0;
  n_atualizados int := 0;
  n_sem_alteracao int := 0;
  n_compras_novas int := 0;
  n_compras_ignoradas int := 0;
begin
  if public.meu_perfil() is distinct from 'gerencia' then
    raise exception 'Só a gerência pode importar dados do ERP' using errcode = '42501';
  end if;

  perform set_config('crm.interno', 'on', true);

  -- ---------------- clientes ----------------
  for r in select * from jsonb_array_elements(coalesce(p_clientes, '[]'::jsonb)) loop
    v_linha := nullif(r ->> 'linha', '')::int;
    v_codigo := nullif(btrim(r ->> 'codigo_erp'), '');
    v_nome := nullif(btrim(r ->> 'nome'), '');
    v_regiao_nome := nullif(btrim(r ->> 'regiao'), '');
    v_email := lower(nullif(btrim(r ->> 'email_vendedor'), ''));
    v_uf := upper(nullif(btrim(r ->> 'uf'), ''));
    v_tel := nullif(regexp_replace(coalesce(r ->> 'telefone', ''), '\D', '', 'g'), '');
    v_vendedor_id := null;

    begin
      if v_codigo is null then
        raise exception 'codigo_erp vazio';
      end if;
      if v_codigo = any (v_vistos) then
        raise exception 'codigo_erp % repetido na planilha', v_codigo;
      end if;
      if v_nome is null then
        raise exception 'nome vazio';
      end if;
      if v_regiao_nome is null then
        raise exception 'regiao vazia';
      end if;
      if v_uf is not null and v_uf !~ '^[A-Z]{2}$' then
        raise exception 'uf "%" inválida (use 2 letras)', v_uf;
      end if;

      select g.id into v_regiao_id
      from public.regioes g
      where lower(g.nome) = lower(v_regiao_nome);
      if v_regiao_id is null then
        raise exception 'região "%" não cadastrada', v_regiao_nome;
      end if;

      if v_email is not null then
        select u.id, u.regiao_id into v_vendedor_id, v_vendedor_regiao
        from public.usuarios u
        where lower(u.email) = v_email and u.perfil = 'vendedor' and u.ativo;
        if v_vendedor_id is null then
          raise exception 'vendedor "%" não encontrado (precisa ser um vendedor ativo cadastrado)', v_email;
        end if;
        if v_vendedor_regiao <> v_regiao_id then
          raise exception 'vendedor "%" não é da região "%"', v_email, v_regiao_nome;
        end if;
      end if;

      -- e-mail vazio mantém o vendedor atual (pode ter sido reatribuído no app),
      -- a não ser que o cliente tenha mudado para uma região onde esse vendedor não atua
      insert into public.clientes as c
        (codigo_erp, nome, cidade, uf, cultura, telefone, vendedor_id, regiao_id)
      values
        (v_codigo, v_nome, nullif(btrim(r ->> 'cidade'), ''), v_uf,
         nullif(lower(btrim(r ->> 'cultura')), ''), v_tel, v_vendedor_id, v_regiao_id)
      on conflict (codigo_erp) do update set
        nome = excluded.nome,
        cidade = excluded.cidade,
        uf = excluded.uf,
        cultura = excluded.cultura,
        telefone = excluded.telefone,
        regiao_id = excluded.regiao_id,
        vendedor_id = case
          when excluded.vendedor_id is not null then excluded.vendedor_id
          when c.regiao_id = excluded.regiao_id then c.vendedor_id
          else null
        end
      where (c.nome, c.cidade, c.uf, c.cultura, c.telefone, c.regiao_id)
              is distinct from
            (excluded.nome, excluded.cidade, excluded.uf, excluded.cultura, excluded.telefone, excluded.regiao_id)
         or (excluded.vendedor_id is not null and c.vendedor_id is distinct from excluded.vendedor_id)
      returning c.id, (xmax = 0) into v_cliente_id, v_inserido;

      v_vistos := v_vistos || v_codigo;
      if v_cliente_id is null then
        n_sem_alteracao := n_sem_alteracao + 1;
      elsif v_inserido then
        n_criados := n_criados + 1;
        v_afetados := v_afetados || v_cliente_id;
      else
        n_atualizados := n_atualizados + 1;
      end if;
      v_cliente_id := null;
    exception when others then
      v_erros := v_erros || jsonb_build_object('aba', 'clientes', 'linha', v_linha, 'motivo', sqlerrm);
    end;
  end loop;

  -- ---------------- compras ----------------
  for r in select * from jsonb_array_elements(coalesce(p_compras, '[]'::jsonb)) loop
    v_linha := nullif(r ->> 'linha', '')::int;
    v_codigo := nullif(btrim(r ->> 'codigo_erp_cliente'), '');
    v_cliente_id := null;

    begin
      if v_codigo is null then
        raise exception 'codigo_erp_cliente vazio';
      end if;
      v_data := public.ler_data_br(r ->> 'data');
      if v_data is null then
        raise exception 'data "%" inválida (use dd/mm/aaaa)', coalesce(r ->> 'data', '');
      end if;
      if v_data > current_date then
        raise exception 'data % está no futuro', to_char(v_data, 'DD/MM/YYYY');
      end if;
      v_valor := public.ler_valor_br(r -> 'valor');
      if v_valor is null then
        raise exception 'valor "%" não é um número', coalesce(r ->> 'valor', '');
      end if;
      if v_valor <= 0 then
        raise exception 'valor precisa ser maior que zero';
      end if;

      select c.id into v_cliente_id from public.clientes c where c.codigo_erp = v_codigo;
      if v_cliente_id is null then
        raise exception 'cliente "%" não encontrado', v_codigo;
      end if;

      insert into public.compras (cliente_id, data, valor)
      values (v_cliente_id, v_data, round(v_valor, 2))
      on conflict (cliente_id, data, valor) do nothing;

      if found then
        n_compras_novas := n_compras_novas + 1;
        if not v_cliente_id = any (v_afetados) then
          v_afetados := v_afetados || v_cliente_id;
        end if;
      else
        n_compras_ignoradas := n_compras_ignoradas + 1;
      end if;
    exception when others then
      v_erros := v_erros || jsonb_build_object('aba', 'compras', 'linha', v_linha, 'motivo', sqlerrm);
    end;
  end loop;

  -- ---------------- recálculo ----------------
  perform public.recalcular_cliente(a) from unnest(v_afetados) as a;

  return jsonb_build_object(
    'clientes_criados', n_criados,
    'clientes_atualizados', n_atualizados,
    'clientes_sem_alteracao', n_sem_alteracao,
    'compras_novas', n_compras_novas,
    'compras_ignoradas', n_compras_ignoradas,
    'clientes_recalculados', coalesce(array_length(v_afetados, 1), 0),
    'erros', v_erros
  );
end;
$$;

revoke execute on function public.importar_erp(jsonb, jsonb) from public, anon;
grant execute on function public.importar_erp(jsonb, jsonb) to authenticated;

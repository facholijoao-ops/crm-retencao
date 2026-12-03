-- 06 · Travas de coluna em clientes
-- RLS decide QUAIS linhas cada um pode alterar; este trigger decide QUAIS COLUNAS.
--   vendedor: só dados de contato (nome, cidade, uf, cultura, telefone)
--   chefe:    o mesmo + vendedor_id, desde que o novo vendedor seja vendedor ativo da própria região
--   gerencia: todas as colunas
--   todos os perfis: o vendedor do cliente precisa ser vendedor ativo da região do cliente
--   processos internos (service role, cron, funções que ligam crm.interno): sem trava

create or replace function public.travar_colunas_cliente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_perfil public.perfil := public.meu_perfil();
begin
  if v_perfil is null and (select auth.uid()) is null then
    return new; -- service role, cron, migrations
  end if;

  -- funções internas do banco (importação, régua) ligam esta flag na própria transação
  if coalesce(current_setting('crm.interno', true), '') = 'on' then
    return new;
  end if;

  if tg_op = 'UPDATE' and v_perfil is distinct from 'gerencia' then
    if new.codigo_erp is distinct from old.codigo_erp
       or new.regiao_id is distinct from old.regiao_id
       or new.status is distinct from old.status
       or new.ultima_compra is distinct from old.ultima_compra
       or new.ciclo_dias is distinct from old.ciclo_dias then
      raise exception 'Sem permissão para alterar código, região, status ou dados de compra do cliente'
        using errcode = '42501';
    end if;

    if new.vendedor_id is distinct from old.vendedor_id and v_perfil is distinct from 'chefe' then
      raise exception 'Só o chefe da região ou a gerência podem trocar o vendedor do cliente'
        using errcode = '42501';
    end if;
  end if;

  if tg_op = 'INSERT' or new.vendedor_id is distinct from old.vendedor_id
     or new.regiao_id is distinct from old.regiao_id then
    if new.vendedor_id is not null and not exists (
      select 1 from public.usuarios u
      where u.id = new.vendedor_id
        and u.perfil = 'vendedor'
        and u.ativo
        and u.regiao_id = new.regiao_id
    ) then
      raise exception 'O vendedor precisa ser um vendedor ativo da região do cliente'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

create trigger clientes_travar_colunas
  before insert or update on public.clientes
  for each row execute function public.travar_colunas_cliente();

create or replace function public.tocar_atualizado_em()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

create trigger clientes_atualizado_em
  before update on public.clientes
  for each row execute function public.tocar_atualizado_em();

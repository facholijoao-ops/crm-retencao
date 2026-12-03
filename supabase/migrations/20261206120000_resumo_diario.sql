-- Fase 4 · Resumo diário por e-mail.
-- A régua roda às 6h (Brasília). Às 6h10 o cron chama a Edge Function resumo-diario, que lê
-- resumo_diario() com a service role, envia pelo Resend e grava cada envio em emails_resumo
-- (a função não manda duas vezes o mesmo resumo para a mesma pessoa no mesmo dia).

create table public.emails_resumo (
  id bigint generated always as identity primary key,
  data_ref date not null,
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  email text not null,
  enviado_em timestamptz not null default now(),
  resend_id text,
  unique (data_ref, usuario_id)
);

alter table public.emails_resumo enable row level security;

create policy emails_resumo_gerencia_select on public.emails_resumo
  for select to authenticated
  using ((select public.meu_perfil()) = 'gerencia');

grant select on public.emails_resumo to authenticated;
grant select, insert, update, delete on public.emails_resumo to service_role;

/*
  Quem recebe o resumo do dia: usuários ativos com tarefa aberta que nasceu hoje (nova ou escalada)
  ou que vence hoje, e que ainda não receberam o resumo desta data.
  itens: até 15 tarefas, primeiro escaladas, depois novas, vencendo hoje e atrasadas.
*/
create or replace function public.resumo_diario(p_data date default null)
returns table (
  usuario_id uuid,
  nome text,
  email text,
  perfil public.perfil,
  novas int,
  escaladas int,
  vencem_hoje int,
  atrasadas int,
  abertas int,
  itens jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  with d as (select coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date) as hoje),
  t as (
    select
      t.*,
      c.nome as cliente, c.cidade, c.uf,
      (t.criada_em at time zone 'America/Sao_Paulo')::date = d.hoje as nasceu_hoje,
      case
        when t.escalada_de is not null and (t.criada_em at time zone 'America/Sao_Paulo')::date = d.hoje then 'escalada'
        when (t.criada_em at time zone 'America/Sao_Paulo')::date = d.hoje then 'nova'
        when t.prazo = d.hoje then 'hoje'
        when t.prazo < d.hoje then 'atrasada'
        else 'proxima'
      end as tipo
    from public.tarefas t
    join public.clientes c on c.id = t.cliente_id
    cross join d
    where t.status = 'aberta'
  ),
  por_pessoa as (
    select
      t.responsavel_id,
      count(*) filter (where t.tipo = 'nova')::int as novas,
      count(*) filter (where t.tipo = 'escalada')::int as escaladas,
      count(*) filter (where t.prazo = (select hoje from d))::int as vencem_hoje,
      count(*) filter (where t.prazo < (select hoje from d))::int as atrasadas,
      count(*)::int as abertas,
      (
        select coalesce(jsonb_agg(jsonb_build_object(
          'cliente_id', x.cliente_id, 'cliente', x.cliente,
          'local', concat_ws(' – ', x.cidade, x.uf), 'motivo', x.motivo, 'prazo', x.prazo, 'tipo', x.tipo
        ) order by x.ordem, x.prazo, x.cliente), '[]'::jsonb)
        from (
          select t2.*, array_position(array['escalada', 'nova', 'hoje', 'atrasada', 'proxima'], t2.tipo) as ordem
          from t t2
          where t2.responsavel_id = t.responsavel_id and t2.tipo <> 'proxima'
          order by ordem, t2.prazo, t2.cliente
          limit 15
        ) x
      ) as itens
    from t
    group by t.responsavel_id
  )
  select u.id, u.nome, u.email, u.perfil, p.novas, p.escaladas, p.vencem_hoje, p.atrasadas, p.abertas, p.itens
  from por_pessoa p
  join public.usuarios u on u.id = p.responsavel_id
  where u.ativo
    and (p.novas + p.escaladas + p.vencem_hoje) > 0
    and not exists (
      select 1 from public.emails_resumo e where e.usuario_id = u.id and e.data_ref = (select hoje from d)
    )
  order by u.nome
$$;

revoke execute on function public.resumo_diario(date) from public, anon, authenticated;
grant execute on function public.resumo_diario(date) to service_role;

-- Senha que o cron manda para a Edge Function (cabeçalho x-token). Fica no Vault ('token_resumo');
-- a função confere chamando isto com a service role. plpgsql para não exigir o Vault no Postgres de teste.
create or replace function public.token_resumo_diario()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return (select decrypted_secret from vault.decrypted_secrets where name = 'token_resumo');
end;
$$;

revoke execute on function public.token_resumo_diario() from public, anon, authenticated;
grant execute on function public.token_resumo_diario() to service_role;

-- Agenda o envio às 09:10 UTC (6h10 de Brasília), 10 minutos depois da régua.
-- URL do projeto e senha ficam no Vault ('url_projeto' e 'token_resumo'), criados fora das migrations.
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_net')
     or not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_net/pg_cron indisponíveis: resumo diário não agendado';
    return;
  end if;

  create extension if not exists pg_net;
  create extension if not exists pg_cron;

  if exists (select 1 from cron.job where jobname = 'resumo-diario') then
    perform cron.unschedule('resumo-diario');
  end if;
  perform cron.schedule(
    'resumo-diario',
    '10 9 * * *',
    $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'url_projeto') || '/functions/v1/resumo-diario',
        headers := jsonb_build_object(
          'content-type', 'application/json',
          'x-token', (select decrypted_secret from vault.decrypted_secrets where name = 'token_resumo')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 30000
      )
      where exists (select 1 from vault.decrypted_secrets where name = 'url_projeto')
    $job$
  );
end;
$$;

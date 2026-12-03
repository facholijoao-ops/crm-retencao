-- 11 · Agenda a régua todo dia às 6h de Brasília (09:00 UTC) com o pg_cron do Supabase.
-- Num Postgres sem pg_cron (testes locais sem Docker) esta migration não faz nada.
-- Os e-mails do resumo diário entram junto com o Resend, no fim do projeto.
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron indisponível: régua não agendada';
    return;
  end if;

  create extension if not exists pg_cron;

  if exists (select 1 from cron.job where jobname = 'regua-diaria') then
    perform cron.unschedule('regua-diaria');
  end if;
  perform cron.schedule('regua-diaria', '0 9 * * *', 'select public.rodar_regua()');
end;
$$;

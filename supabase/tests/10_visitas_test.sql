-- Visitas de campo: check-in/check-out, contato automático, localização, fotos e acesso.
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.logar(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from public.usuarios where email = p_email), 'role', 'authenticated')::text, true);
end $$;

create temp table ids as
select
  (select id from public.usuarios where email = 'joao.exemplo@example.com') as joao,
  (select id from public.usuarios where email = 'bruno.ficticio@example.com') as bruno,
  (select id from public.usuarios where email = 'tiago.ficticio.chefe@example.com') as chefe,
  gen_random_uuid() as v1, gen_random_uuid() as v2, gen_random_uuid() as v3;
grant select on ids to authenticated;

insert into public.clientes (codigo_erp, nome, regiao_id, vendedor_id)
select 'VI-1', 'Visita Um', u.regiao_id, u.id from public.usuarios u where u.email = 'joao.exemplo@example.com';
insert into public.tarefas (cliente_id, responsavel_id, nivel, prazo, origem)
select c.id, c.vendedor_id, 'vendedor', current_date + 3, 'manual' from public.clientes c where c.codigo_erp = 'VI-1';
create temp table cli as select id from public.clientes where codigo_erp = 'VI-1';
grant select on cli to authenticated;

-- ---------- vendedor planeja e faz a visita ----------
select tests.logar('joao.exemplo@example.com');
set local role authenticated;

select lives_ok(
  $$insert into public.visitas (id, cliente_id, usuario_id, planejada_para)
    select v1, (select id from cli), joao, current_date + 1 from ids$$,
  'vendedor planeja visita para cliente da carteira');
select is((select status from public.visitas where id = (select v1 from ids)), 'planejada', 'começa planejada');

select throws_ok(
  $$insert into public.visitas (cliente_id, usuario_id) select (select id from cli), bruno from ids$$,
  '42501', null, 'vendedor não planeja visita em nome de outro');

update public.visitas set checkin_em = now() - interval '40 minutes', checkin_lat = -17.792345, checkin_lng = -50.919876,
  checkin_precisao_m = 25
where id = (select v1 from ids);
select is((select status from public.visitas where id = (select v1 from ids)), 'em_andamento', 'check-in: em andamento');
select is((select latitude from public.clientes where id = (select id from cli)), -17.792345::numeric,
  'cliente sem localização ganha a do check-in');

select throws_ok(
  $$update public.visitas set checkout_em = now() - interval '2 hours' where id = (select v1 from ids)$$,
  '23514', null, 'check-out antes do check-in é recusado');
select throws_ok(
  $$update public.visitas set checkin_em = now() + interval '1 day' where id = (select v1 from ids)$$,
  '23514', null, 'check-in no futuro é recusado');

-- fotos
select throws_ok(
  $$insert into public.visita_fotos (visita_id, imagem) select v1, 'javascript:alert(1)' from ids$$,
  '23514', null, 'só aceita imagem');
select lives_ok(
  $$insert into public.visita_fotos (visita_id, imagem)
    select v1, 'data:image/jpeg;base64,' || repeat('A', 100) from ids, generate_series(1, 4)$$,
  'até 4 fotos por visita');
select throws_ok(
  $$insert into public.visita_fotos (visita_id, imagem) select v1, 'data:image/jpeg;base64,AAAA' from ids$$,
  '23514', null, 'quinta foto é recusada');

update public.visitas set checkout_em = now() - interval '5 minutes', checkout_lat = -17.79, checkout_lng = -50.92,
  anotacao = 'Conversamos sobre o plantio'
where id = (select v1 from ids);
select is((select status from public.visitas where id = (select v1 from ids)), 'realizada', 'check-out: realizada');
select ok((select contato_id is not null from public.visitas where id = (select v1 from ids)), 'visita realizada vira contato');
select is((select tipo::text || '/' || resultado from public.contatos
           where id = (select contato_id from public.visitas where id = (select v1 from ids))),
  'visita/conversou', 'contato do tipo visita, conversou');
select is((select count(*)::int from public.tarefas where cliente_id = (select id from cli) and status = 'aberta'), 0,
  'visita realizada conclui as tarefas abertas');
select throws_ok(
  $$update public.visitas set checkin_em = now() - interval '3 hours' where id = (select v1 from ids)$$,
  '23514', null, 'horário de visita realizada não muda');
select lives_ok(
  $$update public.visitas set anotacao = 'Conversamos sobre o plantio de soja' where id = (select v1 from ids)$$,
  'anotação de visita realizada pode ser corrigida');
select is((select count(*)::int from public.contatos where cliente_id = (select id from cli)), 1,
  'editar a visita realizada não cria outro contato');

-- registro feito offline: insert já com check-in e check-out, e reenvio idempotente
select lives_ok(
  $$insert into public.visitas (id, cliente_id, usuario_id, tipo, checkin_em, checkout_em, praga, recomendacao)
    select v2, (select id from cli), joao, 'tecnica', now() - interval '3 hours', now() - interval '2 hours',
           'Ferrugem asiática', 'Fungicida na próxima semana' from ids
    on conflict (id) do update set anotacao = excluded.anotacao$$,
  'visita técnica registrada sem internet sobe de uma vez');
select lives_ok(
  $$insert into public.visitas (id, cliente_id, usuario_id, tipo, checkin_em, checkout_em)
    select v2, (select id from cli), joao, 'tecnica', now() - interval '3 hours', now() - interval '2 hours' from ids
    on conflict (id) do update set anotacao = excluded.anotacao$$,
  'reenvio da mesma visita não duplica');
select ok((select observacao from public.contatos
           where id = (select contato_id from public.visitas where id = (select v2 from ids))) ~ 'Ferrugem',
  'praga entra na observação do contato');

-- ---------- outro vendedor da região não vê a carteira do colega ----------
reset role;
select tests.logar('bruno.ficticio@example.com');
set local role authenticated;
select is((select count(*)::int from public.visitas where cliente_id = (select id from cli)), 0,
  'vendedor não vê visitas de cliente de outro vendedor');

-- ---------- chefe planeja para a equipe e vê tudo da região ----------
reset role;
select tests.logar('tiago.ficticio.chefe@example.com');
set local role authenticated;
select lives_ok(
  $$insert into public.visitas (id, cliente_id, usuario_id, planejada_para)
    select v3, (select id from cli), joao, current_date + 2 from ids$$,
  'chefe planeja visita para o vendedor');
select is((select count(*)::int from public.visitas where cliente_id = (select id from cli)), 3, 'chefe vê as visitas da região');

reset role;
select throws_ok(
  $$insert into public.visitas (cliente_id, usuario_id)
    select (select id from cli), (select id from public.usuarios where perfil = 'vendedor'
                                   and regiao_id <> (select regiao_id from public.clientes where codigo_erp = 'VI-1') limit 1)$$,
  '23514', null, 'vendedor de outra região não recebe a visita');

-- importação com localização
select tests.logar('gerencia@example.com');
select is((public.importar_perfil_agro('[{"linha":2,"codigo_erp":"VI-1","latitude":"-18,5","longitude":"-51.25"}]'::jsonb)
           ->> 'perfis_atualizados')::int, 1, 'importação grava a localização');
select is((select latitude::text || ',' || longitude::text from public.clientes where codigo_erp = 'VI-1'),
  '-18.500000,-51.250000', 'latitude com vírgula ou ponto');

select * from finish();
rollback;

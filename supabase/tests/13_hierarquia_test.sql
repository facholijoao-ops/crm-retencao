-- Hierarquia de vendas: gerente regional > supervisor > representante.
-- Acesso do supervisor (só a equipe), cadastro da equipe e escalada da régua passando pelo supervisor.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.logar(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
end $$;
grant execute on all functions in schema tests to authenticated;

-- personagens: representante joao.exemplo (Sudoeste Goiano), o supervisor dele, o gerente regional e
-- um representante de outra região
create temp table p as
select v.id as rep, v.regiao_id as regiao, v.supervisor_id as sup, g.chefe_id as gr, g.gerente_id as gerente,
       (select u.id from public.usuarios u where u.perfil = 'vendedor' and u.regiao_id <> v.regiao_id order by u.email limit 1) as outro_rep,
       (select u.id from public.usuarios u where u.perfil = 'supervisor' and u.regiao_id <> v.regiao_id order by u.email limit 1) as outro_sup
from public.usuarios v join public.regioes g on g.id = v.regiao_id
where v.email = 'joao.exemplo@example.com';
create temp table hoje as select (now() at time zone 'America/Sao_Paulo')::date as d;
grant select on p, hoje to authenticated;

-- um representante da mesma região fora da equipe
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'fora.da.equipe@example.com');
insert into public.usuarios (id, nome, email, perfil, regiao_id)
select '00000000-0000-0000-0000-0000000000f1', 'Fora da Equipe', 'fora.da.equipe@example.com', 'vendedor', regiao from p;

insert into public.clientes (codigo_erp, nome, regiao_id, vendedor_id)
select 'H-' || x.n, 'Hierarquia ' || x.n, p.regiao, x.vend
from p cross join lateral (values (1, p.rep), (2, '00000000-0000-0000-0000-0000000000f1'::uuid), (3, null::uuid)) x(n, vend);

select isnt((select sup from p), null, 'o seed põe o representante na equipe de um supervisor');

-- ---------- acesso do supervisor ----------
select tests.logar((select sup from p));
set local role authenticated;

select is(public.meu_perfil()::text, 'supervisor', 'perfil supervisor');
select ok(exists (select 1 from public.clientes where codigo_erp = 'H-1'), 'vê cliente de representante da equipe');
select ok(not exists (select 1 from public.clientes where codigo_erp = 'H-2'), 'não vê cliente de quem está fora da equipe');
select ok(not exists (select 1 from public.clientes where codigo_erp = 'H-3'), 'não vê cliente sem representante');
select is((select count(*) from public.clientes),
          (select count(*) from public.clientes c join public.usuarios u on u.id = c.vendedor_id
           where u.supervisor_id = (select sup from p))::bigint,
          'vê exatamente a carteira da equipe');
select ok(not exists (select 1 from public.clientes c where c.regiao_id <> (select regiao from p)), 'nada de outra região');
select is((select count(*) from public.usuarios where perfil = 'vendedor'),
          (select count(*) from public.usuarios where supervisor_id = (select sup from p))::bigint,
          'na lista de usuários, só os representantes da equipe');

select lives_ok($$ insert into public.tarefas (cliente_id, responsavel_id, nivel, prazo, origem, motivo)
                    select c.id, (select rep from p), 'vendedor', (select d from hoje) + 2, 'manual', 'Ligar sobre a safra'
                    from public.clientes c where c.codigo_erp = 'H-1' $$,
  'cria lembrete para o representante da equipe');
select throws_ok($$ update public.clientes set vendedor_id = '00000000-0000-0000-0000-0000000000f1' where codigo_erp = 'H-1' $$,
  '42501', null, 'troca de representante continua com o gerente regional');
select lives_ok($$ insert into public.visitas (cliente_id, usuario_id, planejada_para)
                   select c.id, (select rep from p), (select d from hoje) + 1 from public.clientes c where c.codigo_erp = 'H-1' $$,
  'planeja visita para o representante da equipe');
reset role;

-- ---------- o representante continua vendo só a carteira dele ----------
select tests.logar((select rep from p));
set local role authenticated;
select ok(exists (select 1 from public.clientes where codigo_erp = 'H-1') and not exists (select 1 from public.clientes where codigo_erp = 'H-2'),
  'representante vê só a própria carteira');
reset role;

-- ---------- gerente regional vê a região toda ----------
select tests.logar((select gr from p));
set local role authenticated;
select is((select count(*) from public.clientes where codigo_erp like 'H-%'), 3::bigint, 'gerente regional vê todos da região');
reset role;

-- ---------- cadastro da equipe ----------
select throws_ok($$ update public.usuarios set supervisor_id = (select outro_sup from p) where id = (select rep from p) $$,
  '23514', null, 'supervisor de outra região é recusado');
select throws_ok($$ update public.usuarios set supervisor_id = (select gr from p) where id = (select rep from p) $$,
  '23514', null, 'só quem tem perfil de supervisor chefia equipe');
update public.usuarios set supervisor_id = (select sup from p) where id = '00000000-0000-0000-0000-0000000000f1';
update public.usuarios set perfil = 'chefe' where id = '00000000-0000-0000-0000-0000000000f1';
select is((select supervisor_id from public.usuarios where id = '00000000-0000-0000-0000-0000000000f1'), null,
  'quem não é representante não fica em equipe');
update public.usuarios set perfil = 'vendedor' where id = '00000000-0000-0000-0000-0000000000f1';
update public.usuarios set perfil = 'chefe' where id = (select sup from p);

select is((select count(*) from public.usuarios where supervisor_id = (select sup from p)), 0::bigint,
  'supervisor que muda de perfil solta a equipe');
update public.usuarios set perfil = 'supervisor' where id = (select sup from p);
update public.usuarios set supervisor_id = (select sup from p) where id = (select rep from p);

-- ---------- quem recebe em cada nível ----------
select is((select id from public.responsavel_da_regua((select rep from p), (select regiao from p), 2)), (select sup from p),
  'nível 2: o supervisor do representante');
select is((select id from public.responsavel_da_regua('00000000-0000-0000-0000-0000000000f1', (select regiao from p), 2)),
  (select gr from p), 'sem supervisor: pula para o gerente regional');
select is((select id from public.responsavel_da_regua((select rep from p), (select regiao from p), 4)), (select gerente from p),
  'nível 4: gerente da região');

-- ---------- escalada da régua: representante → supervisor → gerente regional → gerência ----------
delete from public.tarefas;
insert into public.clientes (codigo_erp, nome, regiao_id, vendedor_id, ultima_compra, ciclo_dias, status)
select 'H-RISCO', 'Hierarquia Em Risco', regiao, rep, (select d from hoje) - 100, 60, 'ativo' from p;

create temp view t as
select t.nivel::text, t.responsavel_id, t.status::text, t.motivo, t.prazo
from public.tarefas t join public.clientes c on c.id = t.cliente_id where c.codigo_erp = 'H-RISCO';

select null from public.rodar_regua((select d from hoje));
select is((select responsavel_id from t where status = 'aberta'), (select rep from p), 'D0: tarefa do representante');

select null from public.rodar_regua((select max(prazo) + 1 from t));
select is((select nivel || '/' || (responsavel_id = (select sup from p))::text from t where status = 'aberta'), 'supervisor/true',
  'representante não fez contato: sobe para o supervisor');

select null from public.rodar_regua((select max(prazo) + 1 from t));
select is((select nivel || '/' || (responsavel_id = (select gr from p))::text from t where status = 'aberta'), 'chefe/true',
  'supervisor não fez contato: sobe para o gerente regional');

select null from public.rodar_regua((select max(prazo) + 1 from t));
select is((select nivel from t where status = 'aberta'), 'gerencia', 'depois do gerente regional: gerência');
select is((select count(*) from t where status = 'escalada'), 3::bigint, 'três escaladas registradas');

select * from finish();
rollback;

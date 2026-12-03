-- Piloto: com regiões marcadas, a régua só cria e escala tarefas nelas; o status muda em todas.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

create temp table hoje as select (now() at time zone 'America/Sao_Paulo')::date as d;
delete from public.tarefas;

-- um cliente em risco na região do joão (Sudoeste Goiano) e outro numa região de fora
insert into public.clientes (codigo_erp, nome, regiao_id, vendedor_id, ultima_compra, ciclo_dias, status)
select 'PL-DENTRO', 'Piloto Dentro', u.regiao_id, u.id, (select d - 100 from hoje), 60, 'ativo'
from public.usuarios u where u.email = 'joao.exemplo@example.com';
insert into public.clientes (codigo_erp, nome, regiao_id, ultima_compra, ciclo_dias, status)
select 'PL-FORA', 'Piloto Fora', r.id, (select d - 100 from hoje), 60, 'ativo'
from public.regioes r
where r.id <> (select regiao_id from public.usuarios where email = 'joao.exemplo@example.com')
order by r.nome limit 1;

create temp view tp as
select c.codigo_erp, t.* from public.tarefas t join public.clientes c on c.id = t.cliente_id where c.codigo_erp like 'PL-%';

select ok(public.regiao_na_regua((select regiao_id from public.clientes where codigo_erp = 'PL-FORA')),
  'sem piloto marcado, toda região está na régua');

update public.regioes set piloto = true
where id = (select regiao_id from public.usuarios where email = 'joao.exemplo@example.com');

select ok(not public.regiao_na_regua((select regiao_id from public.clientes where codigo_erp = 'PL-FORA')),
  'com piloto marcado, região de fora sai da régua');

select null from public.rodar_regua((select d from hoje));
select is((select count(*) from tp where codigo_erp = 'PL-DENTRO' and status = 'aberta'), 1::bigint, 'região do piloto ganha tarefa');
select is((select count(*) from tp where codigo_erp = 'PL-FORA'), 0::bigint, 'região de fora não ganha tarefa');
select is((select status from public.clientes where codigo_erp = 'PL-FORA'), 'em_risco'::public.status_cliente,
  'região de fora continua tendo o status calculado (grupo de comparação)');

-- tarefa antiga numa região de fora não escala
insert into public.tarefas (cliente_id, responsavel_id, nivel, prazo)
select c.id, (select id from public.usuarios where email = 'gerencia@example.com'), 'vendedor', (select d - 10 from hoje)
from public.clientes c where c.codigo_erp = 'PL-FORA';
select null from public.rodar_regua((select d + 5 from hoje));
select is((select status from tp where codigo_erp = 'PL-FORA'), 'aberta'::public.status_tarefa, 'região de fora: nada escala');
select is((select count(*) from tp where codigo_erp = 'PL-DENTRO' and status = 'escalada'), 1::bigint,
  'região do piloto: tarefa vencida escala');

-- desmarcando, a régua volta a valer para todas
update public.regioes set piloto = false;
delete from public.tarefas where cliente_id = (select id from public.clientes where codigo_erp = 'PL-FORA');
select null from public.rodar_regua((select d + 6 from hoje));
select is((select count(*) from tp where codigo_erp = 'PL-FORA' and status = 'aberta'), 1::bigint,
  'sem piloto, a região de fora volta a ganhar tarefa');

-- só a gerência marca região do piloto
select null from set_config('request.jwt.claims', json_build_object('sub', (select id from public.usuarios where email = 'tiago.ficticio.chefe@example.com'), 'role', 'authenticated')::text, true);
set local role authenticated;
update public.regioes set piloto = true;
reset role;
select is((select count(*) from public.regioes where piloto), 0::bigint, 'chefe não marca região do piloto');

select * from finish();
rollback;

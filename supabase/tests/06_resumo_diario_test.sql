-- Resumo diário: quem recebe, contagens, itens e envio único por dia.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

create temp table hoje as select (now() at time zone 'America/Sao_Paulo')::date as d;
create temp table ids as select email, id, regiao_id from public.usuarios;

-- começa do zero: só as tarefas deste teste
delete from public.tarefas;

insert into public.clientes (codigo_erp, nome, cidade, uf, regiao_id, vendedor_id, ultima_compra, ciclo_dias, status)
select v.codigo, v.nome, 'Rio Verde', 'GO', i.regiao_id, i.id, (select d from hoje) - 100, 60, 'em_risco'
from ids i,
  (values ('R-1', 'Resumo Nova'), ('R-2', 'Resumo Hoje'), ('R-3', 'Resumo Atrasada'), ('R-4', 'Resumo Escalada')) v(codigo, nome)
where i.email = 'joao.exemplo@example.com';

-- vendedor: uma nova (criada agora), uma vencendo hoje e uma atrasada (criadas antes)
insert into public.tarefas (cliente_id, responsavel_id, nivel, prazo, motivo, criada_em)
select c.id, (select id from ids where email = 'joao.exemplo@example.com'), 'vendedor', v.prazo, 'motivo ' || c.codigo_erp, v.criada
from public.clientes c
join (values
  ('R-1', (select d + 3 from hoje), now()),
  ('R-2', (select d from hoje), now() - interval '3 days'),
  ('R-3', (select d - 2 from hoje), now() - interval '5 days')
) v(codigo, prazo, criada) on v.codigo = c.codigo_erp;

-- chefe: uma escalada hoje
insert into public.tarefas (cliente_id, responsavel_id, nivel, prazo, motivo, escalada_de)
select c.id, (select id from ids where email = 'tiago.ficticio.chefe@example.com'), 'chefe', (select d + 7 from hoje),
       'Escalada: teste', null
from public.clientes c where c.codigo_erp = 'R-4';
update public.tarefas set escalada_de = id where motivo = 'Escalada: teste';

create temp table r as select * from public.resumo_diario();

select is((select count(*) from r), 2::bigint, 'duas pessoas recebem: vendedor e chefe');
select is((select novas from r where email = 'joao.exemplo@example.com'), 1, 'vendedor: 1 nova');
select is((select vencem_hoje from r where email = 'joao.exemplo@example.com'), 1, 'vendedor: 1 vence hoje');
select is((select atrasadas from r where email = 'joao.exemplo@example.com'), 1, 'vendedor: 1 atrasada');
select is((select abertas from r where email = 'joao.exemplo@example.com'), 3, 'vendedor: 3 abertas');
select is((select itens -> 0 ->> 'tipo' from r where email = 'joao.exemplo@example.com'), 'nova', 'itens: nova vem antes');
select is((select itens -> 0 ->> 'local' from r where email = 'joao.exemplo@example.com'), 'Rio Verde – GO', 'itens trazem o município');
select is((select escaladas from r where email = 'tiago.ficticio.chefe@example.com'), 1, 'chefe: 1 escalada');

-- só atrasada não dispara e-mail
delete from public.tarefas where motivo in ('motivo R-1', 'motivo R-2');
select is((select count(*) from public.resumo_diario() where email = 'joao.exemplo@example.com'), 0::bigint,
  'só tarefa atrasada não gera e-mail (a escalada cuida)');

-- envio registrado não repete no mesmo dia
insert into public.emails_resumo (data_ref, usuario_id, email)
select (select d from hoje), id, email from ids where email = 'tiago.ficticio.chefe@example.com';
select is((select count(*) from public.resumo_diario()), 0::bigint, 'quem já recebeu hoje não recebe de novo');

-- permissões
set local role authenticated;
select throws_ok($$select * from public.resumo_diario()$$, '42501', null, 'usuário logado não lê o resumo de todos');
reset role;
set local role anon;
select throws_ok($$select * from public.emails_resumo$$, '42501', null, 'anônimo não lê o registro de envios');
reset role;

select * from finish();
rollback;

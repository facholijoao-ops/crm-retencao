-- Régua de recontato: em risco → tarefa do vendedor → chefe → gerência; contato conclui
-- (menos "sem resposta"); inativo; sem duplicar; permissões.
-- Usuários do seed: região Sudoeste Goiano, vendedor joao.exemplo, chefe tiago, gerente gerencia@example.com
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

create schema tests;
grant usage on schema tests to authenticated;

create function tests.logar(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from public.usuarios where email = p_email), 'role', 'authenticated')::text,
    true);
end $$;
create function tests.id(p_email text) returns uuid
language sql security definer set search_path = '' as $$ select id from public.usuarios where email = p_email $$;
grant execute on all functions in schema tests to authenticated;

-- estes testes cobrem a escalada sem supervisor (representante → gerente regional); a com supervisor está em 13_hierarquia
update public.usuarios set supervisor_id = null where email = 'joao.exemplo@example.com';

-- "hoje" igual ao que a régua usa
create temp table hoje as select (now() at time zone 'America/Sao_Paulo')::date as d;
grant select on hoje to authenticated;

-- clientes de teste (a régua também mexe no resto do seed; os testes olham só para estes)
insert into public.clientes (codigo_erp, nome, regiao_id, vendedor_id, ultima_compra, ciclo_dias, status, telefone)
select v.codigo, v.nome, u.regiao_id, case when v.com_vendedor then u.id end, (select d from hoje) - v.dias, v.ciclo, 'ativo', '64999990000'
from public.usuarios u,
  (values
    ('T-RISCO', 'Teste Em Risco', 100, 60, true),
    ('T-INATIVO', 'Teste Inativo', 300, 60, true),
    ('T-SEMVEND', 'Teste Sem Vendedor', 100, 60, false),
    ('T-OK', 'Teste Em Dia', 20, 60, true),
    ('T-ANTIGO', 'Teste Contato Antigo', 100, 60, true)
  ) as v(codigo, nome, dias, ciclo, com_vendedor)
where u.email = 'joao.exemplo@example.com';

create temp view t as
select c.codigo_erp, t.*
from public.tarefas t join public.clientes c on c.id = t.cliente_id
where c.codigo_erp like 'T-%';
grant select on t to authenticated;

-- ===== dia D =====
select is((public.rodar_regua((select d from hoje)) ->> 'data')::date, (select d from hoje), 'rodar_regua devolve o resumo do dia');

select is((select status from public.clientes where codigo_erp = 'T-RISCO'), 'em_risco'::public.status_cliente,
  'passou do ritmo: cliente vira em risco');
select is((select count(*) from t where codigo_erp = 'T-RISCO' and status = 'aberta'), 1::bigint, 'em risco: uma tarefa aberta');
select is((select responsavel_id from t where codigo_erp = 'T-RISCO' and status = 'aberta'), tests.id('joao.exemplo@example.com'),
  'tarefa vai para o vendedor do cliente');
select is((select nivel from t where codigo_erp = 'T-RISCO' and status = 'aberta'), 'vendedor'::public.nivel_tarefa, 'nível vendedor');
select is((select prazo from t where codigo_erp = 'T-RISCO' and status = 'aberta'), (select d + 3 from hoje), 'prazo = hoje + 3 dias');
select ok((select motivo from t where codigo_erp = 'T-RISCO' and status = 'aberta') like 'Sem comprar há 100 dias%', 'motivo explica o atraso');

select is((select status from public.clientes where codigo_erp = 'T-INATIVO'), 'inativo'::public.status_cliente,
  'passou do ritmo × 2: inativo');
select is((select count(*) from t where codigo_erp = 'T-INATIVO' and status = 'aberta'), 1::bigint, 'inativo também ganha tarefa');

select is((select nivel from t where codigo_erp = 'T-SEMVEND' and status = 'aberta'), 'chefe'::public.nivel_tarefa,
  'cliente sem vendedor: tarefa vai para o chefe');
select is((select responsavel_id from t where codigo_erp = 'T-SEMVEND' and status = 'aberta'), tests.id('tiago.ficticio.chefe@example.com'),
  'chefe da região');

select is((select status from public.clientes where codigo_erp = 'T-OK'), 'ativo'::public.status_cliente, 'dentro do ritmo: continua ativo');
select is((select count(*) from t where codigo_erp = 'T-OK'), 0::bigint, 'dentro do ritmo: sem tarefa');

-- idempotente
select public.rodar_regua((select d from hoje));
select is((select count(*) from t), 4::bigint, 'rodar de novo no mesmo dia não duplica');

-- uma aberta por cliente
select throws_ok(
  $$insert into public.tarefas (cliente_id, responsavel_id, nivel, prazo, origem)
    select cliente_id, responsavel_id, nivel, prazo, 'manual' from t where codigo_erp = 'T-RISCO'$$,
  '23505', null, 'não aceita segunda tarefa aberta para o mesmo cliente');

-- ===== D + 4: vendedor não fez contato =====
select public.rodar_regua((select d + 4 from hoje));
select is((select count(*) from t where codigo_erp = 'T-RISCO' and status = 'escalada' and nivel = 'vendedor'), 1::bigint,
  'D+4: tarefa do vendedor marcada como escalada');
select is((select responsavel_id from t where codigo_erp = 'T-RISCO' and status = 'aberta'), tests.id('tiago.ficticio.chefe@example.com'),
  'D+4: nova tarefa para o chefe');
select is((select prazo from t where codigo_erp = 'T-RISCO' and status = 'aberta'), (select d + 4 + 7 from hoje), 'prazo do chefe = +7 dias');
select ok((select escalada_de is not null from t where codigo_erp = 'T-RISCO' and status = 'aberta'), 'guarda de qual tarefa veio');

-- ===== D + 12: chefe também não =====
select public.rodar_regua((select d + 12 from hoje));
select is((select nivel from t where codigo_erp = 'T-RISCO' and status = 'aberta'), 'gerencia'::public.nivel_tarefa,
  'D+12: sobe para a gerência');
select is((select responsavel_id from t where codigo_erp = 'T-RISCO' and status = 'aberta'), tests.id('gerencia@example.com'),
  'gerente da região');
select public.rodar_regua((select d + 40 from hoje));
select is((select count(*) from t where codigo_erp = 'T-RISCO' and status = 'aberta' and nivel = 'gerencia'), 1::bigint,
  'tarefa da gerência não sobe mais');

-- ===== contatos (como o vendedor, com RLS) =====
select tests.logar('joao.exemplo@example.com');
set local role authenticated;

insert into public.contatos (cliente_id, usuario_id, tipo, resultado)
select id, tests.id('joao.exemplo@example.com'), 'ligacao', 'sem_resposta' from public.clientes where codigo_erp = 'T-RISCO';
select is((select count(*) from t where codigo_erp = 'T-RISCO' and status = 'aberta'), 1::bigint,
  '"sem resposta" não conclui a tarefa');

insert into public.contatos (cliente_id, usuario_id, tipo, resultado, observacao)
select id, tests.id('joao.exemplo@example.com'), 'whatsapp', 'conversou', 'Vai comprar na semana que vem'
from public.clientes where codigo_erp = 'T-RISCO';
select is((select count(*) from t where codigo_erp = 'T-RISCO' and status = 'aberta'), 0::bigint,
  'conversou: conclui a tarefa, mesmo a que estava com a gerência');
select ok((select contato_id is not null and concluida_em is not null from t where codigo_erp = 'T-RISCO' and status = 'concluida' and nivel = 'gerencia'),
  'tarefa concluída guarda o contato e a hora');

-- contato lançado com data de antes da tarefa não conclui
insert into public.contatos (cliente_id, usuario_id, tipo, resultado, data)
select id, tests.id('joao.exemplo@example.com'), 'visita', 'conversou', now() - interval '3 days'
from public.clientes where codigo_erp = 'T-ANTIGO';
select is((select count(*) from t where codigo_erp = 'T-ANTIGO' and status = 'aberta'), 1::bigint,
  'contato com data anterior à tarefa não conclui');

select throws_ok(
  $$insert into public.contatos (cliente_id, usuario_id, tipo, resultado, data)
    select id, tests.id('joao.exemplo@example.com'), 'ligacao', 'conversou', now() + interval '2 days'
    from public.clientes where codigo_erp = 'T-ANTIGO'$$,
  '23514', null, 'contato com data no futuro é recusado');

select throws_ok(
  $$insert into public.contatos (cliente_id, usuario_id, tipo, resultado)
    select id, tests.id('joao.exemplo@example.com'), 'ligacao', 'qualquer' from public.clientes where codigo_erp = 'T-ANTIGO'$$,
  '23514', null, 'resultado fora da lista é recusado');

-- lembrete manual depois do contato
insert into public.tarefas (cliente_id, responsavel_id, nivel, prazo, origem, motivo)
select id, tests.id('joao.exemplo@example.com'), 'vendedor', (select d + 7 from hoje), 'manual', 'Apresentar proposta'
from public.clientes where codigo_erp = 'T-RISCO';
select is((select count(*) from t where codigo_erp = 'T-RISCO' and status = 'aberta' and origem = 'manual'), 1::bigint,
  'vendedor cria lembrete (tarefa manual) para si');

-- permissões
select throws_ok($$select public.rodar_regua(null)$$, '42501', null, 'vendedor não roda rodar_regua()');
select throws_ok($$select public.rodar_regua_agora()$$, '42501', null, 'vendedor não usa o botão da gerência');
reset role;

-- episódio já tratado: com o cliente ainda sem comprar, não nasce outra tarefa da régua
update public.tarefas set status = 'concluida', concluida_em = now()
where status = 'aberta' and cliente_id = (select id from public.clientes where codigo_erp = 'T-RISCO');
select public.rodar_regua((select d + 41 from hoje));
select is((select count(*) from t where codigo_erp = 'T-RISCO' and status = 'aberta'), 0::bigint,
  'mesmo episódio de risco não gera tarefa nova depois de contato');

select ok((select count(*) from public.regua_execucoes) >= 5, 'cada rodada fica registrada');

select * from finish();
rollback;

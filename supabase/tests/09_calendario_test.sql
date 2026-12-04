-- Calendário da safra: culturas do cliente, potencial, janelas de compra e o passo da régua.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.logar(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from public.usuarios where email = p_email), 'role', 'authenticated')::text, true);
end $$;

create temp table hoje as select (now() at time zone 'America/Sao_Paulo')::date as d;
-- primeiro dia do mês que vem: a janela de teste começa nele
create temp table jan as select (date_trunc('month', (select d from hoje)) + interval '1 month')::date as ini;
grant select on hoje, jan to authenticated;
delete from public.tarefas;

-- estes testes cobrem a escalada sem supervisor (representante → gerente regional); a com supervisor está em 13_hierarquia
update public.usuarios set supervisor_id = null where email = 'joao.exemplo@example.com';
update public.regras_regua set antecedencia_janela_dias = 40;

-- ---------- culturas no cliente ----------
insert into public.clientes (codigo_erp, nome, regiao_id, vendedor_id, culturas)
select 'JA-1', 'Janela Um', u.regiao_id, u.id, array[' Soja', 'MILHO', 'soja', '']
from public.usuarios u where u.email = 'joao.exemplo@example.com';
select is((select culturas from public.clientes where codigo_erp = 'JA-1'), array['soja', 'milho'],
  'culturas em minúsculas, sem repetidas nem vazias');
select is((select cultura from public.clientes where codigo_erp = 'JA-1'), 'soja', 'safra principal = primeira cultura');

update public.clientes set cultura = 'Café' where codigo_erp = 'JA-1';
select is((select culturas from public.clientes where codigo_erp = 'JA-1'), array['café', 'soja', 'milho'],
  'safra principal nova entra na lista');

-- ---------- próxima janela ----------
select is(public.proximo_inicio(7, '2027-06-10'), '2027-07-01'::date, 'próximo início no mesmo ano');
select is(public.proximo_inicio(3, '2027-06-10'), '2028-03-01'::date, 'próximo início no ano seguinte');
select is(public.proximo_inicio(6, '2027-06-01'), '2027-06-01'::date, 'hoje conta como início');

-- ---------- potencial e share ----------
update public.clientes set culturas = array['soja', 'milho'], cultura = 'soja', area_ha = 100 where codigo_erp = 'JA-1';
insert into public.compras (cliente_id, data, valor)
select id, (select d - 30 from hoje), 47000 from public.clientes where codigo_erp = 'JA-1';
insert into public.compras (cliente_id, data, valor)
select id, (select d - 400 from hoje), 99999 from public.clientes where codigo_erp = 'JA-1';
select is((select potencial from public.potencial_clientes p join public.clientes c on c.id = p.cliente_id
           where c.codigo_erp = 'JA-1'), 470000.00, 'potencial = área × (ticket soja + ticket milho)');
select is((select comprado_12m from public.potencial_clientes p join public.clientes c on c.id = p.cliente_id
           where c.codigo_erp = 'JA-1'), 47000.00, 'comprado só dos últimos 12 meses');
select is((select share from public.potencial_clientes p join public.clientes c on c.id = p.cliente_id
           where c.codigo_erp = 'JA-1'), 0.1000, 'share of wallet = 10%');
select is((select nao_capturado from public.potencial_clientes p join public.clientes c on c.id = p.cliente_id
           where c.codigo_erp = 'JA-1'), 423000.00, 'potencial não capturado');

insert into public.clientes (codigo_erp, nome, regiao_id, vendedor_id, cultura, cabecas)
select 'JA-GADO', 'Janela Gado', u.regiao_id, u.id, 'gado de corte', 200
from public.usuarios u where u.email = 'joao.exemplo@example.com';
select is((select potencial from public.potencial_clientes p join public.clientes c on c.id = p.cliente_id
           where c.codigo_erp = 'JA-GADO'), 50000.00, 'pecuária: cabeças × ticket por cabeça');

-- ---------- régua: recontato antes da janela ----------
insert into public.culturas (nome, base, ticket_medio) values ('cultura teste', 'ha', 1000);
insert into public.calendario_safra (cultura, etapa, mes_inicio, mes_fim, compra)
select 'cultura teste', 'pre_plantio', extract(month from ini)::int, extract(month from ini)::int, true from jan;

insert into public.clientes (codigo_erp, nome, regiao_id, vendedor_id, cultura, area_ha)
select 'JA-T' || n, 'Janela Teste ' || n, u.regiao_id, u.id, 'cultura teste', 50
from public.usuarios u, generate_series(1, 3) n where u.email = 'joao.exemplo@example.com';
-- JA-T2 já comprou no período que antecede a janela
insert into public.compras (cliente_id, data, valor)
select id, (select d from hoje), 100 from public.clientes where codigo_erp = 'JA-T2';
-- JA-T3 já tem tarefa aberta
insert into public.tarefas (cliente_id, responsavel_id, nivel, prazo, origem, motivo)
select c.id, c.vendedor_id, 'vendedor', (select d + 5 from hoje), 'manual', 'Lembrete'
from public.clientes c where c.codigo_erp = 'JA-T3';

create temp view tj as
select c.codigo_erp, t.* from public.tarefas t join public.clientes c on c.id = t.cliente_id where c.codigo_erp like 'JA-T%';

select null from public.rodar_regua((select d from hoje));
select is((select count(*) from tj where codigo_erp = 'JA-T1' and origem = 'janela' and status = 'aberta'), 1::bigint,
  'janela de compra chegando cria recontato');
select is((select janela_inicio from tj where codigo_erp = 'JA-T1'), (select ini from jan), 'tarefa guarda o início da janela');
select ok((select motivo from tj where codigo_erp = 'JA-T1') ~ '^Pré-plantio de cultura teste começa em \d{2}/\d{2}/\d{4}$',
  'motivo diz a etapa, a cultura e a data');
select ok((select prazo from tj where codigo_erp = 'JA-T1') < (select ini from jan), 'prazo antes do início da janela');
select is((select count(*) from tj where codigo_erp = 'JA-T2'), 0::bigint, 'quem já comprou não ganha recontato');
select is((select count(*) from tj where codigo_erp = 'JA-T3' and origem = 'janela'), 0::bigint,
  'quem já tem tarefa aberta não ganha outra');

select null from public.rodar_regua((select d from hoje));
select is((select count(*) from tj where codigo_erp = 'JA-T1'), 1::bigint, 'rodar de novo não duplica');

update public.tarefas set status = 'concluida', concluida_em = now()
where cliente_id = (select id from public.clientes where codigo_erp = 'JA-T1');
select null from public.rodar_regua((select d + 1 from hoje));
select is((select count(*) from tj where codigo_erp = 'JA-T1'), 1::bigint, 'uma tarefa por janela, mesmo depois de concluída');

-- escalonamento: vendedor → chefe, e para por aí
update public.tarefas set status = 'aberta', concluida_em = null, prazo = (select d from hoje)
where cliente_id = (select id from public.clientes where codigo_erp = 'JA-T1');
select null from public.rodar_regua((select d + 1 from hoje));
select is((select nivel from tj where codigo_erp = 'JA-T1' and status = 'aberta'), 'chefe'::public.nivel_tarefa,
  'recontato da janela vencido sobe para o chefe');
select is((select origem from tj where codigo_erp = 'JA-T1' and status = 'aberta'), 'janela', 'continua sendo da janela');
update public.tarefas set prazo = (select d from hoje)
where status = 'aberta' and cliente_id = (select id from public.clientes where codigo_erp = 'JA-T1');
select null from public.rodar_regua((select d + 2 from hoje));
select is((select nivel from tj where codigo_erp = 'JA-T1' and status = 'aberta'), 'chefe'::public.nivel_tarefa,
  'recontato da janela não sobe para a gerência');

-- linha da região substitui a padrão
delete from public.tarefas where cliente_id in (select id from public.clientes where codigo_erp like 'JA-T%');
insert into public.calendario_safra (cultura, regiao_id, etapa, mes_inicio, mes_fim, compra)
select 'cultura teste', u.regiao_id, 'pre_plantio', extract(month from ini)::int, extract(month from ini)::int, false
from public.usuarios u, jan where u.email = 'joao.exemplo@example.com';
select null from public.rodar_regua((select d + 3 from hoje));
select is((select count(*) from tj where origem = 'janela'), 0::bigint, 'calendário da região tem prioridade sobre o padrão');
delete from public.calendario_safra where cultura = 'cultura teste' and regiao_id is not null;

-- antecedência zero desliga o passo
update public.regras_regua set antecedencia_janela_dias = 0;
select null from public.rodar_regua((select d + 4 from hoje));
select is((select count(*) from tj where origem = 'janela'), 0::bigint, 'antecedência 0 desliga o recontato da janela');
update public.regras_regua set antecedencia_janela_dias = 40;

-- ---------- painel: janelas chegando (como o vendedor) ----------
select tests.logar('joao.exemplo@example.com');
set local role authenticated;
select is((select count(*) from public.janelas_chegando(45, null, (select d from hoje)) where nome like 'Janela Teste%'),
  3::bigint, 'vendedor vê as janelas chegando da carteira');
select is((select nao_capturado from public.janelas_chegando(45, null, (select d from hoje)) where nome = 'Janela Teste 1'),
  50000.00, 'janela traz o potencial não capturado');
select is((select count(*) from public.janelas_chegando(45, null, (select d from hoje)) j
           join public.clientes c on c.id = j.cliente_id where c.vendedor_id <> (select auth.uid())),
  0::bigint, 'vendedor não vê janelas de outra carteira');

-- vendedor não mexe no calendário nem nas culturas, mas edita a área do próprio cliente
update public.calendario_safra set compra = false where cultura = 'cultura teste';
update public.culturas set ticket_medio = 1 where nome = 'cultura teste';
update public.clientes set area_ha = 80, culturas = array['cultura teste', 'soja'] where codigo_erp = 'JA-T1';
reset role;
select is((select count(*) from public.calendario_safra where cultura = 'cultura teste' and compra), 1::bigint,
  'vendedor não altera o calendário');
select is((select area_ha from public.clientes where codigo_erp = 'JA-T1'), 80.00, 'vendedor edita a área do cliente dele');

-- ---------- importação de culturas, área e cabeças ----------
select tests.logar('gerencia@example.com');
set local role authenticated;
create temp table ri as select public.importar_perfil_agro($$[
  {"linha": 2, "codigo_erp": "JA-T2", "culturas": "Soja; Milho", "area_ha": "1.250,5", "cabecas": ""},
  {"linha": 3, "codigo_erp": "JA-T3", "area_ha": "muita"},
  {"linha": 4, "codigo_erp": "NAOEXISTE", "cabecas": "10"}
]$$::jsonb) as res;
reset role;
select is((select res -> 'perfis_atualizados' from ri), '1'::jsonb, 'importação atualiza culturas e área');
select is((select array[cultura] || culturas || area_ha::text from public.clientes where codigo_erp = 'JA-T2'),
  array['cultura teste', 'cultura teste', 'soja', 'milho', '1250.50'], 'lista importada mantém a safra principal');

select * from finish();
rollback;

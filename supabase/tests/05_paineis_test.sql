-- Painéis: períodos da safra, retenção, receita em risco, evolução e RLS das funções.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

-- ===== períodos =====
select is((select atual_inicio from public.periodos_retencao('2026-12-03')), '2026-07-01'::date, 'safra 01/07: dezembro está na safra que começou em julho');
select is((select anterior_inicio from public.periodos_retencao('2026-12-03')), '2025-07-01'::date, 'safra anterior começa um ano antes');
select is((select anterior_fim from public.periodos_retencao('2026-12-03')), '2026-06-30'::date, 'safra anterior termina em 30/06');
select is((select retrasado_inicio from public.periodos_retencao('2026-12-03')), '2024-07-01'::date, 'safra retrasada');
select is((select atual_inicio from public.periodos_retencao('2026-03-10')), '2025-07-01'::date, 'março ainda é da safra do ano anterior');
select is((select atual_fim from public.periodos_retencao('2026-03-10')), '2026-03-10'::date, 'período atual vai até a data de referência');

update public.regras_regua set periodo_meses = 6;
select is((select atual_inicio from public.periodos_retencao('2027-02-01')), '2027-01-01'::date, 'semestre: fevereiro está no semestre de janeiro');
select is((select anterior_inicio from public.periodos_retencao('2027-02-01')), '2026-07-01'::date, 'semestre anterior');
update public.regras_regua set periodo_meses = 12, inicio_safra_mes = 1;
select is((select atual_inicio from public.periodos_retencao('2026-12-03')), '2026-01-01'::date, 'ano civil quando a safra começa em janeiro');
update public.regras_regua set inicio_safra_mes = 7;
select throws_ok($$update public.regras_regua set periodo_meses = 9$$, '23514', null, 'só 6 ou 12 meses');

-- ===== região de teste com números conhecidos (referência 03/12/2026) =====
insert into public.regioes (id, nome) values ('00000000-0000-0000-0000-00000000a001', 'Teste Painel');
insert into public.clientes (codigo_erp, nome, regiao_id, ultima_compra, ciclo_dias, status) values
  ('P-A', 'Retido', '00000000-0000-0000-0000-00000000a001', '2026-08-15', 90, 'ativo'),
  ('P-B', 'Perdido', '00000000-0000-0000-0000-00000000a001', '2025-09-10', 90, 'em_risco'),
  ('P-C', 'Novo', '00000000-0000-0000-0000-00000000a001', '2026-09-20', 90, 'ativo'),
  ('P-D', 'Antigo', '00000000-0000-0000-0000-00000000a001', '2025-08-05', 90, 'inativo'),
  ('P-E', 'Sem compra', '00000000-0000-0000-0000-00000000a001', null, 90, 'ativo');
insert into public.compras (cliente_id, data, valor)
select c.id, v.data::date, v.valor
from (values
  ('P-A', '2025-08-15', 500), ('P-A', '2026-08-15', 700),
  ('P-B', '2025-09-10', 1000),
  ('P-C', '2026-09-20', 300),
  ('P-D', '2024-08-05', 9000), ('P-D', '2025-08-05', 2000)
) as v(codigo, data, valor)
join public.clientes c on c.codigo_erp = v.codigo;
insert into public.tarefas (cliente_id, responsavel_id, nivel, prazo)
select c.id, (select id from public.usuarios where email = 'gerencia@example.com'), 'vendedor', '2026-12-01'
from public.clientes c where c.codigo_erp = 'P-B';

create temp table r as
select * from public.resumo_carteira('2026-12-03') where regiao_id = '00000000-0000-0000-0000-00000000a001';

select is((select carteira from r), 5, 'carteira conta todos os clientes');
select is((select ativos from r), 2, 'ativos com compra');
select is((select em_risco from r), 1, 'em risco');
select is((select inativos from r), 1, 'inativos');
select is((select sem_compra from r), 1, 'sem compra = sem classificação');
select is((select base_atual from r), 3, 'base da retenção: quem comprou na safra anterior');
select is((select retidos_atual from r), 1, 'retidos: comprou na anterior e na atual');
select is((select base_fechado from r), 1, 'base da safra fechada');
select is((select retidos_fechado from r), 1, 'retidos da safra fechada');
select is((select receita_em_risco from r), 1500.00::numeric, 'receita em risco = compras de 24 meses ÷ 2 dos em risco e inativos');
select is((select em_risco_sem_tarefa from r), 1, 'em risco sem tarefa aberta');
select is((select tarefas_atrasadas from r), 1, 'tarefa vencida conta como atrasada');
select is((select pendencia_mais_antiga from r), '2026-12-01'::date, 'pendência mais antiga');

create temp table e as select * from public.evolucao_carteira(3, '00000000-0000-0000-0000-00000000a001', '2026-12-03');
select is((select array_agg(mes order by mes) from e), array['2026-10-31', '2026-11-30', '2026-12-03']::date[],
  'evolução: fim de cada mês, o atual até a referência');
select is((select row(clientes, em_risco, inativos)::text from e where mes = '2026-12-03'), '(4,1,2)',
  'evolução recalcula a situação pelas compras');

-- ===== RLS vale dentro das funções =====
create temp table ids as select email, id from public.usuarios;
grant select on ids to authenticated;
set local role authenticated;
select null from set_config('request.jwt.claims',
  json_build_object('sub', (select id from ids where email = 'joao.exemplo@example.com'), 'role', 'authenticated')::text, true);
select ok((select count(*) from public.resumo_carteira()) > 0, 'vendedor enxerga a carteira dele');
select is((select count(*) from public.resumo_carteira() where vendedor_id is distinct from (select id from ids where email = 'joao.exemplo@example.com')),
  0::bigint, 'vendedor só vê a própria carteira');
select null from set_config('request.jwt.claims',
  json_build_object('sub', (select id from ids where email = 'tiago.ficticio.chefe@example.com'), 'role', 'authenticated')::text, true);
select is((select count(distinct regiao_id) from public.resumo_carteira()), 1::bigint, 'chefe só vê a própria região');
reset role;

set local role anon;
select throws_ok($$select * from public.resumo_carteira()$$, '42501', null, 'anônimo não executa');
reset role;

select * from finish();
rollback;

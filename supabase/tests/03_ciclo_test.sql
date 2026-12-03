-- ciclo_dias de 10 clientes do seed confere com um cálculo feito de outro jeito:
-- média dos intervalos entre datas de compra consecutivas (window function), mínimo 30, 90 se só 1 data.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create temp view esperado as
with datas as (
  select distinct cliente_id, data from public.compras
), intervalos as (
  select cliente_id, data - lag(data) over (partition by cliente_id order by data) as gap from datas
)
select c.codigo_erp, c.ciclo_dias as calculado,
  (select case when count(i.gap) = 0 then 90 else greatest(30, round(avg(i.gap))::int) end
     from intervalos i where i.cliente_id = c.id) as manual,
  (select max(d.data) from datas d where d.cliente_id = c.id) as ultima_manual,
  c.ultima_compra
from public.clientes c;

select is(calculado, manual, 'ciclo_dias de ' || codigo_erp || ' confere (' || manual || ' dias)')
from esperado
where codigo_erp in ('C00002', 'C00010', 'C00027', 'C00051', 'C00064', 'C00088', 'C00101', 'C00133', 'C00150', 'C00177')
order by codigo_erp;

select is((select count(*) from esperado where calculado <> manual or ultima_compra <> ultima_manual), 0::bigint,
  'todos os clientes do seed: ciclo_dias e ultima_compra conferem');

select * from finish();
rollback;

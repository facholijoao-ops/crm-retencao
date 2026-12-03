-- 05 · Row Level Security
-- vendedor: só clientes com vendedor_id = ele, e compras/contatos/tarefas desses clientes
-- chefe:    tudo da própria região; pode reatribuir vendedor dentro da região (trava na migration 06)
-- gerencia: lê e edita tudo; única que importa, edita regras e cadastra usuários
-- compras, contatos e tarefas herdam a visibilidade do cliente: o EXISTS em clientes já passa pela RLS de clientes.

alter table public.regioes enable row level security;
alter table public.usuarios enable row level security;
alter table public.clientes enable row level security;
alter table public.compras enable row level security;
alter table public.contatos enable row level security;
alter table public.tarefas enable row level security;
alter table public.regras_regua enable row level security;

-- anon não acessa nada
revoke all on all tables in schema public from anon;

-- ---------- regioes ----------
create policy regioes_select on public.regioes
  for select to authenticated
  using ((select public.meu_perfil()) is not null);

create policy regioes_gerencia_insert on public.regioes
  for insert to authenticated
  with check ((select public.meu_perfil()) = 'gerencia');

create policy regioes_gerencia_update on public.regioes
  for update to authenticated
  using ((select public.meu_perfil()) = 'gerencia')
  with check ((select public.meu_perfil()) = 'gerencia');

create policy regioes_gerencia_delete on public.regioes
  for delete to authenticated
  using ((select public.meu_perfil()) = 'gerencia');

-- ---------- usuarios ----------
create policy usuarios_select on public.usuarios
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select public.meu_perfil()) = 'gerencia'
    or ((select public.meu_perfil()) = 'chefe' and regiao_id = (select public.minha_regiao()))
  );

create policy usuarios_gerencia_insert on public.usuarios
  for insert to authenticated
  with check ((select public.meu_perfil()) = 'gerencia');

create policy usuarios_gerencia_update on public.usuarios
  for update to authenticated
  using ((select public.meu_perfil()) = 'gerencia')
  with check ((select public.meu_perfil()) = 'gerencia');

create policy usuarios_gerencia_delete on public.usuarios
  for delete to authenticated
  using ((select public.meu_perfil()) = 'gerencia');

-- ---------- clientes ----------
create policy clientes_select on public.clientes
  for select to authenticated
  using (
    (select public.meu_perfil()) = 'gerencia'
    or ((select public.meu_perfil()) = 'chefe' and regiao_id = (select public.minha_regiao()))
    or ((select public.meu_perfil()) = 'vendedor' and vendedor_id = (select auth.uid()))
  );

create policy clientes_update on public.clientes
  for update to authenticated
  using (
    (select public.meu_perfil()) = 'gerencia'
    or ((select public.meu_perfil()) = 'chefe' and regiao_id = (select public.minha_regiao()))
    or ((select public.meu_perfil()) = 'vendedor' and vendedor_id = (select auth.uid()))
  )
  with check (
    (select public.meu_perfil()) = 'gerencia'
    or ((select public.meu_perfil()) = 'chefe' and regiao_id = (select public.minha_regiao()))
    or ((select public.meu_perfil()) = 'vendedor' and vendedor_id = (select auth.uid()))
  );

create policy clientes_gerencia_insert on public.clientes
  for insert to authenticated
  with check ((select public.meu_perfil()) = 'gerencia');

create policy clientes_gerencia_delete on public.clientes
  for delete to authenticated
  using ((select public.meu_perfil()) = 'gerencia');

-- ---------- compras (só leitura fora da gerência; entram pela importação) ----------
create policy compras_select on public.compras
  for select to authenticated
  using (exists (select 1 from public.clientes c where c.id = compras.cliente_id));

create policy compras_gerencia_all on public.compras
  for all to authenticated
  using ((select public.meu_perfil()) = 'gerencia')
  with check ((select public.meu_perfil()) = 'gerencia');

-- ---------- contatos ----------
create policy contatos_select on public.contatos
  for select to authenticated
  using (exists (select 1 from public.clientes c where c.id = contatos.cliente_id));

-- cada um registra contato em nome próprio, para cliente que enxerga
create policy contatos_insert on public.contatos
  for insert to authenticated
  with check (
    usuario_id = (select auth.uid())
    and exists (select 1 from public.clientes c where c.id = contatos.cliente_id)
  );

create policy contatos_gerencia_update on public.contatos
  for update to authenticated
  using ((select public.meu_perfil()) = 'gerencia')
  with check ((select public.meu_perfil()) = 'gerencia');

create policy contatos_gerencia_delete on public.contatos
  for delete to authenticated
  using ((select public.meu_perfil()) = 'gerencia');

-- ---------- tarefas ----------
create policy tarefas_select on public.tarefas
  for select to authenticated
  using (
    responsavel_id = (select auth.uid())
    or exists (select 1 from public.clientes c where c.id = tarefas.cliente_id)
  );

-- tarefa manual: para cliente visível; vendedor só cria para si mesmo
create policy tarefas_insert on public.tarefas
  for insert to authenticated
  with check (
    (select public.meu_perfil()) = 'gerencia'
    or (
      origem = 'manual'
      and exists (select 1 from public.clientes c where c.id = tarefas.cliente_id)
      and ((select public.meu_perfil()) = 'chefe' or responsavel_id = (select auth.uid()))
    )
  );

create policy tarefas_update on public.tarefas
  for update to authenticated
  using (
    (select public.meu_perfil()) = 'gerencia'
    or responsavel_id = (select auth.uid())
    or ((select public.meu_perfil()) = 'chefe' and exists (select 1 from public.clientes c where c.id = tarefas.cliente_id))
  )
  with check (
    (select public.meu_perfil()) = 'gerencia'
    or responsavel_id = (select auth.uid())
    or ((select public.meu_perfil()) = 'chefe' and exists (select 1 from public.clientes c where c.id = tarefas.cliente_id))
  );

create policy tarefas_gerencia_delete on public.tarefas
  for delete to authenticated
  using ((select public.meu_perfil()) = 'gerencia');

-- ---------- regras_regua ----------
create policy regras_select on public.regras_regua
  for select to authenticated
  using ((select public.meu_perfil()) is not null);

create policy regras_gerencia_update on public.regras_regua
  for update to authenticated
  using ((select public.meu_perfil()) = 'gerencia')
  with check ((select public.meu_perfil()) = 'gerencia');

-- tabelas e funções criadas depois também não ficam abertas para anon
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from anon, public;

-- 09 · Permissões de tabela explícitas
-- Projetos Supabase novos não dão mais SELECT/INSERT/UPDATE/DELETE automáticos para
-- authenticated e service_role nas tabelas do schema public. Sem isso o app recebe
-- "permission denied". Quem pode ver/alterar CADA LINHA continua decidido pela RLS (migration 05)
-- e pelas travas de coluna (migration 06); anon segue sem acesso nenhum.
grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on
  public.regioes, public.usuarios, public.clientes, public.compras, public.contatos, public.tarefas
  to authenticated;
grant select, update on public.regras_regua to authenticated;

grant select, insert, update, delete on all tables in schema public to service_role;

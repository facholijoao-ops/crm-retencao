-- 04 · Funções de acesso usadas nas policies
-- security definer para ler public.usuarios sem cair na própria RLS (evita recursão).
-- Usuário inativo não tem perfil: perde o acesso sem precisar apagar a conta.

create or replace function public.meu_perfil()
returns public.perfil
language sql
stable
security definer
set search_path = ''
as $$
  select u.perfil
  from public.usuarios u
  where u.id = (select auth.uid()) and u.ativo
$$;

create or replace function public.minha_regiao()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.regiao_id
  from public.usuarios u
  where u.id = (select auth.uid()) and u.ativo
$$;

revoke execute on function public.meu_perfil() from public, anon;
revoke execute on function public.minha_regiao() from public, anon;
grant execute on function public.meu_perfil() to authenticated, service_role;
grant execute on function public.minha_regiao() to authenticated, service_role;

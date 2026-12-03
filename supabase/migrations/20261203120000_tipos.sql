-- 01 · Tipos (enums) do modelo de dados
create type public.perfil as enum ('vendedor', 'chefe', 'gerencia');
create type public.status_cliente as enum ('ativo', 'em_risco', 'inativo');
create type public.tipo_contato as enum ('ligacao', 'visita', 'whatsapp');
create type public.nivel_tarefa as enum ('vendedor', 'chefe', 'gerencia');
create type public.status_tarefa as enum ('aberta', 'concluida', 'escalada');

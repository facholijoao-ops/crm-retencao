-- 03 · Índices
create index clientes_vendedor_idx on public.clientes (vendedor_id);
create index clientes_regiao_idx on public.clientes (regiao_id);
create index clientes_status_idx on public.clientes (status);
create index compras_cliente_data_idx on public.compras (cliente_id, data desc);
create index contatos_cliente_data_idx on public.contatos (cliente_id, data desc);
create index contatos_usuario_idx on public.contatos (usuario_id);
create index tarefas_cliente_idx on public.tarefas (cliente_id);
create index tarefas_responsavel_status_idx on public.tarefas (responsavel_id, status, prazo);
create index usuarios_regiao_idx on public.usuarios (regiao_id);
create index regioes_chefe_idx on public.regioes (chefe_id);
create index regioes_gerente_idx on public.regioes (gerente_id);

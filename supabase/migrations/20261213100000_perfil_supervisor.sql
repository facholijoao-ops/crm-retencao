-- Hierarquia de vendas: gerente regional > supervisor > representante > cliente.
-- Os nomes internos continuam: 'vendedor' = representante, 'chefe' = gerente regional,
-- 'gerencia' = administração. Entra o nível 'supervisor' (equipe de representantes).
-- (valor novo de enum fica numa migration só dele: não pode ser usado na mesma transação)
alter type public.perfil add value if not exists 'supervisor' before 'chefe';
alter type public.nivel_tarefa add value if not exists 'supervisor' before 'chefe';

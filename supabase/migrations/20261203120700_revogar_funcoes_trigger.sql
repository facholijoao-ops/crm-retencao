-- 08 · Funções de trigger não são chamadas pela API
-- O Supabase expõe funções do schema public em /rest/v1/rpc. As de trigger só rodam pelo trigger
-- (disparar um trigger não exige EXECUTE), então ninguém precisa de permissão para chamá-las.
revoke execute on function public.travar_colunas_cliente() from public, anon, authenticated;
revoke execute on function public.tocar_atualizado_em() from public, anon, authenticated;
-- auxiliares da importação: só usadas dentro de importar_erp()
revoke execute on function public.ler_data_br(text) from public, anon;
revoke execute on function public.ler_valor_br(jsonb) from public, anon;

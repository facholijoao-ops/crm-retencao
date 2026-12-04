-- WhatsApp: conversa pelo telefone, histórico, contato automático, transferência e sugestões da régua.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.logar(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from public.usuarios where email = p_email), 'role', 'authenticated')::text, true);
end $$;

insert into public.clientes (codigo_erp, nome, regiao_id, vendedor_id, telefone)
select 'WA-1', 'Zap Um', u.regiao_id, u.id, '64999887766' from public.usuarios u where u.email = 'joao.exemplo@example.com';
insert into public.tarefas (cliente_id, responsavel_id, nivel, prazo, origem)
select c.id, c.vendedor_id, 'vendedor', current_date + 3, 'manual' from public.clientes c where c.codigo_erp = 'WA-1';
create temp table ids as
select (select id from public.clientes where codigo_erp = 'WA-1') as cli,
       (select id from public.usuarios where email = 'joao.exemplo@example.com') as joao,
       (select id from public.usuarios where email = 'tiago.ficticio.chefe@example.com') as chefe,
       (select id from public.usuarios where email = 'bruno.ficticio@example.com') as bruno;
grant select on ids to authenticated;

-- ---------- chave do telefone ----------
select is(public.chave_telefone('5564999887766'), '6499887766', 'com 55 e o 9');
select is(public.chave_telefone('556499887766'), '6499887766', 'WhatsApp sem o 9 casa igual');
select is(public.chave_telefone('(64) 9 9988-7766'), '6499887766', 'telefone digitado com máscara');
select is(public.chave_telefone('123'), null, 'curto demais não casa');

-- ---------- entrada pelo webhook (service role) ----------
select ok(public.whatsapp_registrar_entrada('556499887766', 'wamid.1', 'Bom dia, preciso de semente', 'texto', 'Zé') is not null,
  'mensagem recebida é gravada');
select is((select cliente_id from public.conversas where telefone = '556499887766'), (select cli from ids),
  'conversa ligada ao cliente pelo telefone');
select is((select responsavel_id from public.conversas where telefone = '556499887766'), (select joao from ids),
  'responsável = vendedor do cliente');
select is(public.whatsapp_registrar_entrada('556499887766', 'wamid.1', 'Bom dia, preciso de semente'), null,
  'aviso repetido da Meta não duplica');
select is((select count(*)::int from public.contatos where cliente_id = (select cli from ids)), 0,
  'mensagem espontânea do cliente ainda não é contato');
select ok(public.whatsapp_registrar_entrada('5511988887777', 'wamid.2', 'Quem é?') is not null, 'número desconhecido também entra');
select is((select cliente_id from public.conversas where telefone = '5511988887777'), null, 'sem cliente, sem responsável');

-- ---------- vendedor responde pelo CRM ----------
create temp table conv as select id from public.conversas where telefone = '556499887766';
grant select on conv to authenticated;
select tests.logar('joao.exemplo@example.com');
set local role authenticated;
select is((select count(*)::int from public.conversas), 1, 'vendedor vê só a conversa do seu cliente');
select lives_ok(
  $$insert into public.mensagens (conversa_id, direcao, texto, autor_id) select (select id from conv), 'saida', 'Bom dia! Já te mando', joao from ids$$,
  'vendedor grava a resposta');
select lives_ok(
  $$update public.mensagens set status = 'enviada', wa_id = 'wamid.3' where texto = 'Bom dia! Já te mando'$$,
  'servidor completa o envio');
select throws_ok($$update public.mensagens set texto = 'outra coisa' where wa_id = 'wamid.3'$$, '42501', null, 'histórico não muda');
select throws_ok(
  $$insert into public.mensagens (conversa_id, direcao, texto, autor_id, status) select (select id from conv), 'entrada', 'falso', joao, 'recebida' from ids$$,
  '42501', null, 'vendedor não forja mensagem do cliente');

select lives_ok(
  $$insert into public.conversas (telefone, cliente_id, responsavel_id)
    select '5564911112222', c.id, c.vendedor_id from public.clientes c
    where c.vendedor_id = (select joao from ids) and c.id <> (select cli from ids) limit 1 returning id$$,
  'vendedor abre conversa com cliente da carteira (insert com returning)');

-- transferência para o chefe
select lives_ok($$update public.conversas set responsavel_id = (select chefe from ids) where id = (select id from conv)$$,
  'vendedor transfere para o chefe');
select ok((select texto from public.mensagens where conversa_id = (select id from conv) and direcao = 'nota') ~ 'transferida',
  'transferência fica no histórico');
reset role;

-- cliente responde depois da nossa mensagem: vira contato e conclui a tarefa
select ok(public.whatsapp_registrar_entrada('556499887766', 'wamid.4', 'Pode mandar') is not null, 'resposta do cliente');
select is((select tipo::text || '/' || resultado from public.contatos where cliente_id = (select cli from ids)),
  'whatsapp/conversou', 'resposta vira contato de WhatsApp');
select is((select count(*)::int from public.tarefas where cliente_id = (select cli from ids) and status = 'aberta'), 0,
  'e conclui a tarefa');

-- ---------- sugestão da régua ----------
update public.modelos_whatsapp set ativo = true where nome = 'lembrete_recompra';
insert into public.tarefas (cliente_id, responsavel_id, nivel, prazo, origem)
select cli, joao, 'vendedor', current_date + 3, 'regua' from ids;
select is((select count(*)::int from public.envios_sugeridos where cliente_id = (select cli from ids) and status = 'pendente'), 1,
  'tarefa da régua gera sugestão de WhatsApp para o vendedor aprovar');

select * from finish();
rollback;

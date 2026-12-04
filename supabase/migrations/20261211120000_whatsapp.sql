-- Fase 8 · WhatsApp pela API oficial da Meta (Cloud API)
-- conversas             uma por número de WhatsApp, ligada ao cliente (pelo telefone) e a um responsável
-- mensagens             histórico de tudo o que entrou e saiu (e notas do sistema, como transferências)
-- modelos_whatsapp      modelos aprovados na Meta (lembrete de recompra, oferta de safra, pós-venda)
-- envios_sugeridos      a régua sugere a mensagem; só sai depois que o vendedor aprova
-- O envio e o recebimento passam pelo servidor do CRM (chaves só em variáveis de ambiente).
-- Resposta do cliente a uma mensagem nossa vira contato "whatsapp / conversou" (conclui as tarefas).

-- ---------- telefone: chave para casar o número do WhatsApp com o cadastro ----------
-- O WhatsApp manda 55 + DDD + número, às vezes sem o 9 do celular. Chave = DDD + últimos 8 dígitos.
create or replace function public.chave_telefone(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when d is null or length(d) < 10 then null
    else left(d, 2) || right(d, 8)
  end
  from (
    select case
      when length(x) >= 12 and left(x, 2) = '55' then substr(x, 3)
      when length(x) >= 11 and left(x, 1) = '0' then substr(x, 2)
      else x
    end as d
    from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as x) a
  ) b
$$;

create index clientes_chave_telefone_idx on public.clientes (public.chave_telefone(telefone));

-- ---------- tabelas ----------
create table public.modelos_whatsapp (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (nome ~ '^[a-z0-9_]{1,250}$'),
  idioma text not null default 'pt_BR',
  categoria text not null default 'utility' check (categoria in ('utility', 'marketing')),
  finalidade text not null default 'outro' check (finalidade in ('recompra', 'oferta_safra', 'pos_venda', 'outro')),
  rotulo text not null check (length(rotulo) between 1 and 80),
  corpo text not null check (length(corpo) between 1 and 1024),
  -- o que entra em cada {{n}} do corpo, na ordem
  variaveis text[] not null default '{}'
    check (variaveis <@ array['cliente_nome', 'vendedor_nome', 'cultura', 'empresa_nome']::text[]),
  ativo boolean not null default false,
  atualizado_em timestamptz not null default now()
);

create table public.conversas (
  id uuid primary key default gen_random_uuid(),
  telefone text not null unique check (telefone ~ '^\d{10,15}$'),
  cliente_id uuid references public.clientes (id) on delete set null,
  responsavel_id uuid references public.usuarios (id),
  nome_contato text,
  status text not null default 'aberta' check (status in ('aberta', 'encerrada')),
  nao_lidas int not null default 0 check (nao_lidas >= 0),
  ultima_mensagem_em timestamptz,
  -- última mensagem do cliente: abre a janela de 24 h para texto livre
  ultima_entrada_em timestamptz,
  criada_em timestamptz not null default now()
);
create index conversas_cliente_idx on public.conversas (cliente_id);
create index conversas_responsavel_idx on public.conversas (responsavel_id, ultima_mensagem_em desc);

create table public.mensagens (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.conversas (id) on delete cascade,
  direcao text not null check (direcao in ('entrada', 'saida', 'nota')),
  tipo text not null default 'texto' check (tipo in ('texto', 'modelo', 'midia', 'outro', 'nota')),
  texto text check (length(texto) <= 4096),
  modelo_id uuid references public.modelos_whatsapp (id) on delete set null,
  autor_id uuid references public.usuarios (id),
  wa_id text unique,
  status text not null default 'pendente'
    check (status in ('pendente', 'enviada', 'entregue', 'lida', 'falhou', 'recebida')),
  erro text,
  criada_em timestamptz not null default now()
);
create index mensagens_conversa_idx on public.mensagens (conversa_id, criada_em);

create table public.envios_sugeridos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  tarefa_id uuid references public.tarefas (id) on delete set null,
  modelo_id uuid not null references public.modelos_whatsapp (id) on delete cascade,
  responsavel_id uuid not null references public.usuarios (id),
  motivo text,
  status text not null default 'pendente' check (status in ('pendente', 'enviado', 'descartado', 'falhou')),
  decidido_por uuid references public.usuarios (id),
  decidido_em timestamptz,
  mensagem_id uuid references public.mensagens (id) on delete set null,
  criado_em timestamptz not null default now()
);
create unique index envios_sugeridos_tarefa_idx on public.envios_sugeridos (tarefa_id) where tarefa_id is not null;
create index envios_sugeridos_resp_idx on public.envios_sugeridos (responsavel_id, status);

-- modelos de exemplo: ficam desligados até a gerência criar o mesmo modelo na Meta e ele ser aprovado
insert into public.modelos_whatsapp (nome, categoria, finalidade, rotulo, corpo, variaveis) values
  ('lembrete_recompra', 'utility', 'recompra', 'Lembrete de recompra',
   'Olá, {{1}}! Aqui é {{2}}. Faz um tempo que não conversamos sobre o seu próximo pedido. Posso ajudar com alguma reposição?',
   array['cliente_nome', 'vendedor_nome']),
  ('oferta_safra', 'marketing', 'oferta_safra', 'Oferta de safra',
   'Olá, {{1}}! A janela de compra para {{2}} está chegando. Separei condições especiais para a sua safra. Quer que eu mande a proposta?',
   array['cliente_nome', 'cultura']),
  ('pos_venda', 'utility', 'pos_venda', 'Pós-venda',
   'Olá, {{1}}! Aqui é {{2}}. Queria saber se chegou tudo certo no seu último pedido e se precisa de alguma orientação.',
   array['cliente_nome', 'vendedor_nome']);

-- ---------- quem pode ser responsável pela conversa ----------
-- vendedor da região do cliente, o chefe/gerente da região, ou a gerência
create or replace function public.pode_responder_cliente(p_usuario uuid, p_cliente uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.usuarios u
    left join public.clientes c on c.id = p_cliente
    where u.id = p_usuario and u.ativo
      and (u.perfil = 'gerencia' or (c.id is not null and u.regiao_id = c.regiao_id))
  )
$$;
revoke execute on function public.pode_responder_cliente(uuid, uuid) from public, anon;
grant execute on function public.pode_responder_cliente(uuid, uuid) to authenticated, service_role;

create or replace function public.validar_conversa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.responsavel_id is not null
     and (tg_op = 'INSERT' or new.responsavel_id is distinct from old.responsavel_id or new.cliente_id is distinct from old.cliente_id)
     and not public.pode_responder_cliente(new.responsavel_id, new.cliente_id) then
    raise exception 'O responsável precisa ser da região do cliente (ou da gerência)' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and (select auth.uid()) is not null and public.meu_perfil() is distinct from 'gerencia'
     and (new.telefone is distinct from old.telefone or new.cliente_id is distinct from old.cliente_id) then
    raise exception 'Só a gerência liga a conversa a outro cliente' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- mensagem gravada não muda: o servidor só completa o resultado do envio (status, id da Meta, erro)
create or replace function public.travar_mensagem()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new; -- service role (webhook)
  end if;
  if old.status <> 'pendente'
     or new.texto is distinct from old.texto or new.conversa_id is distinct from old.conversa_id
     or new.direcao is distinct from old.direcao or new.autor_id is distinct from old.autor_id
     or new.modelo_id is distinct from old.modelo_id or new.criada_em is distinct from old.criada_em
     or new.tipo is distinct from old.tipo then
    raise exception 'O histórico de mensagens não pode ser alterado' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.travar_mensagem() from public, anon, authenticated;
create trigger mensagens_travar
  before update on public.mensagens
  for each row execute function public.travar_mensagem();
create or replace function public.anotar_transferencia()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_de text;
  v_para text;
begin
  select nome into v_de from public.usuarios where id = old.responsavel_id;
  select nome into v_para from public.usuarios where id = new.responsavel_id;
  insert into public.mensagens (conversa_id, direcao, tipo, texto, autor_id, status)
  values (new.id, 'nota', 'nota',
          format('Conversa transferida de %s para %s', coalesce(v_de, 'ninguém'), coalesce(v_para, 'ninguém')),
          (select auth.uid()), 'recebida');
  return null;
end;
$$;
create trigger conversas_validar
  before insert or update on public.conversas
  for each row execute function public.validar_conversa();
create trigger conversas_transferencia
  after update of responsavel_id on public.conversas
  for each row when (new.responsavel_id is distinct from old.responsavel_id)
  execute function public.anotar_transferencia();

-- ---------- recebimento (chamado pelo webhook do servidor, com a service role) ----------
create or replace function public.whatsapp_registrar_entrada(
  p_telefone text, p_wa_id text, p_texto text, p_tipo text default 'texto',
  p_nome text default null, p_quando timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tel text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  v_quando timestamptz := least(coalesce(p_quando, now()), now());
  v_conversa public.conversas;
  v_cliente record;
  v_resp uuid;
  v_msg uuid;
begin
  if v_tel !~ '^\d{10,15}$' then
    raise exception 'telefone inválido: %', p_telefone using errcode = '22023';
  end if;
  if p_wa_id is not null and exists (select 1 from public.mensagens where wa_id = p_wa_id) then
    return null; -- a Meta pode reenviar o mesmo aviso
  end if;

  select * into v_conversa from public.conversas where telefone = v_tel;
  if v_conversa.id is null then
    -- número novo: procura o cliente pelo telefone (se houver mais de um, o de compra mais recente)
    select c.id, c.vendedor_id, c.regiao_id into v_cliente
    from public.clientes c
    where public.chave_telefone(c.telefone) = public.chave_telefone(v_tel)
    order by c.ultima_compra desc nulls last
    limit 1;
    if v_cliente.id is not null then
      v_resp := coalesce(v_cliente.vendedor_id, (select chefe_id from public.regioes where id = v_cliente.regiao_id));
    end if;
    insert into public.conversas (telefone, cliente_id, responsavel_id, nome_contato)
    values (v_tel, v_cliente.id, v_resp, nullif(btrim(p_nome), ''))
    returning * into v_conversa;
  end if;

  insert into public.mensagens (conversa_id, direcao, tipo, texto, wa_id, status, criada_em)
  values (v_conversa.id, 'entrada',
          case when p_tipo in ('texto', 'midia', 'outro') then p_tipo else 'outro' end,
          left(p_texto, 4096), p_wa_id, 'recebida', v_quando)
  returning id into v_msg;

  update public.conversas
  set nao_lidas = nao_lidas + 1,
      ultima_mensagem_em = greatest(coalesce(ultima_mensagem_em, v_quando), v_quando),
      ultima_entrada_em = greatest(coalesce(ultima_entrada_em, v_quando), v_quando),
      status = 'aberta',
      nome_contato = coalesce(nome_contato, nullif(btrim(p_nome), ''))
  where id = v_conversa.id;

  -- o cliente respondeu a uma mensagem nossa dos últimos 7 dias: conta como contato (uma vez por dia)
  if v_conversa.cliente_id is not null and v_conversa.responsavel_id is not null
     and exists (select 1 from public.mensagens m
                 where m.conversa_id = v_conversa.id and m.direcao = 'saida' and m.status <> 'falhou'
                   and m.criada_em >= v_quando - interval '7 days')
     and not exists (select 1 from public.contatos ct
                     where ct.cliente_id = v_conversa.cliente_id and ct.tipo = 'whatsapp'
                       and (ct.data at time zone 'America/Sao_Paulo')::date = (v_quando at time zone 'America/Sao_Paulo')::date)
  then
    insert into public.contatos (cliente_id, usuario_id, tipo, data, resultado, observacao)
    values (v_conversa.cliente_id, v_conversa.responsavel_id, 'whatsapp', v_quando, 'conversou',
            'Cliente respondeu no WhatsApp: ' || left(coalesce(p_texto, '(mídia)'), 200));
  end if;
  return v_msg;
end;
$$;

-- status do envio (enviada → entregue → lida, ou falhou); nunca volta para trás
create or replace function public.whatsapp_atualizar_status(p_wa_id text, p_status text, p_erro text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.mensagens m
  set status = p_status, erro = coalesce(left(p_erro, 500), m.erro)
  where m.wa_id = p_wa_id
    and p_status in ('enviada', 'entregue', 'lida', 'falhou')
    and (p_status = 'falhou'
         or array_position(array['pendente', 'enviada', 'entregue', 'lida'], p_status)
            > coalesce(array_position(array['pendente', 'enviada', 'entregue', 'lida'], m.status), 0))
$$;

revoke execute on function public.whatsapp_registrar_entrada(text, text, text, text, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.whatsapp_atualizar_status(text, text, text) from public, anon, authenticated;
grant execute on function public.whatsapp_registrar_entrada(text, text, text, text, text, timestamptz) to service_role;
grant execute on function public.whatsapp_atualizar_status(text, text, text) to service_role;
revoke execute on function public.validar_conversa() from public, anon, authenticated;
revoke execute on function public.anotar_transferencia() from public, anon, authenticated;

-- ---------- a régua sugere a mensagem (o vendedor aprova antes de sair) ----------
create or replace function public.sugerir_whatsapp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_modelo uuid;
begin
  if new.nivel <> 'vendedor' or new.origem not in ('regua', 'janela') then
    return null;
  end if;
  if not exists (select 1 from public.clientes c where c.id = new.cliente_id and public.chave_telefone(c.telefone) is not null) then
    return null;
  end if;
  select m.id into v_modelo from public.modelos_whatsapp m
  where m.ativo and m.finalidade = case when new.origem = 'janela' then 'oferta_safra' else 'recompra' end
  order by m.atualizado_em desc limit 1;
  if v_modelo is null then
    return null;
  end if;
  insert into public.envios_sugeridos (cliente_id, tarefa_id, modelo_id, responsavel_id, motivo)
  values (new.cliente_id, new.id, v_modelo, new.responsavel_id, new.motivo)
  on conflict do nothing;
  return null;
end;
$$;
revoke execute on function public.sugerir_whatsapp() from public, anon, authenticated;

create trigger tarefas_sugerir_whatsapp
  after insert on public.tarefas
  for each row execute function public.sugerir_whatsapp();

-- tarefa concluída (alguém falou com o cliente) ou escalada: a sugestão pendente perde o sentido
create or replace function public.descartar_sugestao_tarefa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.envios_sugeridos
  set status = 'descartado', decidido_em = now()
  where tarefa_id = new.id and status = 'pendente';
  return null;
end;
$$;
revoke execute on function public.descartar_sugestao_tarefa() from public, anon, authenticated;

create trigger tarefas_descartar_sugestao
  after update of status on public.tarefas
  for each row when (new.status <> 'aberta' and old.status = 'aberta')
  execute function public.descartar_sugestao_tarefa();

-- ---------- RLS ----------
alter table public.modelos_whatsapp enable row level security;
alter table public.conversas enable row level security;
alter table public.mensagens enable row level security;
alter table public.envios_sugeridos enable row level security;

create policy modelos_select on public.modelos_whatsapp for select to authenticated
  using ((select public.meu_perfil()) is not null);
create policy modelos_gerencia on public.modelos_whatsapp for all to authenticated
  using ((select public.meu_perfil()) = 'gerencia') with check ((select public.meu_perfil()) = 'gerencia');

-- conversa: o responsável, quem enxerga o cliente (vendedor, chefe da região, gerência);
-- número sem cliente no cadastro fica com a gerência
create or replace function public.vejo_conversa(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversas cv
    left join public.clientes c on c.id = cv.cliente_id
    where cv.id = p_id
      and (cv.responsavel_id = (select auth.uid())
           or public.meu_perfil() = 'gerencia'
           or (c.id is not null and public.meu_perfil() = 'chefe' and c.regiao_id = public.minha_regiao())
           or (c.id is not null and c.vendedor_id = (select auth.uid())))
  )
$$;
revoke execute on function public.vejo_conversa(uuid) from public, anon;
grant execute on function public.vejo_conversa(uuid) to authenticated, service_role;

-- (escrito por extenso, sem vejo_conversa: o insert ... returning precisa enxergar a linha nova)
create policy conversas_select on public.conversas for select to authenticated
  using (responsavel_id = (select auth.uid())
         or (select public.meu_perfil()) = 'gerencia'
         or (cliente_id is not null and exists (select 1 from public.clientes c where c.id = conversas.cliente_id)));
-- iniciar conversa com cliente que enxerga
create policy conversas_insert on public.conversas for insert to authenticated
  with check (cliente_id is not null and exists (select 1 from public.clientes c where c.id = conversas.cliente_id));
-- transferir, encerrar, marcar como lida: quem vê a conversa
create policy conversas_update on public.conversas for update to authenticated
  using (responsavel_id = (select auth.uid())
         or (select public.meu_perfil()) = 'gerencia'
         or (cliente_id is not null and exists (select 1 from public.clientes c where c.id = conversas.cliente_id)))
  with check ((select public.meu_perfil()) is not null);

create policy mensagens_select on public.mensagens for select to authenticated
  using (public.vejo_conversa(conversa_id));
-- o servidor grava a mensagem que sai em nome de quem está logado; entrada só pelo webhook
create policy mensagens_insert on public.mensagens for insert to authenticated
  with check (direcao = 'saida' and autor_id = (select auth.uid()) and status = 'pendente'
              and public.vejo_conversa(conversa_id));
create policy mensagens_update on public.mensagens for update to authenticated
  using (direcao = 'saida' and autor_id = (select auth.uid()) and public.vejo_conversa(conversa_id))
  with check (direcao = 'saida' and autor_id = (select auth.uid()));

create policy envios_select on public.envios_sugeridos for select to authenticated
  using (responsavel_id = (select auth.uid())
         or exists (select 1 from public.clientes c where c.id = envios_sugeridos.cliente_id
                    and (select public.meu_perfil()) in ('chefe', 'gerencia')));
create policy envios_update on public.envios_sugeridos for update to authenticated
  using (responsavel_id = (select auth.uid()) or (select public.meu_perfil()) = 'gerencia')
  with check (responsavel_id = (select auth.uid()) or (select public.meu_perfil()) = 'gerencia');

grant select on public.modelos_whatsapp to authenticated;
grant insert, update, delete on public.modelos_whatsapp to authenticated;
grant select, insert, update on public.conversas, public.mensagens to authenticated;
grant select, update on public.envios_sugeridos to authenticated;
grant all on public.modelos_whatsapp, public.conversas, public.mensagens, public.envios_sugeridos to service_role;

-- mensagem que sai sobe a conversa na lista
create or replace function public.tocar_conversa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversas
  set ultima_mensagem_em = greatest(coalesce(ultima_mensagem_em, new.criada_em), new.criada_em), status = 'aberta'
  where id = new.conversa_id;
  return null;
end;
$$;
revoke execute on function public.tocar_conversa() from public, anon, authenticated;
create trigger mensagens_tocar_conversa
  after insert on public.mensagens
  for each row when (new.direcao = 'saida')
  execute function public.tocar_conversa();

-- para quem dá para transferir: vendedores e chefe/gerente da região do cliente, e a gerência
-- (atual = quem está com a conversa agora)
-- (o vendedor não enxerga a lista de usuários pela RLS, então vem por aqui)
create or replace function public.destinos_transferencia(p_conversa uuid)
returns table (id uuid, nome text, perfil public.perfil, atual boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.nome, u.perfil, u.id = cv.responsavel_id
  from public.conversas cv
  left join public.clientes c on c.id = cv.cliente_id
  join public.usuarios u on (u.ativo and (u.perfil = 'gerencia' or (c.id is not null and u.regiao_id = c.regiao_id)))
    or u.id = cv.responsavel_id
  where cv.id = p_conversa and public.vejo_conversa(cv.id)
  order by case u.perfil when 'chefe' then 0 when 'vendedor' then 1 else 2 end, u.nome
$$;
revoke execute on function public.destinos_transferencia(uuid) from public, anon;
grant execute on function public.destinos_transferencia(uuid) to authenticated, service_role;

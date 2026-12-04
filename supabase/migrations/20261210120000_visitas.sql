-- Fase 7 · Visitas de campo, mapa e roteiro
-- clientes.latitude/longitude   localização da sede (importada, marcada na ficha ou pega no primeiro check-in)
-- visitas                       planejada → em andamento (check-in com GPS) → realizada (check-out com GPS)
--                               comercial ou técnica (praga, recomendação, produto indicado → vira oportunidade)
-- visita_fotos                  fotos reduzidas no celular (data URL), até 4 por visita
-- O id da visita e das fotos é gerado no celular: o registro feito sem internet sincroniza depois sem duplicar.
-- Visita realizada vira contato do tipo "visita" (conclui as tarefas abertas do cliente, como na régua).

-- ---------- localização do cliente ----------
alter table public.clientes
  add column latitude numeric(9, 6) check (latitude is null or latitude between -90 and 90),
  add column longitude numeric(9, 6) check (longitude is null or longitude between -180 and 180),
  add constraint clientes_lat_lng_juntas check ((latitude is null) = (longitude is null));

-- ---------- visitas ----------
create table public.visitas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  usuario_id uuid not null references public.usuarios (id),
  planejada_para date,
  tipo text not null default 'comercial' check (tipo in ('comercial', 'tecnica')),
  status text not null default 'planejada' check (status in ('planejada', 'em_andamento', 'realizada', 'cancelada')),
  checkin_em timestamptz,
  checkin_lat numeric(9, 6) check (checkin_lat is null or checkin_lat between -90 and 90),
  checkin_lng numeric(9, 6) check (checkin_lng is null or checkin_lng between -180 and 180),
  checkin_precisao_m int check (checkin_precisao_m is null or checkin_precisao_m >= 0),
  checkout_em timestamptz,
  checkout_lat numeric(9, 6) check (checkout_lat is null or checkout_lat between -90 and 90),
  checkout_lng numeric(9, 6) check (checkout_lng is null or checkout_lng between -180 and 180),
  anotacao text check (anotacao is null or length(anotacao) <= 4000),
  -- visita técnica / agronômica
  praga text check (praga is null or length(praga) <= 200),
  recomendacao text check (recomendacao is null or length(recomendacao) <= 2000),
  produto_id uuid references public.produtos (id) on delete set null,
  produto_texto text check (produto_texto is null or length(produto_texto) <= 200),
  oportunidade_id uuid references public.oportunidades (id) on delete set null,
  contato_id uuid references public.contatos (id) on delete set null,
  criada_em timestamptz not null default now(),
  atualizada_em timestamptz not null default now(),
  constraint visitas_checkout_depois check (checkout_em is null or (checkin_em is not null and checkout_em >= checkin_em))
);

create index visitas_usuario_data_idx on public.visitas (usuario_id, planejada_para);
create index visitas_cliente_idx on public.visitas (cliente_id, planejada_para desc);
create index visitas_checkin_idx on public.visitas (checkin_em) where checkin_em is not null;

create table public.visita_fotos (
  id uuid primary key default gen_random_uuid(),
  visita_id uuid not null references public.visitas (id) on delete cascade,
  imagem text not null check (imagem ~ '^data:image/(png|jpeg|webp);base64,' and length(imagem) <= 700000),
  criada_em timestamptz not null default now()
);
create index visita_fotos_visita_idx on public.visita_fotos (visita_id);

-- ---------- regras da visita ----------
create or replace function public.regras_visita()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_regiao uuid;
begin
  -- quem faz a visita: usuário ativo; vendedor só da região do cliente
  if tg_op = 'INSERT' or new.usuario_id is distinct from old.usuario_id or new.cliente_id is distinct from old.cliente_id then
    select c.regiao_id into v_regiao from public.clientes c where c.id = new.cliente_id;
    if not exists (
      select 1 from public.usuarios u
      where u.id = new.usuario_id and u.ativo and (u.perfil <> 'vendedor' or u.regiao_id = v_regiao)
    ) then
      raise exception 'Quem faz a visita precisa estar ativo e ser da região do cliente' using errcode = '23514';
    end if;
  end if;

  if tg_op = 'UPDATE' and old.status = 'realizada' and coalesce(current_setting('crm.interno', true), '') <> 'on'
     and (new.checkin_em is distinct from old.checkin_em or new.checkout_em is distinct from old.checkout_em
          or new.cliente_id is distinct from old.cliente_id or new.usuario_id is distinct from old.usuario_id) then
    raise exception 'Visita já realizada: horário, cliente e responsável não mudam mais' using errcode = '23514';
  end if;

  if new.checkin_em is not null and new.checkin_em > now() + interval '10 minutes' then
    raise exception 'O check-in não pode ser no futuro' using errcode = '23514';
  end if;

  -- status segue o check-in/check-out; sem eles, planejada ou cancelada
  if new.checkout_em is not null then
    new.status := 'realizada';
  elsif new.checkin_em is not null then
    new.status := 'em_andamento';
  elsif new.status not in ('planejada', 'cancelada') then
    new.status := 'planejada';
  end if;

  new.planejada_para := coalesce(new.planejada_para, (new.checkin_em at time zone 'America/Sao_Paulo')::date,
                                 (now() at time zone 'America/Sao_Paulo')::date);
  if new.tipo = 'comercial' then
    new.praga := null;
    new.recomendacao := null;
  end if;
  new.atualizada_em := now();
  return new;
end;
$$;

create trigger visitas_regras
  before insert or update on public.visitas
  for each row execute function public.regras_visita();

-- Visita realizada: vira contato (conclui as tarefas) e, se o cliente não tem localização, usa a do check-in.
create or replace function public.visita_realizada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contato uuid;
  v_obs text;
  v_interno text := coalesce(current_setting('crm.interno', true), '');
begin
  if new.status = 'realizada' and new.contato_id is null then
    v_obs := concat_ws(' · ',
      case when new.tipo = 'tecnica' then 'Visita técnica' end,
      case when new.praga is not null then 'Praga/problema: ' || new.praga end,
      case when new.recomendacao is not null then 'Recomendação: ' || new.recomendacao end,
      nullif(btrim(coalesce(new.anotacao, '')), ''));
    insert into public.contatos (cliente_id, usuario_id, tipo, data, resultado, observacao)
    values (new.cliente_id, new.usuario_id, 'visita', least(new.checkout_em, now()), 'conversou', nullif(v_obs, ''))
    returning id into v_contato;
    perform set_config('crm.interno', 'on', true);
    update public.visitas set contato_id = v_contato where id = new.id;
  end if;

  if new.checkin_lat is not null and new.checkin_lng is not null
     and (tg_op = 'INSERT' or old.checkin_lat is null)
     and (new.checkin_precisao_m is null or new.checkin_precisao_m <= 200) then
    perform set_config('crm.interno', 'on', true);
    update public.clientes
    set latitude = new.checkin_lat, longitude = new.checkin_lng
    where id = new.cliente_id and latitude is null;
  end if;
  perform set_config('crm.interno', v_interno, true);
  return null;
end;
$$;

create trigger visitas_realizada
  after insert or update on public.visitas
  for each row execute function public.visita_realizada();

create or replace function public.limitar_fotos_visita()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.visita_fotos f where f.visita_id = new.visita_id and f.id <> new.id) >= 4 then
    raise exception 'No máximo 4 fotos por visita' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger visita_fotos_limite
  before insert on public.visita_fotos
  for each row execute function public.limitar_fotos_visita();

revoke execute on function public.regras_visita() from public, anon, authenticated;
revoke execute on function public.visita_realizada() from public, anon, authenticated;
revoke execute on function public.limitar_fotos_visita() from public, anon, authenticated;

-- oportunidade aberta a partir de uma visita técnica
alter table public.oportunidades add column visita_id uuid references public.visitas (id) on delete set null;

-- ---------- RLS ----------
alter table public.visitas enable row level security;
alter table public.visita_fotos enable row level security;

-- vê: quem fez, ou quem enxerga o cliente (vendedor a carteira, chefe a região, gerência tudo)
create policy visitas_select on public.visitas for select to authenticated
  using (usuario_id = (select auth.uid())
         or exists (select 1 from public.clientes c where c.id = visitas.cliente_id));

-- cria: para cliente que enxerga; vendedor só em nome próprio, chefe e gerência planejam para a equipe
create policy visitas_insert on public.visitas for insert to authenticated
  with check (
    exists (select 1 from public.clientes c where c.id = visitas.cliente_id)
    and (usuario_id = (select auth.uid()) or (select public.meu_perfil()) in ('chefe', 'gerencia'))
  );

create policy visitas_update on public.visitas for update to authenticated
  using (usuario_id = (select auth.uid())
         or (select public.meu_perfil()) = 'gerencia'
         or ((select public.meu_perfil()) = 'chefe' and exists (select 1 from public.clientes c where c.id = visitas.cliente_id)))
  with check (exists (select 1 from public.clientes c where c.id = visitas.cliente_id)
              and (usuario_id = (select auth.uid()) or (select public.meu_perfil()) in ('chefe', 'gerencia')));

create policy visitas_delete on public.visitas for delete to authenticated
  using (status in ('planejada', 'cancelada')
         and (usuario_id = (select auth.uid()) or (select public.meu_perfil()) in ('chefe', 'gerencia'))
         and exists (select 1 from public.clientes c where c.id = visitas.cliente_id));

create or replace function public.posso_editar_visita(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.visitas v
    join public.clientes c on c.id = v.cliente_id
    where v.id = p_id
      and (v.usuario_id = (select auth.uid())
           or public.meu_perfil() = 'gerencia'
           or (public.meu_perfil() = 'chefe' and c.regiao_id = public.minha_regiao()))
  )
$$;
revoke execute on function public.posso_editar_visita(uuid) from public, anon;
grant execute on function public.posso_editar_visita(uuid) to authenticated, service_role;

create policy visita_fotos_select on public.visita_fotos for select to authenticated
  using (exists (select 1 from public.visitas v where v.id = visita_fotos.visita_id));
create policy visita_fotos_insert on public.visita_fotos for insert to authenticated
  with check (public.posso_editar_visita(visita_id));
create policy visita_fotos_delete on public.visita_fotos for delete to authenticated
  using (public.posso_editar_visita(visita_id));

grant select, insert, update, delete on public.visitas to authenticated;
grant select, insert, delete on public.visita_fotos to authenticated;
grant select, insert, update, delete on public.visitas, public.visita_fotos to service_role;

-- ---------- importação: a planilha de clientes pode trazer latitude/longitude da fazenda ----------
create or replace function public.importar_perfil_agro(p_linhas jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  v_linha int;
  v_codigo text;
  v_culturas text[];
  v_area numeric;
  v_cabecas numeric;
  v_lat numeric;
  v_lng numeric;
  v_n int := 0;
  v_erros jsonb := '[]'::jsonb;
begin
  if public.meu_perfil() is distinct from 'gerencia' then
    raise exception 'Só a gerência pode importar dados do ERP' using errcode = '42501';
  end if;
  perform set_config('crm.interno', 'on', true);

  for r in select * from jsonb_array_elements(coalesce(p_linhas, '[]'::jsonb)) loop
    v_linha := nullif(r ->> 'linha', '')::int;
    v_codigo := nullif(btrim(r ->> 'codigo_erp'), '');
    begin
      if v_codigo is null then raise exception 'codigo_erp vazio'; end if;
      v_culturas := case when nullif(btrim(r ->> 'culturas'), '') is null then null
                         else regexp_split_to_array(r ->> 'culturas', '\s*[;,/]\s*') end;
      v_area := case when nullif(btrim(r ->> 'area_ha'), '') is null then null
                     else public.ler_valor_br(r -> 'area_ha') end;
      if nullif(btrim(r ->> 'area_ha'), '') is not null and (v_area is null or v_area < 0) then
        raise exception 'area_ha "%" inválida', r ->> 'area_ha';
      end if;
      v_cabecas := case when nullif(btrim(r ->> 'cabecas'), '') is null then null
                        else public.ler_valor_br(r -> 'cabecas') end;
      if nullif(btrim(r ->> 'cabecas'), '') is not null and (v_cabecas is null or v_cabecas < 0 or v_cabecas <> trunc(v_cabecas)) then
        raise exception 'cabecas "%" inválida (número inteiro)', r ->> 'cabecas';
      end if;

      v_lat := case when nullif(btrim(r ->> 'latitude'), '') is null then null
                    else replace(btrim(r ->> 'latitude'), ',', '.')::numeric end;
      v_lng := case when nullif(btrim(r ->> 'longitude'), '') is null then null
                    else replace(btrim(r ->> 'longitude'), ',', '.')::numeric end;
      if (v_lat is null) <> (v_lng is null) then raise exception 'latitude e longitude vão juntas'; end if;
      if v_lat not between -90 and 90 or v_lng not between -180 and 180 then
        raise exception 'localização fora do mapa (%, %)', v_lat, v_lng;
      end if;

      update public.clientes c
      set culturas = coalesce(v_culturas, c.culturas),
          area_ha = coalesce(v_area, c.area_ha),
          cabecas = coalesce(v_cabecas::int, c.cabecas),
          latitude = coalesce(round(v_lat, 6), c.latitude),
          longitude = coalesce(round(v_lng, 6), c.longitude)
      where c.codigo_erp = v_codigo;
      if not found then raise exception 'cliente % não encontrado', v_codigo; end if;
      v_n := v_n + 1;
    exception when others then
      v_erros := v_erros || jsonb_build_object('aba', 'clientes', 'linha', v_linha, 'motivo', sqlerrm);
    end;
  end loop;

  return jsonb_build_object('perfis_atualizados', v_n, 'erros', v_erros);
end;
$$;

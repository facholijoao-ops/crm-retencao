-- Subconjunto do pgTAP com as funções usadas em supabase/tests (plan, ok, is, isnt, throws_ok,
-- lives_ok, results_eq, finish). Só para rodar os testes sem Docker; o CI usa o pgTAP real.
create extension if not exists pgcrypto;
create table if not exists public.__tap (n serial, ok boolean, descr text);
create table if not exists public.__tap_plan (n int);
create or replace function plan(int) returns text language sql as $$
  truncate public.__tap restart identity; truncate public.__tap_plan;
  insert into public.__tap_plan values ($1); select '1..' || $1 $$;
create or replace function ok(boolean, text default '') returns text language plpgsql as $$
declare v int; begin
  insert into public.__tap(ok, descr) values (coalesce($1,false), $2) returning n into v;
  return case when coalesce($1,false) then 'ok ' else 'not ok ' end || v || ' - ' || $2;
end $$;
create or replace function is(anyelement, anyelement, text default '') returns text language plpgsql as $$
declare r text; begin
  r := ok($1 is not distinct from $2, $3);
  if $1 is distinct from $2 then r := r || E'\n#   have: ' || coalesce($1::text,'NULL') || E'\n#   want: ' || coalesce($2::text,'NULL'); end if;
  return r; end $$;
create or replace function isnt(anyelement, anyelement, text default '') returns text language sql as $$
  select ok($1 is distinct from $2, $3) $$;
create or replace function throws_ok(text, text, text, text) returns text language plpgsql as $$
begin
  execute $1;
  return ok(false, $4) || E'\n#   não lançou erro';
exception when others then
  if $2 is not null and sqlstate <> $2 then
    return ok(false, $4) || E'\n#   sqlstate ' || sqlstate || ': ' || sqlerrm;
  end if;
  if $3 is not null and sqlerrm <> $3 then
    return ok(false, $4) || E'\n#   mensagem: ' || sqlerrm;
  end if;
  return ok(true, $4);
end $$;
-- como no pgTAP de verdade: com 3 argumentos o terceiro é a MENSAGEM de erro esperada
create or replace function throws_ok(text, text, text) returns text language sql as $$
  select throws_ok($1, $2, $3, 'threw ' || coalesce($2, '') || ': ' || coalesce($3, '')) $$;
create or replace function lives_ok(text, text default '') returns text language plpgsql as $$
begin execute $1; return ok(true, $2);
exception when others then return ok(false, $2) || E'\n#   ' || sqlstate || ': ' || sqlerrm; end $$;
create or replace function results_eq(text, text, text default '') returns text language plpgsql as $$
declare a text; b text; begin
  execute 'select coalesce(string_agg(x::text, ''|''), '''') from (' || $1 || ') x' into a;
  execute 'select coalesce(string_agg(x::text, ''|''), '''') from (' || $2 || ') x' into b;
  return is(a, b, $3); end $$;
create or replace function finish() returns setof text language plpgsql as $$
declare f int; begin
  select count(*) into f from public.__tap where not ok;
  if f > 0 then return next '# FALHARAM ' || f || ' teste(s)'; end if;
  if (select count(*) from public.__tap) <> (select n from public.__tap_plan) then
    return next '# FALHARAM: plano de ' || (select n from public.__tap_plan) || ' testes, rodaram '
      || (select count(*) from public.__tap);
  end if;
end $$;
grant all on public.__tap, public.__tap_plan, public.__tap_n_seq to anon, authenticated, service_role;

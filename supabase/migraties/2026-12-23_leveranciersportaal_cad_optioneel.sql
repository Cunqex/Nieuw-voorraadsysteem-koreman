-- Leveranciersportaal: CAD per regel optioneel. Koreman kan per regel aangeven dat er geen CAD nodig is.
create table if not exists public.lp_geen_cad (
  inkoopregel_id bigint primary key references public.inkooporder_regels(id) on delete cascade,
  op timestamptz not null default now()
);
alter table public.lp_geen_cad enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'lp_geen_cad' and policyname = 'ingelogd_alles') then
    create policy "ingelogd_alles" on public.lp_geen_cad for all to authenticated using (true) with check (true);
  end if;
end $$;

-- p_actie 'setCadNeeded': {itemIds[], needed} (alleen Koreman)
create or replace function public.lp_cad_nodig(p_token text, p_actie text, p jsonb default '{}'::jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare w jsonb := public.lp_wie(p_token); r record; i jsonb; nodig boolean := coalesce((p->>'needed')::boolean, false);
begin
  if w->>'rol' <> 'admin' then raise exception 'LP: Only Koreman can do this'; end if;
  for i in select value from jsonb_array_elements(coalesce(p->'itemIds', '[]'::jsonb)) loop
    select * into r from public.lp_regel(w, (i #>> '{}')::bigint);
    if nodig then
      delete from public.lp_geen_cad where inkoopregel_id = r.id;
    else
      insert into public.lp_geen_cad (inkoopregel_id) values (r.id) on conflict do nothing;
    end if;
    perform public.lp_log(w, 'item', r.id::text, r.lev, case when nodig then 'Koreman asks for a CAD' else 'No CAD needed for this item' end, r.po_id,
      left(split_part(coalesce(r.gegevens->>'design', r.omschrijving, ''), E'\n', 1), 60));
  end loop;
  return jsonb_build_object('db', public.lp_laden(w), 'result', null);
end $$;
revoke execute on function public.lp_cad_nodig(text, text, jsonb) from public;
grant execute on function public.lp_cad_nodig(text, text, jsonb) to anon, authenticated;

do $$ declare def text := pg_get_functiondef('public.lp_laden(jsonb)'::regprocedure); nieuw text;
begin
  if position('lp_geen_cad' in def) > 0 then return; end if;
  nieuw := replace(def, $a$'cad', coalesce(r.cad, case when r.vooraf then 'requested' end)$a$,
    $b$'cad', coalesce(r.cad, case when r.vooraf then case when exists (select 1 from public.lp_geen_cad gc where gc.inkoopregel_id = r.id) then 'notNeeded' else 'requested' end end)$b$);
  if nieuw = def then raise exception 'lp_laden: plek voor cad niet gevonden'; end if;
  execute nieuw;
end $$;

-- Berichten per tapijt tussen leverancier en Koreman (in plaats van WhatsApp)
create table if not exists public.lp_berichten (
  id             bigint generated always as identity primary key,
  inkoopregel_id bigint not null references public.inkooporder_regels(id) on delete cascade,
  door           text not null,                 -- 'a<account>' = leverancier, 'k<uuid>' = Koreman
  tekst          text not null,
  gelezen        boolean not null default false, -- gelezen door de andere partij
  op             timestamptz not null default now()
);
create index if not exists lp_berichten_regel on public.lp_berichten (inkoopregel_id, op);
alter table public.lp_berichten enable row level security;
drop policy if exists "ingelogd_alles" on public.lp_berichten;
create policy "ingelogd_alles" on public.lp_berichten for all to authenticated using (true) with check (true);

-- sendMessage: {itemId, text}   readMessages: {itemId}
create or replace function public.lp_bericht(p_token text, p_actie text, p jsonb default '{}'::jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare w jsonb := public.lp_wie(p_token); adm boolean := w->>'rol' = 'admin'; r record; t text := btrim(coalesce(p->>'text', ''));
begin
  select * into r from public.lp_regel(w, (p->>'itemId')::bigint);
  if p_actie = 'sendMessage' then
    if t = '' then raise exception 'LP: Type a message first'; end if;
    insert into public.lp_berichten (inkoopregel_id, door, tekst) values (r.id, w->>'uid', left(t, 2000));
    -- wie schrijft, heeft de berichten van de ander gelezen
    update public.lp_berichten set gelezen = true where inkoopregel_id = r.id and not gelezen and (left(door, 1) = 'k') <> adm;
    insert into public.inkooporder_updates (inkooporder_id, datum, tekst, soort)
    values (r.po_id, current_date, left('Leveranciersportaal, bericht van ' || coalesce(w->>'naam', '?') || ': ' || t
            || ' (' || left(split_part(coalesce(r.gegevens->>'design', r.omschrijving, ''), E'\n', 1), 60) || ')', 1000), 'notitie');
  elsif p_actie = 'readMessages' then
    update public.lp_berichten set gelezen = true where inkoopregel_id = r.id and not gelezen and (left(door, 1) = 'k') <> adm;
  else
    raise exception 'LP: Unknown action %', p_actie;
  end if;
  return jsonb_build_object('db', public.lp_laden(w), 'result', null);
end $$;
revoke execute on function public.lp_bericht(text, text, jsonb) from public;
grant execute on function public.lp_bericht(text, text, jsonb) to anon, authenticated;

do $$ declare def text := pg_get_functiondef('public.lp_laden(jsonb)'::regprocedure); nieuw text;
begin
  if position('''messages''' in def) > 0 then return; end if;
  nieuw := replace(def, $a$'photos', (select coalesce(jsonb_agg(f), '[]'::jsonb) from ($a$,
    $b$'messages', (select jsonb_agg(jsonb_build_object('id', b.id::text, 'at', b.op, 'by', b.door, 'text', b.tekst, 'read', b.gelezen) order by b.op, b.id)
                             from public.lp_berichten b where b.inkoopregel_id = r.id),
               'photos', (select coalesce(jsonb_agg(f), '[]'::jsonb) from ($b$);
  if nieuw = def then raise exception 'lp_laden: plek voor berichten niet gevonden'; end if;
  execute nieuw;
end $$;
revoke execute on function public.lp_laden(jsonb) from public, anon, authenticated;

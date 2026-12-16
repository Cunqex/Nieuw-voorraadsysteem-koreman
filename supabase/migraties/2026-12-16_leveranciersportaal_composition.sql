-- Materiaal (composition) apart van de kwaliteit/techniek tonen in het portaal
create or replace function public.lp_materiaal_en(t text) returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(coalesce(t, ''),
    '\mnatuurzijde\M', 'Natural silk', 'gi'), '\mzijde\M', 'Silk', 'gi'), '\mwol\M', 'Wool', 'gi'), '\mbamboe\M', 'Bamboo', 'gi'),
    '\mlinnen\M', 'Linen', 'gi'), '\mkatoen\M', 'Cotton', 'gi'), '\mviscose\M', 'Viscose', 'gi')), '')
$$;

create or replace function public.lp_uit_tekst(t text) returns jsonb language plpgsql immutable set search_path = '' as $$
declare m text[]; w numeric; l numeric; vorm text; kleur text; kw text; mat text; s text := coalesce(t, '');
begin
  m := regexp_match(s, '(\d{2,4})\s*(?:cm)?\s*[xX×]\s*(\d{2,4})');
  if m is not null then w := m[1]::numeric; l := m[2]::numeric;
  else
    m := regexp_match(s, '(?:round|rond)[^\n\d]{0,12}(\d{2,4})\s*cm|(\d{2,4})\s*cm\s*(?:round|rond)|[øØ]\s*(\d{2,4})', 'i');
    if m is not null then w := coalesce(m[1], m[2], m[3])::numeric; l := w; vorm := 'round'; end if;
  end if;
  m := regexp_match(s, '(?:shape|vorm)\s*:\s*([^\n]+)', 'i');
  if m is not null then
    vorm := case when m[1] ~* 'round|rond' then 'round' when m[1] ~* 'oval|ovaal' then 'oval' when m[1] ~* 'rect|recht|square' then 'rectangle' else 'custom' end;
  end if;
  m := regexp_match(s, 'colou?rs?\M\s*:?\s*([^\n]+)', 'i');
  if m is not null then kleur := btrim(m[1]); end if;
  m := regexp_match(s, 'quality\s*:\s*([^\n]+)', 'i');
  if m is not null then kw := btrim(m[1]); end if;
  if kw is null then
    m := regexp_match(s, '(hand[ -]?tufted|hand[ -]?loom(?:ed)?|hand[ -]?knotted|hand[ -]?woven|handgeknoopt|handgetuft)', 'i');
    if m is not null then kw := initcap(m[1]); end if;
  end if;
  -- materiaal: "Composition: …", "Specification: …" of anders de materiaalwoorden uit de tekst
  m := regexp_match(s, '(?:composition|material|materiaal|specification)\s*:\s*((?:(?!quality\s*:)[^\n])+)', 'i');
  if m is not null then mat := btrim(m[1]);
  else
    select string_agg(x, ', ' order by n) into mat from (
      select min(n) n, min(x) x from (
        select initcap(btrim(regexp_replace(r[1], '\s+', ' ', 'g'))) x, n
          from regexp_matches(s, '((?:\d{1,3}\s*%\s*)?(?:new zealand wool|natuurzijde|bamboo silk|wool|wol|tencel|lyocell|silk|zijde|viscose|bamboo|bamboe|linen|linnen|cotton|katoen|jute|hemp|mohair|polyester|nylon|sisal))(?![[:alpha:]])', 'gi')
               with ordinality q(r, n)) y group by lower(x)) z;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('widthCm', w, 'lengthCm', l, 'shape', vorm, 'color', left(kleur, 120),
    'quality', left(kw, 120), 'composition', left(public.lp_materiaal_en(mat), 120)));
end $$;
revoke execute on function public.lp_materiaal_en(text) from public, anon, authenticated;
revoke execute on function public.lp_uit_tekst(text) from public, anon, authenticated;

-- lp_laden: kwaliteit = techniek, composition = materiaal
do $$ declare def text := pg_get_functiondef('public.lp_laden(jsonb)'::regprocedure); nieuw text;
begin
  if position('''composition''' in def) > 0 then return; end if;
  nieuw := replace(def,
    $a$'quality', coalesce(r.g->>'quality', nullif(concat_ws(', ', r.materiaal, r.techniek), ''), r.t->>'quality'),$a$,
    $b$'quality', coalesce(r.g->>'quality', r.techniek, r.t->>'quality'),
               'composition', coalesce(r.g->>'composition', public.lp_materiaal_en(r.materiaal), r.t->>'composition'),$b$);
  if nieuw = def then raise exception 'lp_laden: regel voor quality niet gevonden'; end if;
  execute nieuw;
end $$;
revoke execute on function public.lp_laden(jsonb) from public, anon, authenticated;
-- Artikelnaam als design: zonder klantnamen (een artikel heet soms naar de klant)
do $$ declare def text := pg_get_functiondef('public.lp_laden(jsonb)'::regprocedure); nieuw text;
begin
  if position('Custom rug' in def) > 0 then return; end if;
  nieuw := replace(def, $a$coalesce(r.d_naam, r.a_naam)$a$, $b$coalesce(r.d_naam, public.lp_tekst_samen(r.a_naam, null), 'Custom rug')$b$);
  if nieuw = def then raise exception 'lp_laden: design-regel niet gevonden'; end if;
  execute nieuw;
end $$;
revoke execute on function public.lp_laden(jsonb) from public, anon, authenticated;

-- Vorm als tekst ("Kidney Right", "Round") en kleuren zoals "KORbox new: A124" herkennen
create or replace function public.lp_uit_tekst(t text) returns jsonb language plpgsql immutable set search_path = '' as $$
declare m text[]; w numeric; l numeric; vorm text; vormtekst text; kleur text; kw text; mat text; s text := coalesce(t, '');
begin
  m := regexp_match(s, '(\d{2,4})\s*(?:cm)?\s*[xX×]\s*(\d{2,4})');
  if m is not null then w := m[1]::numeric; l := m[2]::numeric;
  else
    m := regexp_match(s, '(?:round|rond)[^\n\d]{0,12}(\d{2,4})\s*cm|(\d{2,4})\s*cm\s*(?:round|rond)|[øØ]\s*(\d{2,4})', 'i');
    if m is not null then w := coalesce(m[1], m[2], m[3])::numeric; l := w; vorm := 'round'; end if;
  end if;
  -- vorm: eerst "Shape: …", anders een vormwoord ergens in de tekst
  m := regexp_match(s, '(?:shape|vorm)\s*:\s*([^\n]+)', 'i');
  if m is not null then
    vormtekst := btrim(regexp_replace(regexp_replace(m[1], '\d[\d\s.,xX×]*(?:cm|mm|m)?\M', ' ', 'gi'), '\s+', ' ', 'g'));
    vormtekst := nullif(regexp_replace(vormtekst, '(\m\w+\M)(\s+\1)+', '\1', 'gi'), '');
  else
    m := regexp_match(s, '\m(round|rond|oval|ovaal|kidney(?:\s+(?:left|right))?|organic|organisch|rectang\w*|square|runner)\M', 'i');
    if m is not null then vormtekst := initcap(m[1]); end if;
  end if;
  if vormtekst is not null then
    vormtekst := initcap(regexp_replace(regexp_replace(regexp_replace(vormtekst, '\mrond\M', 'Round', 'gi'), '\movaal\M', 'Oval', 'gi'), '\morganisch\M', 'Organic', 'gi'));
    vorm := case when vormtekst ~* 'round' then 'round' when vormtekst ~* 'oval' then 'oval' when vormtekst ~* 'rect|recht|square' then 'rectangle' else 'custom' end;
  end if;
  -- kleur: "colour: …" / "kleur …", anders een kleurdoos-code zoals "KORbox new: A124"
  m := regexp_match(s, '(?:colou?rs?|kleur(?:en)?)\M\s*:?\s*([^\n]+)', 'i');
  if m is not null then kleur := btrim(regexp_replace(m[1], '\s+(afmeting|size|maat)\M.*$|\s+\d{2,4}\s*(cm)?\s*[xX×].*$', '', 'i'));
  else
    m := regexp_match(s, '((?:kor\s?box|koreman\s+box|(?:new\s+)?suitcase|ars)\M[^:\n]{0,20}:?\s*[A-Za-z]{0,3}\s?\d{2,4})', 'i');
    if m is not null then kleur := btrim(m[1]); end if;
  end if;
  m := regexp_match(s, 'quality\s*:\s*([^\n]+)', 'i');
  if m is not null then kw := btrim(m[1]); end if;
  if kw is null then
    m := regexp_match(s, '(hand[ -]?tufted|hand[ -]?loom(?:ed)?|hand[ -]?knotted|hand[ -]?woven|handgeknoopt|handgetuft)', 'i');
    if m is not null then kw := initcap(m[1]); end if;
  end if;
  m := regexp_match(s, '(?:composition|material|materiaal|specification)\s*:\s*((?:(?!quality\s*:)[^\n])+)', 'i');
  if m is not null then mat := btrim(m[1]);
  else
    select string_agg(x, ', ' order by n) into mat from (
      select min(n) n, min(x) x from (
        select initcap(btrim(regexp_replace(r[1], '\s+', ' ', 'g'))) x, n
          from regexp_matches(s, '((?:\d{1,3}\s*%\s*)?(?:new zealand wool|natuurzijde|bamboo silk|wool|wol|tencel|lyocell|silk|zijde|viscose|bamboo|bamboe|linen|linnen|cotton|katoen|jute|hemp|mohair|polyester|nylon|sisal))(?![[:alpha:]])', 'gi')
               with ordinality q(r, n)) y group by lower(x)) z;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('widthCm', w, 'lengthCm', l, 'shape', vorm, 'shapeText', left(vormtekst, 60), 'color', left(kleur, 120),
    'quality', left(kw, 120), 'composition', left(public.lp_materiaal_en(mat), 120)));
end $$;
revoke execute on function public.lp_uit_tekst(text) from public, anon, authenticated;

do $$ declare def text := pg_get_functiondef('public.lp_laden(jsonb)'::regprocedure); nieuw text;
begin
  if position('''shapeText''' in def) > 0 then return; end if;
  nieuw := replace(def, $a$'widthCm', coalesce((r.g->>'widthCm')::numeric,$a$,
    $b$'shapeText', case when r.g = '{}'::jsonb then case when r.vorm is null then r.t->>'shapeText' when r.vorm in ('Rond', 'Ovaal') or r.vorm like 'Recht%' then null else r.vorm end end,
               'widthCm', coalesce((r.g->>'widthCm')::numeric,$b$);
  if nieuw = def then raise exception 'lp_laden: plek voor shapeText niet gevonden'; end if;
  execute nieuw;
end $$;
revoke execute on function public.lp_laden(jsonb) from public, anon, authenticated;

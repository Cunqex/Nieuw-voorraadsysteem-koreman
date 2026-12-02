-- Koreman Portaal: een order uit een mail komt als concept-verkooporder in het voorraadsysteem,
-- en elk product uit de mail wordt een artikel (maatwerk), zo goed mogelijk ingevuld. Veilig om opnieuw te draaien.
-- p = {nr, ref, aanb, lev, klant:{nr,naam,contact,email,tel,mob,adres,pcp}, regels:[{oms,aantal,prijs,artnr,design,collectie,b,l,vorm,kleur,materiaal,maakwijze,m2prijs,winkelprijs}]}
-- p_vid = id van de eerder doorgezette verkooporder (bijwerken) of leeg (nieuw).
create or replace function public.portaal_order_ontvangen(p jsonb, p_vid bigint default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  so_id bigint; k_id bigint; nieuwe_klant int := 0; r jsonb; ord int := 0; n int := 0;
  oud bigint[]; art bigint; d_id bigint; lev_id bigint; d_lev bigint; nieuw_art int := 0; nrs text[] := '{}';
  nm text; dn text; kl jsonb; stuk text; vrm text; anr text; b numeric; l numeric; getal constant text := '^[0-9]+([.][0-9]+)?$';
begin
  if p_vid is null then
    select id into k_id from (
      select 1 pr, k.id from public.klanten k where (p->'klant'->>'nr') ~ '^[0-9]{1,9}$' and k.nummer = (p->'klant'->>'nr')::int
      union all select 2, k.id from public.klanten k where coalesce(p->'klant'->>'email','') <> '' and lower(k.email) = lower(p->'klant'->>'email')
      union all select 3, k.id from public.klanten k where coalesce(p->'klant'->>'naam','') <> '' and lower(k.naam) = lower(p->'klant'->>'naam')) x order by pr, id limit 1;
    if k_id is null then
      insert into public.klanten (naam, contactpersoon, email, telefoon, mobiel, adres, postcode_plaats, notities)
      values (coalesce(nullif(p->'klant'->>'naam',''),'Onbekend'), nullif(p->'klant'->>'contact',''), nullif(p->'klant'->>'email',''), nullif(p->'klant'->>'tel',''),
              nullif(p->'klant'->>'mob',''), nullif(p->'klant'->>'adres',''), nullif(p->'klant'->>'pcp',''), 'Aangemaakt vanuit het Koreman Portaal')
      returning id into k_id;
      nieuwe_klant := 1;
    end if;
    insert into public.verkooporders (klant_id, status, aanbetaling_pct, klant_referentie, notities_intern, bron, prijzen_incl_btw)
    values (k_id, 'offerte', coalesce((p->>'aanb')::numeric, 50), nullif(p->>'ref',''), 'Aangemaakt vanuit het Koreman Portaal (order ' || coalesce(p->>'nr','') || ').', 'portaal', false)
    returning id into so_id;
  else
    update public.verkooporders set klant_referentie = nullif(p->>'ref',''), aanbetaling_pct = coalesce((p->>'aanb')::numeric, aanbetaling_pct)
     where id = p_vid and bron = 'portaal' and status = 'offerte' returning id into so_id;
    if so_id is null then return jsonb_build_object('id', null); end if;       -- al bevestigd of verwijderd: daar aanpassen
    -- de artikelen van de vorige keer onthouden (op volgorde), zodat bijwerken geen dubbele artikelen maakt
    select array_agg(artikel_id order by volgorde, id) into oud from public.verkooporder_regels where verkooporder_id = so_id;
    delete from public.verkooporder_regels where verkooporder_id = so_id;
  end if;

  -- leverancier van de order (naam uit het portaal)
  if coalesce(p->>'lev','') <> '' then
    select id into lev_id from public.leveranciers where lower(naam) = lower(p->>'lev') limit 1;
    if lev_id is null then select id into lev_id from public.leveranciers where lower(naam) like '%' || lower(p->>'lev') || '%' or lower(p->>'lev') like '%' || lower(naam) || '%' order by length(naam) desc limit 1; end if;
  end if;

  for r in select value from jsonb_array_elements(case when jsonb_typeof(p->'regels') = 'array' then p->'regels' else '[]'::jsonb end) loop
    ord := ord + 1; art := null; d_id := null; d_lev := null;
    anr := nullif(btrim(coalesce(r->>'artnr','')), '');
    dn := nullif(btrim(coalesce(r->>'design','')), '');
    b := case when coalesce(r->>'b','') ~ getal then (r->>'b')::numeric end;
    l := case when coalesce(r->>'l','') ~ getal then (r->>'l')::numeric end;

    -- 1) bestaand artikel op artikelnummer (ook zonder voorloopnullen)
    if anr is not null then
      select id into art from public.artikelen where artikelnummer = anr or ltrim(artikelnummer,'0') = ltrim(anr,'0') order by (artikelnummer = anr) desc limit 1;
    end if;
    -- 2) het artikel dat bij een eerdere keer voor deze regel is aangemaakt
    if art is null and oud is not null and ord <= array_length(oud, 1) and oud[ord] is not null then
      select id into art from public.artikelen where id = oud[ord] and bron = 'portaal';
    end if;

    if dn is not null then
      select id, leverancier_id into d_id, d_lev from public.designs
       where regexp_replace(lower(naam), '[^a-z0-9]', '', 'g') in (regexp_replace(lower(dn), '[^a-z0-9]', '', 'g'), regexp_replace(lower(dn), '[^a-z0-9]', '', 'g') || 'design',
             regexp_replace(regexp_replace(lower(dn), '[^a-z0-9]', '', 'g'), 'design$', ''))
       order by id limit 1;
    end if;
    -- kleuren: "ARS 133, zand" -> [{soort:'ars',naam:'133'},{soort:'eigen',naam:'zand'}]
    kl := '[]'::jsonb;
    for stuk in select btrim(x) from regexp_split_to_table(coalesce(r->>'kleur',''), '\s*(,|/|;|\+|\men\M)\s*') x where btrim(x) <> '' loop
      kl := kl || case when stuk ~* '^ars[ .:-]*[a-z0-9]' then jsonb_build_object('soort','ars','naam', upper(regexp_replace(stuk, '^ars[ .:-]*', '', 'i')))
                       else jsonb_build_object('soort','eigen','naam', stuk) end;
    end loop;
    vrm := lower(coalesce(r->>'vorm',''));
    vrm := case when vrm = '' then null when vrm like '%afgerond%' then 'Recht met afgeronde hoeken' when vrm like 'recht%' then 'Recht' when vrm like 'rond%' then 'Rond'
                when vrm like 'ova%' then 'Ovaal' when vrm like 'organi%' or vrm like 'kidney%' or vrm like 'vrij%' then 'Organisch' else 'Anders' end;
    nm := coalesce(dn, split_part(coalesce(r->>'oms','Tapijt'), E'\n', 1));

    if art is null then
      insert into public.artikelen (soort, naam, omschrijving, design_id, leverancier_id, breedte_cm, lengte_cm, vorm, materiaal, techniek, kleuren,
                                    verkoopprijs, verkoopprijs_m2, omzetgroep, bron, notities)
      values ('maatwerk', nm, nullif(concat_ws(E'\n', nullif(r->>'collectie','') , case when vrm in ('Anders','Organisch') and lower(r->>'vorm') not like 'organi%' then 'Vorm: ' || (r->>'vorm') end), ''),
              d_id, coalesce(lev_id, d_lev), b, l, vrm, nullif(r->>'materiaal',''), nullif(r->>'maakwijze',''), kl,
              case when coalesce(r->>'winkelprijs','') ~ getal and (r->>'winkelprijs')::numeric > 0 then (r->>'winkelprijs')::numeric end,
              case when coalesce(r->>'m2prijs','') ~ getal and (r->>'m2prijs')::numeric > 0 then (r->>'m2prijs')::numeric end,
              null, 'portaal', 'Automatisch aangemaakt vanuit het Koreman Portaal, uit een mail (portaalorder ' || coalesce(p->>'nr','') || '). Controleer de gegevens.')
      returning id, artikelnummer into art, anr;
      nieuw_art := nieuw_art + 1; nrs := nrs || anr;
    elsif exists (select 1 from public.artikelen where id = art and bron = 'portaal') then
      -- eerder door het portaal aangemaakt: bijwerken met de laatste gegevens uit het portaal (alleen wat daar is ingevuld)
      update public.artikelen a set naam = nm, design_id = coalesce(d_id, a.design_id), leverancier_id = coalesce(lev_id, d_lev, a.leverancier_id),
             breedte_cm = coalesce(b, a.breedte_cm), lengte_cm = coalesce(l, a.lengte_cm), vorm = coalesce(vrm, a.vorm),
             materiaal = coalesce(nullif(r->>'materiaal',''), a.materiaal), techniek = coalesce(nullif(r->>'maakwijze',''), a.techniek),
             kleuren = case when jsonb_array_length(kl) > 0 then kl else a.kleuren end,
             verkoopprijs = case when coalesce(r->>'winkelprijs','') ~ getal and (r->>'winkelprijs')::numeric > 0 then (r->>'winkelprijs')::numeric else a.verkoopprijs end,
             verkoopprijs_m2 = case when coalesce(r->>'m2prijs','') ~ getal and (r->>'m2prijs')::numeric > 0 then (r->>'m2prijs')::numeric else a.verkoopprijs_m2 end
       where a.id = art;
    end if;

    insert into public.verkooporder_regels (verkooporder_id, artikel_id, omschrijving, aantal, prijs, bestellen, volgorde)
    values (so_id, art, r->>'oms', greatest(case when coalesce(r->>'aantal','') ~ getal then (r->>'aantal')::numeric else 1 end, 1),
            case when coalesce(r->>'prijs','') ~ '^-?[0-9]+([.][0-9]+)?$' then (r->>'prijs')::numeric else 0 end, true, ord - 1);
    n := n + 1;
  end loop;

  return jsonb_build_object('id', so_id, 'nieuwe_klant', nieuwe_klant, 'n', n, 'artikelen_nieuw', nieuw_art, 'artikelnrs', to_jsonb(nrs));
end $$;
revoke execute on function public.portaal_order_ontvangen(jsonb, bigint) from public, anon, authenticated;

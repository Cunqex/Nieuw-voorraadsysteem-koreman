-- Regelprijzen preciezer opslaan: een prijs incl. btw (bv. 2500) wordt zonder btw 2066,115702…
-- Met 2 decimalen werd dat 2066,12 en kwam er 2500,01 op de order. Nu blijft 2500 gewoon 2500.
drop view if exists public.v_verkooporder_totalen;
alter table public.verkooporder_regels
  alter column prijs type numeric(16,6),
  alter column korting_bedrag type numeric(16,6);
create view public.v_verkooporder_totalen with (security_invoker = true) as
 SELECT so.id AS verkooporder_id,
    round(CASE WHEN so.prijzen_incl_btw AND so.btw_regeling = 'nl21' THEN COALESCE(r.som, 0) / 1.21 ELSE COALESCE(r.som, 0) END, 2) AS netto,
    round(CASE WHEN so.btw_regeling <> 'nl21' THEN 0
               WHEN so.prijzen_incl_btw THEN COALESCE(r.som, 0) - COALESCE(r.som, 0) / 1.21
               ELSE COALESCE(r.som, 0) * 0.21 END, 2) AS btw,
    round(CASE WHEN so.btw_regeling = 'nl21' AND NOT so.prijzen_incl_btw THEN COALESCE(r.som, 0) * 1.21 ELSE COALESCE(r.som, 0) END, 2) AS totaal,
    COALESCE(b.betaald, 0) AS betaald
   FROM public.verkooporders so
     LEFT JOIN LATERAL (SELECT sum(vr.aantal * vr.prijs * (1 - vr.korting_pct / 100) - vr.korting_bedrag) AS som
           FROM public.verkooporder_regels vr WHERE vr.verkooporder_id = so.id) r ON true
     LEFT JOIN LATERAL (SELECT sum(vb.bedrag) AS betaald
           FROM public.verkoop_betalingen vb WHERE vb.verkooporder_id = so.id) b ON true;
grant select on public.v_verkooporder_totalen to authenticated, service_role;

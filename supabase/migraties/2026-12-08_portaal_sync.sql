-- Koreman Portaal <-> voorraadsysteem: stand van een order in beide richtingen. Veilig om opnieuw te draaien.
--
-- portaal_orders_stand(ids): het portaal leest hiermee de stand van zijn doorgezette verkooporders:
--   status, nummers, betalingen, gekoppelde inkooporders (met status en datums), updates en verstuurde mails.
-- portaal_order_actie(id, actie, p): het portaal meldt hiermee wat daar is afgevinkt:
--   'bevestigd'    {datum, aan, onderwerp}  offerte -> bevestigd (nummer + concept-inkooporders), mail in het logboek
--   'aanbetaling' / 'restbetaling' {datum, bedrag}  betaling vastleggen (omschrijving 'Via Koreman Portaal')
--   'betaling_weg' {soort}                  die betaling weer weghalen (alleen als hij uit het portaal kwam en niet aan de bank hangt)
--   'besteld'      {datum}                  concept-inkooporders op 'verstuurd'
--   'besteld_weg'                           dat terugdraaien (alleen als het uit het portaal kwam en er niet gemaild is)
--   'binnen'       {datum}                  openstaande regels van de inkooporders ontvangen (boekt voorraad)

create or replace function public.portaal_orders_stand(p_ids bigint[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_object_agg(x.id::text, x.j), '{}'::jsonb) from (
    select i.id, case when v.id is null then jsonb_build_object('weg', true) else jsonb_build_object(
      'st', v.status, 'ob_nr', v.orderbev_nummer, 'ob_datum', v.orderbev_datum, 'fac_nr', v.factuurnummer, 'fac_datum', v.factuur_datum,
      'geleverd_op', v.geleverd_op, 'betaald_op', v.betaald_op, 'totaal', t.totaal, 'betaald', t.betaald,
      'bet', (select coalesce(jsonb_agg(jsonb_build_object('datum', b.datum, 'bedrag', b.bedrag, 'soort', b.soort,
                       'portaal', coalesce(b.omschrijving, '') = 'Via Koreman Portaal') order by b.datum, b.id), '[]'::jsonb)
                from public.verkoop_betalingen b where b.verkooporder_id = v.id),
      'po', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nr', p.ordernummer, 'st', p.status, 'lev', l.naam,
                       'verstuurd', p.verstuurd_op, 'bevestigd', p.bevestigd_op, 'verwacht', p.productie_verwacht_op, 'klaar', p.productie_klaar_op,
                       'verzonden', p.verzonden_op, 'ontvangen', p.ontvangen_op) order by p.id), '[]'::jsonb)
               from public.inkooporders p left join public.leveranciers l on l.id = p.leverancier_id
              where p.verkooporder_id = v.id
                 or p.id in (select ir.inkooporder_id from public.inkooporder_regels ir
                               join public.verkooporder_regels r on r.inkoopregel_id = ir.id where r.verkooporder_id = v.id)),
      'upd', (select coalesce(jsonb_agg(u.j), '[]'::jsonb) from (
                select jsonb_build_object('d', u.datum, 't', left(u.tekst, 200), 'po', p.ordernummer) j
                  from public.inkooporder_updates u join public.inkooporders p on p.id = u.inkooporder_id
                 where p.verkooporder_id = v.id order by u.id desc limit 5) u),
      'mails', (select coalesce(jsonb_agg(m.j), '[]'::jsonb) from (
                select jsonb_build_object('doc', m.document, 'aan', m.aan, 'op', m.verstuurd_op, 'po', p.ordernummer) j
                  from public.mail_log m left join public.inkooporders p on p.id = m.inkooporder_id
                 where m.verkooporder_id = v.id or p.verkooporder_id = v.id order by m.verstuurd_op desc limit 8) m)
    ) end j
    from unnest(p_ids) i(id)
    left join public.verkooporders v on v.id = i.id
    left join public.v_verkooporder_totalen t on t.verkooporder_id = v.id) x
$$;
revoke execute on function public.portaal_orders_stand(bigint[]) from public, anon, authenticated;

create or replace function public.portaal_order_actie(p_vid bigint, p_actie text, p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  so record; d date; n int := 0; bedrag numeric; r record; merk constant text := 'Via Koreman Portaal';
  besteld_merk constant text := 'Besteld gemeld vanuit het Koreman Portaal';
begin
  select * into so from public.verkooporders where id = p_vid;
  if not found then return jsonb_build_object('ok', false, 'reden', 'weg'); end if;
  if so.status = 'geannuleerd' then return jsonb_build_object('ok', false, 'reden', 'geannuleerd'); end if;
  d := case when coalesce(p->>'datum', '') ~ '^\d{4}-\d{2}-\d{2}' then left(p->>'datum', 10)::date else current_date end;

  if p_actie = 'bevestigd' then
    if so.status = 'offerte' then
      perform public.ken_nummer_toe(p_vid, 'orderbevestiging');
      update public.verkooporders set orderbev_datum = d where id = p_vid;
      n := public.maak_inkooporders_voor_verkoop(p_vid);
    end if;
    if coalesce(p->>'aan', '') <> '' and not exists (select 1 from public.mail_log where verkooporder_id = p_vid and door = 'Koreman Portaal' and document like 'Orderbevestiging%') then
      insert into public.mail_log (document, verkooporder_id, aan, onderwerp, door, verstuurd_op)
      values ('Orderbevestiging (Koreman Portaal)', p_vid, p->>'aan', nullif(p->>'onderwerp', ''), 'Koreman Portaal', d + time '12:00');
    end if;
    return jsonb_build_object('ok', true, 'inkooporders', n);

  elsif p_actie in ('aanbetaling', 'restbetaling') then
    bedrag := case when coalesce(p->>'bedrag', '') ~ '^[0-9]+([.][0-9]+)?$' then round((p->>'bedrag')::numeric, 2) end;
    if bedrag is null or bedrag <= 0 then return jsonb_build_object('ok', false, 'reden', 'bedrag'); end if;
    if exists (select 1 from public.verkoop_betalingen where verkooporder_id = p_vid and soort = p_actie) then
      return jsonb_build_object('ok', true, 'bestond', true);
    end if;
    insert into public.verkoop_betalingen (verkooporder_id, datum, bedrag, soort, omschrijving) values (p_vid, d, bedrag, p_actie, merk);
    return jsonb_build_object('ok', true);

  elsif p_actie = 'betaling_weg' then
    delete from public.verkoop_betalingen
     where verkooporder_id = p_vid and soort = p->>'soort' and omschrijving = merk and bank_regel_id is null;
    get diagnostics n = row_count;
    if n = 0 and exists (select 1 from public.verkoop_betalingen where verkooporder_id = p_vid and soort = p->>'soort') then
      return jsonb_build_object('ok', false, 'reden', 'niet_van_portaal');
    end if;
    return jsonb_build_object('ok', true, 'n', n);

  elsif p_actie = 'besteld' then
    for r in update public.inkooporders set status = 'verstuurd', verstuurd_op = d + time '12:00'
              where verkooporder_id = p_vid and status = 'concept' returning id loop
      insert into public.inkooporder_updates (inkooporder_id, datum, tekst, soort) values (r.id, d, besteld_merk, 'notitie');
      n := n + 1;
    end loop;
    if n = 0 and not exists (select 1 from public.inkooporders where verkooporder_id = p_vid and status not in ('concept', 'geannuleerd')) then
      return jsonb_build_object('ok', false, 'reden', 'geen_inkooporder');
    end if;
    return jsonb_build_object('ok', true, 'n', n);

  elsif p_actie = 'besteld_weg' then
    for r in update public.inkooporders i set status = 'concept', verstuurd_op = null
              where i.verkooporder_id = p_vid and i.status = 'verstuurd'
                and exists (select 1 from public.inkooporder_updates u where u.inkooporder_id = i.id and u.tekst = besteld_merk)
                and not exists (select 1 from public.mail_log m where m.inkooporder_id = i.id) returning i.id loop
      delete from public.inkooporder_updates where inkooporder_id = r.id and tekst = besteld_merk;
      n := n + 1;
    end loop;
    if n = 0 and exists (select 1 from public.inkooporders where verkooporder_id = p_vid and status not in ('concept', 'geannuleerd')) then
      return jsonb_build_object('ok', false, 'reden', 'niet_van_portaal');
    end if;
    return jsonb_build_object('ok', true, 'n', n);

  elsif p_actie = 'binnen' then
    if not exists (select 1 from public.inkooporders where verkooporder_id = p_vid and status not in ('concept', 'geannuleerd')) then
      return jsonb_build_object('ok', false, 'reden', 'geen_inkooporder');
    end if;
    for r in select ir.id, ir.aantal - ir.aantal_ontvangen as rest
               from public.inkooporder_regels ir join public.inkooporders i on i.id = ir.inkooporder_id
              where i.verkooporder_id = p_vid and i.status not in ('concept', 'geannuleerd') and ir.aantal_ontvangen < ir.aantal loop
      perform public.ontvang_inkoopregel(r.id, r.rest);
      n := n + 1;
    end loop;
    if n > 0 then
      update public.inkooporders set ontvangen_op = d where verkooporder_id = p_vid and status = 'ontvangen' and ontvangen_op = current_date;
    end if;
    return jsonb_build_object('ok', true, 'n', n);
  end if;

  return jsonb_build_object('ok', false, 'reden', 'onbekend');
end $$;
revoke execute on function public.portaal_order_actie(bigint, text, jsonb) from public, anon, authenticated;

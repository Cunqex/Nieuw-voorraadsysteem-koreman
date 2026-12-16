-- Een tapijt definitief wissen, alsof het nooit heeft bestaan (kapot, weggegeven, kwijt).
-- Weg: het artikel, de inkoopregel(s), alle voorraadmutaties (dus ook uit de voorraadwaarde), uitleningen, tellingen,
-- websitekoppeling. Blijft een inkooporder daardoor leeg, dan verdwijnt die ook. De betalingen en kosten van zo'n
-- inkooporder gaan als losse post naar het kasboek, zodat het kasboek blijft kloppen met de bank.
-- Niet mogelijk als het tapijt op een verkooporder staat (dan is het verkocht).

-- Wat er gewist gaat worden (voor de bevestiging in het scherm)
create or replace function public.wis_artikel_voorbeeld(p_artikel bigint) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'verkooporders', coalesce((select jsonb_agg(distinct coalesce(so.verkoopnummer, so.orderbev_nummer)) from verkooporder_regels r join verkooporders so on so.id = r.verkooporder_id where r.artikel_id = p_artikel), '[]'),
    'inkooporders', coalesce((select jsonb_agg(jsonb_build_object(
        'nummer', po.ordernummer,
        'andere_regels', (select count(*) from inkooporder_regels x where x.inkooporder_id = po.id and x.artikel_id is distinct from p_artikel),
        'betalingen', (select count(*) from inkoop_betalingen b where b.inkooporder_id = po.id),
        'kosten', (select count(*) from inkoop_kosten k where k.inkooporder_id = po.id)))
      from inkooporders po where po.id in (select inkooporder_id from inkooporder_regels where artikel_id = p_artikel)), '[]'),
    'mutaties', (select count(*) from voorraad_mutaties where artikel_id = p_artikel),
    'uitleningen', (select count(*) from uitleningen where artikel_id = p_artikel)
  );
$$;

create or replace function public.wis_artikel(p_artikel bigint) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_art   artikelen%rowtype;
  v_po    record;
  v_b     record;
  v_post  bigint;
  v_lev   text;
  n_po    int := 0;
  n_post  int := 0;
begin
  select * into v_art from artikelen where id = p_artikel;
  if not found then raise exception 'Artikel bestaat niet (meer)'; end if;
  if exists (select 1 from verkooporder_regels where artikel_id = p_artikel) then
    raise exception 'Dit tapijt staat op een verkooporder en is dus verkocht; het kan niet gewist worden';
  end if;

  for v_po in select distinct po.id, po.ordernummer, po.leverancier_id from inkooporders po join inkooporder_regels r on r.inkooporder_id = po.id where r.artikel_id = p_artikel loop
    update verkooporder_regels set inkoopregel_id = null where inkoopregel_id in (select id from inkooporder_regels where inkooporder_id = v_po.id and artikel_id = p_artikel);
    delete from voorraad_mutaties where inkoopregel_id in (select id from inkooporder_regels where inkooporder_id = v_po.id and artikel_id = p_artikel);
    delete from inkooporder_regels where inkooporder_id = v_po.id and artikel_id = p_artikel;

    if not exists (select 1 from inkooporder_regels where inkooporder_id = v_po.id) then
      -- inkooporder is leeg: betalingen en kosten als losse post in het kasboek houden, dan de order weg
      select naam into v_lev from leveranciers where id = v_po.leverancier_id;
      for v_b in select id, datum, coalesce(bedrag_eur, bedrag) as bedrag, betaalwijze from inkoop_betalingen where inkooporder_id = v_po.id loop
        insert into kasboek_posten (datum, richting, bedrag, btw_pct, btw_bedrag, categorie, tegenpartij, omschrijving, betaalwijze, bron)
        values (v_b.datum, 'uit', v_b.bedrag, 0, 0, 'Inkoop tapijten', v_lev, 'Betaling aan leverancier', coalesce(v_b.betaalwijze, 'bank'), 'handmatig')
        returning id into v_post;
        update bank_regels set koppel_ref = 'post:' || v_post where koppel_ref = 'ib:' || v_b.id;
        n_post := n_post + 1;
      end loop;
      for v_b in select id, datum, bedrag_eur as bedrag, soort from inkoop_kosten where inkooporder_id = v_po.id loop
        insert into kasboek_posten (datum, richting, bedrag, btw_pct, btw_bedrag, categorie, tegenpartij, omschrijving, betaalwijze, bron)
        values (v_b.datum, 'uit', v_b.bedrag, 0, 0, 'Inkoop tapijten', v_lev, initcap(coalesce(v_b.soort, 'kosten')), 'bank', 'handmatig')
        returning id into v_post;
        update bank_regels set koppel_ref = 'post:' || v_post where koppel_ref = 'ik:' || v_b.id;
        n_post := n_post + 1;
      end loop;
      delete from inkooporders where id = v_po.id;   -- regels, betalingen, kosten, updates, mails en leveranciersportaal gaan mee
      n_po := n_po + 1;
    end if;
  end loop;

  delete from naam_voorstel where artikel_id = p_artikel;
  delete from backup_fotos_20261118 where artikelnummer::text = v_art.artikelnummer::text;
  delete from backup_b2b_maat_20261121 where artikelnummer::text = v_art.artikelnummer::text;
  delete from backup_staal_verkoopprijzen_20261121 where artikelnummer::text = v_art.artikelnummer::text;
  delete from backup_stukprijs_maatwerk_20261121 where artikelnummer::text = v_art.artikelnummer::text;
  delete from artikelen where id = p_artikel;   -- voorraadmutaties, uitleningen, tellingen en websitekoppeling gaan mee

  return jsonb_build_object('artikelnummer', v_art.artikelnummer, 'foto_pad', v_art.foto_pad, 'inkooporders_weg', n_po, 'kasboekposten', n_post);
end $$;

grant execute on function public.wis_artikel(bigint), public.wis_artikel_voorbeeld(bigint) to authenticated;
revoke execute on function public.wis_artikel(bigint), public.wis_artikel_voorbeeld(bigint) from anon, public;

-- Wissen van een tapijt op een inkooporder met meerdere tapijten: de regel blijft staan als
-- "Vervallen tapijt: beschadigd/verkeerd" met hetzelfde bedrag (zodat de order blijft kloppen met de factuur en de betaling),
-- maar zonder artikel, foto of notitie. Staat het tapijt alleen op de inkooporder, dan verdwijnt de hele order (zoals voorheen).
create or replace function public.wis_artikel(p_artikel bigint) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_art   artikelen%rowtype;
  v_po    record;
  v_b     record;
  v_post  bigint;
  v_lev   text;
  v_ids   bigint[];
  n_po    int := 0;
  n_post  int := 0;
  n_verv  int := 0;
begin
  select * into v_art from artikelen where id = p_artikel;
  if not found then raise exception 'Artikel bestaat niet (meer)'; end if;
  if exists (select 1 from verkooporder_regels where artikel_id = p_artikel) then
    raise exception 'Dit tapijt staat op een verkooporder en is dus verkocht; het kan niet gewist worden';
  end if;

  for v_po in select distinct po.id, po.leverancier_id from inkooporders po join inkooporder_regels r on r.inkooporder_id = po.id where r.artikel_id = p_artikel loop
    select array_agg(id) into v_ids from inkooporder_regels where inkooporder_id = v_po.id and artikel_id = p_artikel;
    update verkooporder_regels set inkoopregel_id = null where inkoopregel_id = any(v_ids);
    delete from voorraad_mutaties where inkoopregel_id = any(v_ids);

    if exists (select 1 from inkooporder_regels where inkooporder_id = v_po.id and not (id = any(v_ids))) then
      -- er staan nog andere tapijten op: regel houden als vervallen tapijt, zonder sporen van het artikel
      delete from lp_fotos where inkoopregel_id = any(v_ids);
      delete from lp_regels where inkoopregel_id = any(v_ids);
      update inkooporder_regels set artikel_id = null, omschrijving = 'Vervallen tapijt: beschadigd/verkeerd', foto_pad = null, notitie = null where id = any(v_ids);
      n_verv := n_verv + 1;
    else
      -- het enige tapijt op de order: hele order weg; betalingen en kosten blijven als losse post in het kasboek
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
      delete from inkooporders where id = v_po.id;
      n_po := n_po + 1;
    end if;
  end loop;

  delete from naam_voorstel where artikel_id = p_artikel;
  delete from backup_fotos_20261118 where artikelnummer::text = v_art.artikelnummer::text;
  delete from backup_b2b_maat_20261121 where artikelnummer::text = v_art.artikelnummer::text;
  delete from backup_staal_verkoopprijzen_20261121 where artikelnummer::text = v_art.artikelnummer::text;
  delete from backup_stukprijs_maatwerk_20261121 where artikelnummer::text = v_art.artikelnummer::text;
  delete from artikelen where id = p_artikel;

  return jsonb_build_object('artikelnummer', v_art.artikelnummer, 'foto_pad', v_art.foto_pad, 'inkooporders_weg', n_po, 'regels_vervallen', n_verv, 'kasboekposten', n_post);
end $$;
grant execute on function public.wis_artikel(bigint) to authenticated;
revoke execute on function public.wis_artikel(bigint) from anon, public;

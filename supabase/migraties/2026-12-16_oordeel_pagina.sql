-- Oordeel Google Ads: extra actie 'zw_pagina' (de pagina waar een zoekwoord naartoe linkt aanpassen).
-- Past de bestaande functie oordeel_doorvoeren aan; veilig om opnieuw te draaien.
do $mig$
declare src text;
begin
  select pg_get_functiondef('public.oordeel_doorvoeren(text,bigint,jsonb,text)'::regprocedure) into src;
  if position('zw_pagina' in src) > 0 then return; end if;
  src := replace(src, $a$if p_actie in ('zw_pauzeer', 'zw_toevoegen') then$a$, $a$if p_actie in ('zw_pauzeer', 'zw_toevoegen', 'zw_pagina') then$a$);
  src := replace(src, $a$    else
      for v_w in select trim(x)$a$, $a$    elsif p_actie = 'zw_pagina' then
      if coalesce(z.pagina, '') !~ '^/[a-z0-9/_-]+$' then raise exception 'Bij dit zoekwoord staat geen pagina om naartoe te linken'; end if;
      v_titel := 'Pagina aanpassen voor zoekwoord: ' || z.zoekwoord;
      v_wat := 'Wie op "' || z.zoekwoord || '" zoekt en klikt, komt voortaan op ' || z.pagina || '.';
      v_plan := '• In campagne "' || coalesce(z.campagne, '?') || '" (zoek de volledige campagnenaam op) bij het zoekwoord "' || z.zoekwoord || '" de uiteindelijke URL op zoekwoordniveau instellen op https://koremanmaastricht.nl' || z.pagina || ' in elke advertentiegroep waar het zoekwoord aan staat.'
        || E'\n• Alleen de URL van dit zoekwoord aanpassen; de advertenties en de andere zoekwoorden in de groep niet wijzigen.'
        || E'\n• Controleer eerst dat die pagina bestaat en geen foutpagina geeft. Bestaat de pagina niet, of kan de URL niet op zoekwoordniveau worden gezet: niet uitvoeren en melden wat er handmatig moet.';
    else
      for v_w in select trim(x)$a$);
  if position('zw_pagina'' then' in src) = 0 then raise exception 'Aanpassen van oordeel_doorvoeren is niet gelukt'; end if;
  execute src;
end $mig$;

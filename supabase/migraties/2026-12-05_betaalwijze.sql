-- Bij elke betaling vastleggen hoe er betaald is: bank (overgemaakt), pin, contant of creditcard. Veilig om opnieuw te draaien.
alter table public.verkoop_betalingen add column if not exists betaalwijze text;
alter table public.inkoop_betalingen  add column if not exists betaalwijze text;

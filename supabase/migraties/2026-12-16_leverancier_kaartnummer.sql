-- Nummer van de leverancier op de staalkaart zonder foto (1-60404). Veilig om opnieuw te draaien.
alter table public.leveranciers add column if not exists kaartnummer text;
update public.leveranciers set kaartnummer = '1' where nummer = 1016 and naam = 'SINGH CARPET INDUSTRIES' and kaartnummer is null;

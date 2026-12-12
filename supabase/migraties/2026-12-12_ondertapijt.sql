-- Ondertapijt niet meer vergeten: per verkooporder vastleggen dat het ondertapijt klaarstaat.
-- "Nodig" volgt uit de regels (artikel of omschrijving met ondertapijt/antislip); ondertapijt_mee zet het
-- handmatig aan voor orders zonder aparte regel (bv. gratis erbij).
alter table public.verkooporders
  add column if not exists ondertapijt_mee       boolean not null default false,
  add column if not exists ondertapijt_klaar_op  timestamptz,
  add column if not exists ondertapijt_klaar_door text;

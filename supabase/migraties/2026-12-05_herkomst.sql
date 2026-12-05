-- Hoe is de klant bij ons terechtgekomen (organisch, Google Ads, Meta Ads, Instagram, ...). Alleen intern, niet op documenten.
-- Veilig om opnieuw te draaien.
alter table public.verkooporders add column if not exists herkomst text;
update public.verkooporders set herkomst = 'Webshop' where bron = 'website' and herkomst is null;
-- weborders krijgen vanzelf 'Webshop'
create or replace function public.herkomst_vullen() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.herkomst is null and new.bron = 'website' then new.herkomst := 'Webshop'; end if;
  return new;
end $$;
revoke execute on function public.herkomst_vullen() from public, anon, authenticated;
drop trigger if exists herkomst_vullen on public.verkooporders;
create trigger herkomst_vullen before insert on public.verkooporders for each row execute function public.herkomst_vullen();

-- Betalingen die automatisch vanaf een bankafschrift bij een verkooporder zijn geboekt:
-- 'controleren' = nog nakijken (paarse markering), 'bank_regel_id' = de bankregel waar hij vandaan komt. Veilig om opnieuw te draaien.
alter table public.verkoop_betalingen add column if not exists controleren boolean not null default false;
alter table public.verkoop_betalingen add column if not exists bank_regel_id bigint references public.bank_regels(id) on delete set null;
create index if not exists verkoop_betalingen_bankregel on public.verkoop_betalingen (bank_regel_id);
create index if not exists verkoop_betalingen_controleren on public.verkoop_betalingen (verkooporder_id) where controleren;

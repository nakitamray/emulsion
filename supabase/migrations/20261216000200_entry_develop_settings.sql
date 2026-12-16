-- The chosen stock and finish (strength, grain, fade, vignette, warmth) are
-- stored, never baked in, so the original pixels stay untouched.
alter table public.entries drop column graded;
alter table public.entries add column develop jsonb not null default '{}'::jsonb
  check (jsonb_typeof(develop) = 'object');
comment on column public.entries.film_stock is 'Stock label shown on the ticket, e.g. PORTRA 400';
comment on column public.entries.develop is '{ "stock": "PORTRA_400", "strength": 0..1, "grain": 0..1, "fade": 0..1, "vignette": 0..1, "warmth": -1..1 }';

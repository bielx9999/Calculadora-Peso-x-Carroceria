alter table public.produtos
  add column if not exists peso_kg numeric check (peso_kg > 0);

alter table public.veiculos
  add column if not exists altura_util_m numeric check (altura_util_m > 0);

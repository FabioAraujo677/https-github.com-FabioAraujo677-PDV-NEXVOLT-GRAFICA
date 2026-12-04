-- ============================================================================
-- MÓDULO DE ORÇAMENTOS E MATERIAIS (m²) - SUPERDB / POSTGRESQL
-- Compatível com o vínculo de conta (company_id, user_id, owner_id) de Vendas e Clientes
-- ============================================================================

-- 1. Tabela de Orçamentos Guardados
create table if not exists public.orcamentos (
  id text primary key,
  user_id text not null,
  company_id text not null,
  owner_id text,
  client_name text not null,
  client_phone text,
  notes text,
  items jsonb not null default '[]'::jsonb,
  total_amount numeric(12,2) not null default 0,
  card_total numeric(12,2),
  installments integer not null default 1 check (installments >= 1 and installments <= 12),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orcamentos_company_id on public.orcamentos(company_id);
create index if not exists idx_orcamentos_user_id on public.orcamentos(user_id);
create index if not exists idx_orcamentos_created_at on public.orcamentos(created_at desc);

-- 2. Tabela de Materiais de Orçamento (preço por m²)
create table if not exists public.orcamento_materiais (
  id text primary key,
  user_id text not null,
  company_id text not null,
  owner_id text,
  name text not null,
  price_per_m2 numeric(12,2) not null default 0 check (price_per_m2 > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orcamento_materiais_company_id on public.orcamento_materiais(company_id);
create index if not exists idx_orcamento_materiais_user_id on public.orcamento_materiais(user_id);

-- 3. Habilitar Row Level Security (RLS)
alter table public.orcamentos enable row level security;
alter table public.orcamento_materiais enable row level security;

-- 4. Permissões de leitura/escrita para roles do SuperDB (PostgREST)
grant select, insert, update, delete on table public.orcamentos to authenticated, anon;
grant select, insert, update, delete on table public.orcamento_materiais to authenticated, anon;

-- 5. Políticas RLS (mesmo padrão usado nas tabelas sales e clientes do sistema)
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'orcamentos'
      and policyname = 'Allow all actions for authenticated users on orcamentos'
  ) then
    create policy "Allow all actions for authenticated users on orcamentos"
      on public.orcamentos for all to authenticated using (true) with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'orcamentos'
      and policyname = 'Allow all actions for anon users on orcamentos'
  ) then
    create policy "Allow all actions for anon users on orcamentos"
      on public.orcamentos for all to anon using (true) with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'orcamento_materiais'
      and policyname = 'Allow all actions for authenticated users on orcamento_materiais'
  ) then
    create policy "Allow all actions for authenticated users on orcamento_materiais"
      on public.orcamento_materiais for all to authenticated using (true) with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'orcamento_materiais'
      and policyname = 'Allow all actions for anon users on orcamento_materiais'
  ) then
    create policy "Allow all actions for anon users on orcamento_materiais"
      on public.orcamento_materiais for all to anon using (true) with check (true);
  end if;
end $$;

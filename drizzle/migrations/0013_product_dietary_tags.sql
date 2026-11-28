-- Selos explícitos do estabelecimento. Não inferir restrições pelos ingredientes.
alter table public.products
  add column if not exists dietary_tags text[] not null default '{}';

alter table public.products
  add constraint products_dietary_tags_allowed check (
    dietary_tags <@ array[
      'lactose_free', 'gluten_free', 'vegetarian_option',
      'alcohol_free', 'alcohol_free_option'
    ]::text[]
  );

-- Acrescentar a coluna ao fim preserva a definição e as colunas já publicadas.
create or replace view public.public_menu_products as
  select
    p.id, p.tenant_id, p.category_id, p.name, p.description, p.price_cents,
    p.media_url, p.media_type, p.media_gallery, p.modifiers,
    p.is_available, p.is_featured, p.sort_order, p.dietary_tags
  from public.products p
  join public.tenants t on t.id = p.tenant_id
  where t.active and p.is_available;

grant select on public.public_menu_products to anon, authenticated;

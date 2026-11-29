-- Correções da auditoria de 29/11/2026. Aplicar uma vez pelo SQL Editor.
-- Não apaga pratos, contatos, usuários nem eventos existentes.
begin;

-- Funções de trigger são invoker: current_user identifica o chamador real.
create or replace function public.guard_tenant_admin_fields()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if current_user not in ('postgres', 'service_role')
     and not public.has_role(auth.uid(), 'super_admin')
     and (new.id is distinct from old.id
       or new.owner_user_id is distinct from old.owner_user_id
       or new.plan is distinct from old.plan
       or new.active is distinct from old.active
       or new.created_at is distinct from old.created_at) then
    raise exception 'Somente a equipe pode alterar plano, ativação ou proprietário' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.guard_tenant_admin_fields() from public, anon, authenticated;
drop trigger if exists tenants_guard_admin_fields on public.tenants;
create trigger tenants_guard_admin_fields before update on public.tenants
for each row execute function public.guard_tenant_admin_fields();

create or replace function public.guard_moderation()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if current_user in ('postgres', 'service_role') or public.has_role(auth.uid(), 'super_admin') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.media_url is not null or new.media_gallery <> '[]'::jsonb then
      raise exception 'Somente a equipe pode publicar mídia' using errcode = '42501';
    end if;
    new.moderation_status := case
      when new.pending_media_url is not null or new.pending_media_gallery <> '[]'::jsonb
      then 'pending' else 'approved' end;
  else
    if new.media_url is distinct from old.media_url
       or new.media_type is distinct from old.media_type
       or new.media_gallery is distinct from old.media_gallery then
      raise exception 'Somente a equipe pode publicar mídia' using errcode = '42501';
    end if;
    if new.pending_media_url is distinct from old.pending_media_url
       or new.pending_media_type is distinct from old.pending_media_type
       or new.pending_media_gallery is distinct from old.pending_media_gallery then
      new.moderation_status := 'pending';
    else
      new.moderation_status := old.moderation_status;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.guard_moderation() from public, anon, authenticated;
drop trigger if exists products_guard_moderation on public.products;
create trigger products_guard_moderation before insert or update on public.products
for each row execute function public.guard_moderation();

-- Contadores privados por janela: UPSERT serializa chamadas concorrentes.
create schema if not exists bupin_private;
revoke all on schema bupin_private from public, anon, authenticated;
create table if not exists bupin_private.request_limits (
  scope text not null,
  bucket bigint not null,
  hits integer not null,
  expires_at timestamptz not null,
  primary key (scope, bucket)
);
alter table bupin_private.request_limits enable row level security;
revoke all on bupin_private.request_limits from public, anon, authenticated;
create index if not exists request_limits_expiry_idx on bupin_private.request_limits(expires_at);
create or replace function bupin_private.check_request_limit(_scope text, _seconds integer, _max integer)
returns void language plpgsql security definer set search_path = '' as $$
declare _hits integer; _bucket bigint;
begin
  _bucket := floor(extract(epoch from statement_timestamp()) / _seconds)::bigint;
  insert into bupin_private.request_limits(scope, bucket, hits, expires_at)
  values (_scope, _bucket, 1, to_timestamp((_bucket + 1) * _seconds))
  on conflict (scope, bucket) do update set hits = bupin_private.request_limits.hits + 1
  returning hits into _hits;
  if _hits > _max then
    raise exception 'Aguarde alguns instantes antes de tentar novamente' using errcode = 'P0001';
  end if;
  -- Só remove contadores técnicos expirados; nenhum dado de negócio.
  if _hits = 1 then
    delete from bupin_private.request_limits where expires_at < now() - interval '1 day';
  end if;
end $$;
revoke all on function bupin_private.check_request_limit(text,integer,integer) from public, anon, authenticated;

create or replace function bupin_private.guard_public_input()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.created_at := statement_timestamp();
  if tg_table_name = 'leads' then
    if length(trim(new.establishment)) not between 2 and 160
       or length(trim(new.owner)) not between 2 and 120
       or length(new.phone) > 40
       or length(regexp_replace(new.phone, '[^0-9]', '', 'g')) not between 10 and 15
       or length(new.email) > 254 or new.email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
       or length(new.segment) not between 1 and 80 then
      raise exception 'Confira os dados do formulário';
    end if;
    new.status := 'new';
    perform bupin_private.check_request_limit('lead:' || md5(lower(trim(new.email))), 3600, 5);
    perform bupin_private.check_request_limit('leads:all', 3600, 100);
  elsif tg_table_name = 'menu_gate_leads' then
    if not exists(select 1 from public.tenants where id=new.tenant_id and active and menu_gate_enabled) then
      raise exception 'Captação indisponível';
    end if;
    perform bupin_private.check_request_limit('gate:' || new.tenant_id || ':' || md5(new.whatsapp), 3600, 5);
    perform bupin_private.check_request_limit('gate:' || new.tenant_id, 3600, 1000);
  else
    if not exists(select 1 from public.tenants where id=new.tenant_id and active)
       or length(coalesce(new.table_ref,'')) > 80
       or octet_length(new.metadata::text) > 4096
       or (new.duration_ms is not null and new.duration_ms not between 0 and 120000)
       or (new.product_id is not null and not exists(select 1 from public.products where id=new.product_id and tenant_id=new.tenant_id))
       or (new.category_id is not null and not exists(select 1 from public.categories where id=new.category_id and tenant_id=new.tenant_id)) then
      raise exception 'Evento inválido';
    end if;
    perform bupin_private.check_request_limit('events:' || new.tenant_id || ':' || new.session_id, 60, 120);
    perform bupin_private.check_request_limit('events:' || new.tenant_id, 60, 10000);
  end if;
  return new;
end $$;
revoke all on function bupin_private.guard_public_input() from public, anon, authenticated;
drop trigger if exists leads_guard_public_input on public.leads;
create trigger leads_guard_public_input before insert on public.leads
for each row execute function bupin_private.guard_public_input();
drop trigger if exists menu_gate_guard_public_input on public.menu_gate_leads;
create trigger menu_gate_guard_public_input before insert on public.menu_gate_leads
for each row execute function bupin_private.guard_public_input();
drop trigger if exists telemetry_guard_public_input on public.telemetry_events;
create trigger telemetry_guard_public_input before insert on public.telemetry_events
for each row execute function bupin_private.guard_public_input();

create or replace function public.call_waiter(_tenant uuid, _table text, _kind text default 'waiter')
returns uuid language plpgsql security definer set search_path = '' as $$
declare _ref text := trim(coalesce(_table,'')); _id uuid;
begin
  if _kind is null or _kind not in ('waiter','bill','manager') or length(_ref) > 80 then
    raise exception 'Chamada inválida';
  end if;
  if not exists(select 1 from public.tenants where id=_tenant and active) then
    raise exception 'Estabelecimento indisponível';
  end if;
  if _ref <> '' and not exists(select 1 from public.nfc_tags where tenant_id=_tenant and active and trim(table_label)=_ref) then
    raise exception 'Mesa não encontrada';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(_tenant::text || ':' || _ref,0));
  if exists(select 1 from public.waiter_calls where tenant_id=_tenant
    and coalesce(table_ref,'')=_ref and created_at > now()-interval '2 minutes') then
    raise exception 'Aguarde alguns instantes antes de chamar de novo';
  end if;
  perform bupin_private.check_request_limit('waiter:' || _tenant,60,120);
  insert into public.waiter_calls(tenant_id,table_ref,kind) values(_tenant,_ref,_kind) returning id into _id;
  return _id;
end $$;
revoke all on function public.call_waiter(uuid,text,text) from public;
grant execute on function public.call_waiter(uuid,text,text) to anon, authenticated;
revoke insert on public.waiter_calls from anon, authenticated;

create or replace function public.resolve_tag(_code text)
returns table(slug text,table_label text,custom_redirect_url text,active boolean)
language sql stable security definer set search_path = '' as $$
  select t.slug,n.table_label,
    case when n.custom_redirect_url ~* '^https?://[^[:space:]/?#@]+([/?#][^[:space:]]*)?$'
      then n.custom_redirect_url else null end,
    n.active and case when n.custom_redirect_url is not null then
      n.custom_redirect_url ~* '^https?://[^[:space:]/?#@]+([/?#][^[:space:]]*)?$'
      and (n.tenant_id is null or coalesce(t.active,false))
      else coalesce(t.active,false) end
  from public.nfc_tags n left join public.tenants t on t.id=n.tenant_id
  where n.tag_code=lower(trim(_code))
$$;
revoke all on function public.resolve_tag(text) from public;
grant execute on function public.resolve_tag(text) to anon, authenticated;
commit;

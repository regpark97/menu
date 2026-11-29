-- Regressões de segurança com dados fictícios, sempre revertidas.
-- Rodar depois de audit-hardening.sql. Nenhum dado real é modificado.
begin;
insert into public.tenants(id,owner_user_id,slug,name,active,menu_gate_enabled) values
('f0000000-0000-0000-0000-000000000001','f0000000-0000-0000-0000-000000000011','audit-test-one','Auditoria temporária',true,true),
('f0000000-0000-0000-0000-000000000002','f0000000-0000-0000-0000-000000000012','audit-test-two','Auditoria temporária',false,false);
insert into public.nfc_tags(tag_code,tenant_id,table_label,custom_redirect_url,active) values
('audit-external',null,null,'https://example.com/menu',true),
('audit-unsafe',null,null,'javascript:alert(1)',true),
('audit-disabled',null,null,'https://example.com/menu',false),
('audit-inactive-tenant','f0000000-0000-0000-0000-000000000002',null,'https://example.com/menu',true),
('audit-table','f0000000-0000-0000-0000-000000000001','01',null,true);

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"f0000000-0000-0000-0000-000000000011","role":"authenticated"}',true);
do $$
declare _row public.products; _count integer;
begin
  update public.tenants set name='Edição permitida' where slug='audit-test-one';
  get diagnostics _count = row_count;
  if _count <> 1 then raise exception 'Dono não conseguiu editar o nome'; end if;
  begin
    update public.tenants set plan='signature' where slug='audit-test-one';
    raise exception 'Plano foi alterado pelo dono';
  exception when insufficient_privilege then null; end;
  begin
    update public.tenants set active=false where slug='audit-test-one';
    raise exception 'Ativação foi alterada pelo dono';
  exception when insufficient_privilege then null; end;
  begin
    update public.tenants set owner_user_id='f0000000-0000-0000-0000-000000000012' where slug='audit-test-one';
    raise exception 'Dono conseguiu transferir o estabelecimento';
  exception when insufficient_privilege then null; end;
  update public.tenants set name='Não permitido' where slug='audit-test-two';
  get diagnostics _count = row_count;
  if _count <> 0 then raise exception 'Isolamento entre donos falhou'; end if;
  begin
    insert into public.products(tenant_id,name,price_cents,media_url)
    values('f0000000-0000-0000-0000-000000000001','Publicação proibida',1000,'https://example.com/photo.jpg');
    raise exception 'INSERT publicou mídia sem moderação';
  exception when insufficient_privilege then null; end;
  insert into public.products(tenant_id,name,price_cents,pending_media_url,moderation_status)
  values('f0000000-0000-0000-0000-000000000001','Mídia pendente',1000,'https://example.com/pending.jpg','approved')
  returning * into _row;
  if _row.moderation_status <> 'pending' or _row.media_url is not null then
    raise exception 'Mídia pendente foi aprovada pelo dono';
  end if;
  begin
    update public.products set media_url='https://example.com/published.jpg' where id=_row.id;
    raise exception 'UPDATE publicou mídia sem moderação';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Exceção administrativa continua funcionando.
update public.tenants set plan='signature' where slug='audit-test-one';
do $$ begin
  if not exists(select 1 from public.tenants where slug='audit-test-one' and plan='signature') then
    raise exception 'Edição administrativa falhou';
  end if;
  perform bupin_private.check_request_limit('audit-counter',60,1);
  begin
    perform bupin_private.check_request_limit('audit-counter',60,1);
    raise exception 'Contador aceitou excesso' using errcode='XX000';
  exception when raise_exception then null; end;

end $$;

set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
do $$ begin
  if not exists(select 1 from public.resolve_tag('audit-external') where active and slug is null and custom_redirect_url='https://example.com/menu') then
    raise exception 'Tag externa sem vínculo falhou';
  end if;
  if exists(select 1 from public.resolve_tag('audit-unsafe') where active or custom_redirect_url is not null)
    or exists(select 1 from public.resolve_tag('audit-disabled') where active)
    or exists(select 1 from public.resolve_tag('audit-inactive-tenant') where active) then
    raise exception 'Tag bloqueada resolveu destino ativo';
  end if;
  begin
    perform public.call_waiter('f0000000-0000-0000-0000-000000000001','01','invalid');
    raise exception 'Tipo inválido aceito' using errcode='XX000';
  exception when raise_exception then null; end;
  begin
    perform public.call_waiter('f0000000-0000-0000-0000-000000000001','inventada','waiter');
    raise exception 'Mesa inexistente aceita' using errcode='XX000';
  exception when raise_exception then null; end;
  perform public.call_waiter('f0000000-0000-0000-0000-000000000001','01','waiter');
  begin
    perform public.call_waiter('f0000000-0000-0000-0000-000000000001','01','bill');
    raise exception 'Cooldown ignorado' using errcode='XX000';
  exception when raise_exception then null; end;
  -- Formulários normais e telemetria continuam gravando como visitante.
  insert into public.leads(establishment,owner,phone,email,segment)
  values('Teste temporário','Cliente Fictício','11999999999','audit-test@example.com','restaurante');
  insert into public.menu_gate_leads(tenant_id,full_name,whatsapp)
  values('f0000000-0000-0000-0000-000000000001','Cliente Fictício','11999999999');
  insert into public.telemetry_events(tenant_id,session_id,event_type)
  values('f0000000-0000-0000-0000-000000000001',gen_random_uuid(),'session_start');
  begin
    insert into public.telemetry_events(tenant_id,session_id,event_type,metadata)
    values('f0000000-0000-0000-0000-000000000001',gen_random_uuid(),'session_start',jsonb_build_object('oversized',repeat('x',5000)));
    raise exception 'Telemetria excedeu limite de tamanho' using errcode='XX000';
  exception when raise_exception then null; end;
end $$;
reset role;
rollback;
select 'Permissões, moderação, tags, limites e chamadas: testes passaram; dados fictícios revertidos.' as resultado;

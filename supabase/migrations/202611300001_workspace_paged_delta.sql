-- Preserve existing canonical snapshots, row-level policies and legacy writers.
begin;

create or replace function public.apply_workspace_delta(p_payload jsonb, p_delta jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  result jsonb := p_payload;
  field text;
  change jsonb;
  items jsonb;
begin
  if jsonb_typeof(p_delta) <> 'object' then raise exception 'Invalid delta'; end if;
  for field in select jsonb_array_elements_text(coalesce(p_delta->'remove', '[]')) loop
    result := result - field;
  end loop;
  result := result || coalesce(p_delta->'set', '{}');
  for field, change in select * from jsonb_each(coalesce(p_delta->'arrays', '{}')) loop
    if jsonb_typeof(result->field) <> 'array' then raise exception 'Invalid array section'; end if;
    -- Preserve unchanged records and their order. IDs are compared as text (legacy numeric IDs included).
    select coalesce(jsonb_agg(item order by position), '[]') into items
    from jsonb_array_elements(result->field) with ordinality as old(item, position)
    where not exists (select 1 from jsonb_array_elements_text(coalesce(change->'remove', '[]')) as removed(id) where id = item->>'id')
      and not exists (select 1 from jsonb_array_elements(coalesce(change->'upsert', '[]')) as added(value) where value->>'id' = item->>'id');
    items := items || coalesce(change->'upsert', '[]');
    if change ? 'order' then
      select coalesce(jsonb_agg(item order by requested.position), '[]') into items
      from jsonb_array_elements_text(change->'order') with ordinality requested(id, position)
      join jsonb_array_elements(items) existing(item) on item->>'id' = requested.id;
    else
      -- An update alone must not move the modified item to the end.
      select coalesce(jsonb_agg(coalesce(replacement.item, old.item) order by old.position), '[]') into items
      from jsonb_array_elements(result->field) with ordinality old(item, position)
      left join lateral (select value as item from jsonb_array_elements(coalesce(change->'upsert', '[]')) where value->>'id' = old.item->>'id') replacement on true;
    end if;
    result := jsonb_set(result, array[field], items);
  end loop;
  return result;
end $$;

create or replace function public.read_workspace_page(
  p_workspace_id text, p_brand_id text default null, p_section text default null,
  p_offset integer default 0, p_limit integer default 250, p_expected timestamptz default null
) returns jsonb language plpgsql security invoker set search_path = public as $$
declare doc jsonb; version timestamptz; result jsonb; counts jsonb;
begin
  if p_brand_id is null then
    select payload, updated_at into doc, version from public.workspace_snapshots where workspace_id = p_workspace_id;
  else
    select payload, updated_at into doc, version from public.brand_scoped_snapshots where workspace_id = p_workspace_id and brand_id = p_brand_id;
  end if;
  if not found then return null; end if;
  if p_expected is not null and version <> p_expected then return jsonb_build_object('status','conflict','updated_at',version); end if;
  if p_section is null then
    -- Small sections travel with the header; large lists use bounded requests.
    select coalesce(jsonb_object_agg(key,value), '{}') into result from jsonb_each(doc)
      where case when jsonb_typeof(value) = 'array' then jsonb_array_length(value) <= 250 else true end;
    select coalesce(jsonb_object_agg(key,jsonb_array_length(value)), '{}') into counts from jsonb_each(doc)
      where case when jsonb_typeof(value) = 'array' then jsonb_array_length(value) > 250 else false end;
    return jsonb_build_object('payload',result,'arrays',counts,'updated_at',version);
  end if;
  if p_offset < 0 or p_limit < 1 or p_limit > 250 then raise exception 'Invalid page size'; end if;
  if jsonb_typeof(doc->p_section) is distinct from 'array' then raise exception 'Unknown list'; end if;
  select coalesce(jsonb_agg(value order by position), '[]') into result
    from jsonb_array_elements(doc->p_section) with ordinality list(value,position)
    where position > p_offset and position <= p_offset + p_limit;
  return jsonb_build_object('items',result,'updated_at',version);
end $$;

create or replace function public.patch_workspace_snapshot(
  p_workspace_id text, p_brand_id text, p_expected timestamptz, p_delta jsonb
) returns jsonb language plpgsql security invoker set search_path = public as $$
declare doc jsonb; version timestamptz; next_version timestamptz;
begin
  if p_expected is null then raise exception 'Expected version required'; end if;
  if p_brand_id is null then
    select payload, updated_at into doc, version from public.workspace_snapshots where workspace_id = p_workspace_id for update;
  else
    select payload, updated_at into doc, version from public.brand_scoped_snapshots where workspace_id = p_workspace_id and brand_id = p_brand_id for update;
  end if;
  if not found or version <> p_expected then return jsonb_build_object('status','conflict','updated_at',version); end if;
  doc := public.apply_workspace_delta(doc, p_delta);
  next_version := greatest(clock_timestamp(), version + interval '1 microsecond');
  if p_brand_id is null then
    update public.workspace_snapshots set payload = doc, updated_at = next_version where workspace_id = p_workspace_id;
  else
    update public.brand_scoped_snapshots set payload = doc, updated_at = next_version where workspace_id = p_workspace_id and brand_id = p_brand_id;
  end if;
  if not found then raise exception 'Snapshot write not permitted' using errcode = '42501'; end if;
  return jsonb_build_object('status','saved','updated_at',next_version);
end $$;

revoke all on function public.apply_workspace_delta(jsonb,jsonb) from public, anon;
revoke all on function public.read_workspace_page(text,text,text,integer,integer,timestamptz) from public, anon;
revoke all on function public.patch_workspace_snapshot(text,text,timestamptz,jsonb) from public, anon;
grant execute on function public.apply_workspace_delta(jsonb,jsonb) to authenticated, service_role;
grant execute on function public.read_workspace_page(text,text,text,integer,integer,timestamptz) to authenticated, service_role;
grant execute on function public.patch_workspace_snapshot(text,text,timestamptz,jsonb) to authenticated, service_role;

commit;

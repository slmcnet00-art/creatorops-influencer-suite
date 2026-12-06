begin;

-- Hashes are change detectors, not authorization tokens. Every read still uses RLS.
create or replace function public.read_workspace_manifest(
  p_workspace_id text, p_brand_id text default null, p_known jsonb default '{}'::jsonb
) returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  doc jsonb; version timestamptz; field text; value jsonb; digest text;
  changes jsonb := '{}'; hashes jsonb := '{}'; lists jsonb := '{}'; chunks jsonb;
begin
  if p_brand_id is null then
    select payload, updated_at into doc, version from public.workspace_snapshots where workspace_id = p_workspace_id;
  else
    select payload, updated_at into doc, version from public.brand_scoped_snapshots where workspace_id = p_workspace_id and brand_id = p_brand_id;
  end if;
  if not found then return null; end if;
  for field, value in select * from jsonb_each(doc) loop
    digest := md5(value::text);
    hashes := hashes || jsonb_build_object(field,digest);
    if (case when jsonb_typeof(value) = 'array' then jsonb_array_length(value) > 250 else false end) then
      select coalesce(jsonb_agg(page_hash order by page), '[]') into chunks from (
        select (position - 1) / 250 as page, md5(jsonb_agg(item order by position)::text) as page_hash
        from jsonb_array_elements(value) with ordinality entries(item,position)
        group by (position - 1) / 250
      ) pages;
      lists := lists || jsonb_build_object(field,jsonb_build_object('count',jsonb_array_length(value),'pages',chunks));
    elsif p_known->>field is distinct from digest then
      changes := changes || jsonb_build_object(field,value);
    end if;
  end loop;
  return jsonb_build_object('payload',changes,'hashes',hashes,'lists',lists,'updated_at',version);
end $$;

revoke all on function public.read_workspace_manifest(text,text,jsonb) from public, anon;
grant execute on function public.read_workspace_manifest(text,text,jsonb) to authenticated, service_role;
commit;

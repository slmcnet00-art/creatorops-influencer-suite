-- CreatorOps: 첫 Owner 지정 (새 데이터베이스에서 한 번만 실행)
--
-- 가입한 계정은 모두 'Client / invited' 상태로 만들어지고, 역할 변경은 기존 Owner·Admin만
-- 할 수 있습니다. 그래서 새 데이터베이스에는 첫 Owner를 직접 지정해야 합니다.
--
-- 순서
--   1) schema.sql 을 적용한다.
--   2) 앱에서 Owner가 될 이메일로 가입하고 이메일 인증을 마친다.
--   3) 아래 '여기에-이메일' 을 그 이메일로 바꿔 Supabase SQL Editor에서 실행한다.
--
-- 이미 활성 Owner가 있는 워크스페이스에서는 아무것도 바꾸지 않고 오류로 끝납니다.

do $$
declare
  owner_email text := '여기에-이메일';
  target_workspace text := 'miping-main';
  owner_user uuid;
begin
  if exists (
    select 1 from public.workspace_members
    where workspace_id = target_workspace and role = 'Owner' and status = 'active'
  ) then
    raise exception '이미 활성 Owner가 있습니다. 역할 변경은 관리자 화면에서 하세요.';
  end if;

  select id into owner_user from auth.users where lower(email) = lower(owner_email);
  if owner_user is null then
    raise exception '% 로 가입한 계정이 없습니다. 먼저 앱에서 가입하세요.', owner_email;
  end if;

  insert into public.workspace_members (workspace_id, user_id, role, invited_email, status)
  values (target_workspace, owner_user, 'Owner', owner_email, 'active')
  on conflict (workspace_id, user_id) do update set role = 'Owner', status = 'active';
end $$;

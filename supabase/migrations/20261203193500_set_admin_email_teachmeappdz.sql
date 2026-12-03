-- ==============================================================================
-- Migration: Transfer Admin privileges strictly to teachmeappdz@gmail.com
--            and revoke legacy demo admin account (admin@demo.com)
-- ==============================================================================

-- 1. Update public.is_admin() to strictly check public.profiles.role = 'admin'
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = auth.uid()
      and p.role = 'admin'
  );
$$;

grant execute on function public.is_admin() to anon, authenticated;

-- 2. Demote legacy demo admin account so no student can stumble into Admin Console
update public.profiles
set role = 'student'
where user_id in (
  select id from auth.users where lower(email) = 'admin@demo.com'
);

-- 3. Promote teachmeappdz@gmail.com to admin
insert into public.profiles (user_id, full_name, role)
select id, coalesce(raw_user_meta_data ->> 'full_name', 'Teach Me Admin'), 'admin'
from auth.users
where lower(email) = 'teachmeappdz@gmail.com'
on conflict (user_id) do update set role = 'admin';

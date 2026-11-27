create table if not exists public.profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    username text not null unique,
    email text not null,
    full_name text not null,
    department text,
    role text not null default 'user'
        check (role in ('user', 'approver', 'manager', 'admin')),
    date_hired date,
    phone text,
    position text,
    bio text,
    preferences jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.leave_requests (
    id uuid primary key default gen_random_uuid(),
    request_id text not null unique,
    user_id uuid not null references public.profiles (id) on delete cascade,
    username text not null,
    full_name text not null,
    department text not null,
    leave_type text not null,
    start_date date not null,
    end_date date not null,
    days integer not null check (days > 0),
    reason text not null,
    request_date date not null default current_date,
    status text not null default 'pending'
        check (status in ('pending', 'approved', 'rejected')),
    is_retroactive boolean not null default false,
    processed_at timestamptz,
    processed_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (end_date >= start_date)
);

create table if not exists public.app_settings (
    key text primary key,
    value jsonb not null default '{}'::jsonb,
    updated_at timestamptz not null default now()
);

alter table public.profiles
    add column if not exists username text;

alter table public.leave_requests
    add column if not exists username text;

alter table public.leave_requests
    add column if not exists processed_by uuid
    references public.profiles (id) on delete set null;

update public.profiles
set username = lower(trim(split_part(email, '@', 1)))
where username is null or btrim(username) = '';

do $$
begin
    if exists (
        select 1
        from public.profiles
        where username is null or btrim(username) = ''
    ) then
        raise exception 'Could not create usernames for every profile; check that each profile has an email address.';
    end if;

    if exists (
        select lower(username)
        from public.profiles
        group by lower(username)
        having count(*) > 1
    ) then
        raise exception 'Multiple profiles map to the same username; assign unique usernames before continuing.';
    end if;
end;
$$;

alter table public.profiles
    alter column username set not null;

create unique index if not exists profiles_username_key
    on public.profiles (username);

update public.leave_requests request
set username = profile.username
from public.profiles profile
where request.user_id = profile.id
  and (request.username is null or btrim(request.username) = '');

create or replace function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
    select role from public.profiles where id = (select auth.uid())
$$;

create or replace function public.has_approval_role()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(public.current_profile_role() in ('admin', 'manager', 'approver'), false)
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(public.current_profile_role() = 'admin', false)
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    profile_username text;
begin
    profile_username := lower(trim(coalesce(
        new.raw_user_meta_data ->> 'username',
        split_part(new.email, '@', 1)
    )));

    insert into public.profiles (id, username, email, full_name, department, date_hired)
    values (
        new.id,
        profile_username,
        new.email,
        coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), profile_username),
        nullif(trim(new.raw_user_meta_data ->> 'department'), ''),
        nullif(new.raw_user_meta_data ->> 'date_hired', '')::date
    );

    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute procedure public.create_profile_for_new_user();

create or replace function public.update_profile_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if new.email is distinct from old.email then
        update public.profiles
        set email = new.email
        where id = new.id;
    end if;
    return new;
end;
$$;

drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated
    after update of email on auth.users
    for each row execute procedure public.update_profile_email();

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
    before update on public.profiles
    for each row execute procedure public.set_updated_at();

drop trigger if exists leave_requests_set_updated_at on public.leave_requests;
create trigger leave_requests_set_updated_at
    before update on public.leave_requests
    for each row execute procedure public.set_updated_at();

drop trigger if exists app_settings_set_updated_at on public.app_settings;
create trigger app_settings_set_updated_at
    before update on public.app_settings
    for each row execute procedure public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.leave_requests enable row level security;
alter table public.app_settings enable row level security;

drop policy if exists "profiles_select_self_or_approver" on public.profiles;
create policy "profiles_select_self_or_approver"
    on public.profiles for select to authenticated
    using (id = (select auth.uid()) or (select public.has_approval_role()));

drop policy if exists "profiles_update_self_or_admin" on public.profiles;
create policy "profiles_update_self_or_admin"
    on public.profiles for update to authenticated
    using (id = (select auth.uid()) or (select public.is_admin()))
    with check (
        (id = (select auth.uid()) and role = (select public.current_profile_role()))
        or (select public.is_admin())
    );

drop policy if exists "leave_requests_select_owner_or_approver" on public.leave_requests;
create policy "leave_requests_select_owner_or_approver"
    on public.leave_requests for select to authenticated
    using (user_id = (select auth.uid()) or (select public.has_approval_role()));

drop policy if exists "leave_requests_insert_owner_or_admin" on public.leave_requests;
create policy "leave_requests_insert_owner_or_admin"
    on public.leave_requests for insert to authenticated
    with check (
        (user_id = (select auth.uid())
            and username = (select username from public.profiles where id = (select auth.uid()))
            and status = 'pending'
            and processed_by is null)
        or (select public.is_admin())
    );

drop policy if exists "leave_requests_update_approver" on public.leave_requests;
create policy "leave_requests_update_approver"
    on public.leave_requests for update to authenticated
    using ((select public.has_approval_role()))
    with check ((select public.has_approval_role()));

drop policy if exists "leave_requests_delete_owner_pending_or_admin" on public.leave_requests;

drop policy if exists "app_settings_select_authenticated" on public.app_settings;
create policy "app_settings_select_authenticated"
    on public.app_settings for select to authenticated
    using (true);

drop policy if exists "app_settings_manage_admin" on public.app_settings;
create policy "app_settings_manage_admin"
    on public.app_settings for all to authenticated
    using ((select public.is_admin()))
    with check ((select public.is_admin()));

revoke all on public.profiles, public.leave_requests, public.app_settings from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, department, date_hired, phone, position, bio, preferences, role)
    on public.profiles to authenticated;
grant select on public.leave_requests to authenticated;
grant insert (request_id, user_id, username, full_name, department, leave_type,
    start_date, end_date, days, reason, request_date, status, is_retroactive, processed_at, processed_by)
    on public.leave_requests to authenticated;
grant update (status, processed_at, processed_by) on public.leave_requests to authenticated;
grant select, insert, update, delete on public.app_settings to authenticated;

revoke all on function public.current_profile_role() from public, anon;
revoke all on function public.has_approval_role() from public, anon;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.current_profile_role() to authenticated;
grant execute on function public.has_approval_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant usage on schema public to authenticated;
revoke all on function public.create_profile_for_new_user() from public, anon, authenticated;
revoke all on function public.update_profile_email() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;

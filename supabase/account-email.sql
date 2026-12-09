-- Additive upgrade for the existing portal. Existing hashes, emails (if already set),
-- sessions and records are not replaced. Execute as one transaction.
alter table public.portal_users
  add column email text,
  add column email_verified_at timestamptz,
  add column invite_pending boolean not null default false,
  add constraint portal_email_format check (email is null or
    (email = lower(btrim(email)) and length(email) between 3 and 254)),
  add constraint portal_email_state check ((email_verified_at is null or email is not null)
    and (not invite_pending or (email is not null and email_verified_at is null)));
create unique index portal_account_email_unique on public.portal_users (email) where email is not null;
alter table public.portal_users alter column password_hash set default '!invite',
  add constraint portal_invite_password check ((password_hash='!invite')=invite_pending);
-- Even previous deployments using the API role may only edit profile metadata directly.
revoke insert,update on public.portal_users from service_role;
grant insert(username,name,email,invite_pending),update(username,name,avatar) on public.portal_users to service_role;
create schema rautefaq_private;
revoke all on schema rautefaq_private from public,anon,authenticated;
grant usage on schema rautefaq_private to service_role;
-- Old sessions continue to work. Only a new login can start compulsory enrollment.
alter table public.portal_sessions add column email_setup_required boolean not null default false;

create table public.portal_account_links (
  user_id uuid not null references public.portal_users(id) on delete cascade,
  purpose text not null check (purpose in ('link','invite','reset')),
  email text not null,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  issued_at timestamptz not null, expires_at timestamptz not null,
  primary key (user_id,purpose)
);
alter table public.portal_account_links enable row level security;
revoke all on public.portal_account_links from public, anon, authenticated;
grant select,insert,update,delete on public.portal_account_links to service_role;

-- Check the exact hash again while holding the same row lock used by password changes.
-- A concurrent login verified with an old password cannot open a session after a reset.
create function public.portal_open_user_session(p_user uuid,p_old_hash text,p_token_hash text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare u public.portal_users%rowtype;
begin
 select * into u from public.portal_users where id=p_user for update;
 if not found or u.invite_pending or u.password_hash is distinct from p_old_hash then return false; end if;
 insert into public.portal_sessions(token_hash,user_id,expires_at,email_setup_required)
 values(p_token_hash,u.id,now()+interval '24 hours',u.email_verified_at is null);
 return true;
end $$;

create function rautefaq_private.change_my_password(p_session_hash text,p_old_hash text,p_new_hash text)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid;
begin
 select u.id into uid from public.portal_users u join public.portal_sessions s on s.user_id=u.id
 where s.token_hash=p_session_hash and s.expires_at>now() and u.password_hash=p_old_hash and not u.invite_pending
 for update of u;
 if not found then return false; end if;
 perform 1 from public.portal_sessions where token_hash=p_session_hash and user_id=uid and expires_at>now() for update;
 if not found then return false; end if;
 update public.portal_users set password_hash=p_new_hash where id=uid;
 delete from public.portal_account_links where user_id=uid;
 delete from public.portal_sessions where user_id=uid;
 return true;
end $$;

create function public.portal_issue_account_link(p_purpose text,p_email text,p_digest text,p_user uuid,
 p_session_hash text,p_old_hash text)
returns text language plpgsql security invoker set search_path='' as $$
declare u public.portal_users%rowtype; n integer;
begin
 if p_purpose='reset' then
  select * into u from public.portal_users where email=p_email and email_verified_at is not null
   and not invite_pending for update;
 elsif p_purpose in ('invite','link') then
  select * into u from public.portal_users where id=p_user for update;
 else return 'invalid';
 end if;
 if u.id is null then return 'invalid'; end if;
 if p_purpose='invite' and (not u.invite_pending or u.email is distinct from p_email) then return 'invalid'; end if;
 if p_purpose='link' then
  if u.invite_pending or u.email_verified_at is not null or u.password_hash is distinct from p_old_hash then return 'invalid'; end if;
  perform 1 from public.portal_sessions where token_hash=p_session_hash and user_id=u.id and expires_at>now() for update;
  if not found then return 'invalid'; end if;
  if exists(select 1 from public.portal_users where email=p_email and id<>u.id) then return 'unavailable'; end if;
 end if;
 insert into public.portal_account_links as l(user_id,purpose,email,token_hash,issued_at,expires_at)
 values(u.id,p_purpose,p_email,p_digest,now(),now()+case when p_purpose='invite' then interval '24 hours' else interval '30 minutes' end)
 on conflict (user_id,purpose) do update set email=excluded.email,token_hash=excluded.token_hash,
   issued_at=excluded.issued_at,expires_at=excluded.expires_at where l.issued_at<=now()-interval '1 minute';
 get diagnostics n=row_count;
 return case when n=1 then 'issued' else 'cooldown' end;
end $$;

create function rautefaq_private.consume_account_link(p_purpose text,p_digest text,p_new_hash text)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid; u public.portal_users%rowtype; target text;
begin
 if p_purpose not in ('link','invite','reset') or ((p_purpose='link')<>(p_new_hash is null)) then return false; end if;
 select user_id into uid from public.portal_account_links where token_hash=p_digest and purpose=p_purpose;
 if not found then return false; end if;
 -- Same lock order for issuance, consumption, login and password changes.
 select * into u from public.portal_users where id=uid for update;
 if not found then return false; end if;
 delete from public.portal_account_links where user_id=uid and purpose=p_purpose and token_hash=p_digest
   and expires_at>clock_timestamp() returning email into target;
 if not found then return false; end if;
 if p_purpose='link' then
  if u.invite_pending or u.email_verified_at is not null then return false; end if;
  begin
   update public.portal_users set email=target,email_verified_at=now() where id=uid;
  exception when unique_violation then return false; end;
 else
  if u.email is distinct from target then return false; end if;
  if p_purpose='invite' and not u.invite_pending then return false; end if;
  if p_purpose='reset' and (u.invite_pending or u.email_verified_at is null) then return false; end if;
  update public.portal_users set password_hash=p_new_hash,invite_pending=false,
    email_verified_at=coalesce(email_verified_at,now()) where id=uid;
  delete from public.portal_sessions where user_id=uid;
 end if;
 delete from public.portal_account_links where user_id=uid;
 return true;
end $$;

-- The only privileged writes require either a live portal session and the original hash,
-- or the digest of a live, purpose-bound mailbox token. Neither accepts a target user ID.
revoke all on function rautefaq_private.change_my_password(text,text,text),
 rautefaq_private.consume_account_link(text,text,text) from public,anon,authenticated;
grant execute on function rautefaq_private.change_my_password(text,text,text),
 rautefaq_private.consume_account_link(text,text,text) to service_role;
create function public.portal_change_my_password(p_session_hash text,p_old_hash text,p_new_hash text)
returns boolean language sql security invoker set search_path='' as $$
 select rautefaq_private.change_my_password(p_session_hash,p_old_hash,p_new_hash)
$$;
create function public.portal_consume_account_link(p_purpose text,p_digest text,p_new_hash text)
returns boolean language sql security invoker set search_path='' as $$
 select rautefaq_private.consume_account_link(p_purpose,p_digest,p_new_hash)
$$;

revoke all on function public.portal_open_user_session(uuid,text,text),
 public.portal_change_my_password(text,text,text),public.portal_issue_account_link(text,text,text,uuid,text,text),
 public.portal_consume_account_link(text,text,text) from public,anon,authenticated;
grant execute on function public.portal_open_user_session(uuid,text,text),
 public.portal_change_my_password(text,text,text),public.portal_issue_account_link(text,text,text,uuid,text,text),
 public.portal_consume_account_link(text,text,text) to service_role;
notify pgrst, 'reload schema';

-- Initial schema for a NEW dedicated Supabase project. Run once, in a transaction.
-- Application data lives outside the exposed public schema. Clients have no table grants.
begin;
create schema if not exists retreat;
revoke all on schema retreat from public, anon;
grant usage on schema retreat to authenticated;

create table retreat.organisations(id uuid primary key default gen_random_uuid(),name text not null check(length(trim(name)) between 2 and 120),created_at timestamptz not null default now());
create table retreat.memberships(organisation_id uuid not null references retreat.organisations(id),user_id uuid not null references auth.users(id),role text not null check(role in ('owner','admin','finance','gate')),primary key(organisation_id,user_id));
create index memberships_user on retreat.memberships(user_id);
create table retreat.events(id uuid primary key default gen_random_uuid(),organisation_id uuid not null references retreat.organisations(id),name text not null check(length(trim(name)) between 2 and 160),venue text not null default '',starts_on date not null,ends_on date not null,capacity integer not null check(capacity between 1 and 10000),price_kobo bigint not null check(price_kobo between 0 and 100000000),check(ends_on>=starts_on and ends_on-starts_on<31));
create index events_org on retreat.events(organisation_id);
create table retreat.branches(id uuid primary key default gen_random_uuid(),organisation_id uuid not null references retreat.organisations(id),name text not null check(length(trim(name)) between 2 and 120),unique(organisation_id,name));
create table retreat.orders(id uuid primary key, event_id uuid not null references retreat.events(id),branch_id uuid not null references retreat.branches(id),contact_name text not null check(length(trim(contact_name)) between 2 and 120),total_kobo bigint not null check(total_kobo>=0),created_at timestamptz not null default now());
create index orders_event on retreat.orders(event_id);
create table retreat.attendees(id uuid primary key default gen_random_uuid(),order_id uuid not null references retreat.orders(id),name text not null check(length(trim(name)) between 2 and 120),category text not null check(category in ('Participant','Volunteer','Leader')),code text not null unique default gen_random_uuid()::text);
create index attendees_order on retreat.attendees(order_id);
create table retreat.payments(id uuid primary key,organisation_id uuid not null references retreat.organisations(id),order_id uuid not null references retreat.orders(id),amount_kobo bigint not null check(amount_kobo between 1 and 1000000000),reference text not null check(length(trim(reference)) between 3 and 160),status text not null default 'pending' check(status in ('pending','approved','rejected')),note text not null check(length(trim(note)) between 3 and 500),recorded_by uuid not null references auth.users(id),reviewed_by uuid references auth.users(id),created_at timestamptz not null default now(),unique(organisation_id,reference));
create index payments_order on retreat.payments(order_id);
create table retreat.checkins(id uuid primary key,attendee_id uuid not null references retreat.attendees(id),event_id uuid not null references retreat.events(id),day date not null,operator_id uuid not null references auth.users(id),created_at timestamptz not null default now(),unique(attendee_id,day));
create index checkins_event on retreat.checkins(event_id,day);
create table retreat.audit(id uuid primary key default gen_random_uuid(),organisation_id uuid not null references retreat.organisations(id),actor_id uuid not null references auth.users(id),action text not null,created_at timestamptz not null default now());
create index audit_org on retreat.audit(organisation_id,created_at desc);
alter table retreat.organisations enable row level security;
alter table retreat.memberships enable row level security;
alter table retreat.events enable row level security;
alter table retreat.branches enable row level security;
alter table retreat.orders enable row level security;
alter table retreat.attendees enable row level security;
alter table retreat.payments enable row level security;
alter table retreat.checkins enable row level security;
alter table retreat.audit enable row level security;
revoke all on all tables in schema retreat from public,anon,authenticated;

-- Private security-definer entry point: every operation checks a live membership.
-- Not exposed by PostgREST. The public wrapper is security invoker.
create function retreat.api(operation text,payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid(); org uuid; actor_role text; result jsonb; entity uuid;
 ev retreat.events; ord retreat.orders; pay retreat.payments; person retreat.attendees;
 names jsonb; n integer; paid bigint; admission_day date; count_now integer;
begin
 if actor is null then raise exception 'Sign in to continue'; end if;
 if operation='organisations' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'role',m.role) order by o.name) from retreat.organisations o join retreat.memberships m on m.organisation_id=o.id where m.user_id=actor),'[]'::jsonb);
 end if;
 if operation='create_organisation' then
  if (select count(*) from retreat.memberships where user_id=actor and role='owner')>=5 then raise exception 'Organisation limit reached'; end if;
  insert into retreat.organisations(name) values(trim(payload->>'name')) returning id into org;
  insert into retreat.memberships values(org,actor,'owner');
  insert into retreat.audit(organisation_id,actor_id,action) values(org,actor,'Organisation created');
  return jsonb_build_object('id',org);
 end if;
 org := (payload->>'organisation_id')::uuid;
 select role into actor_role from retreat.memberships where organisation_id=org and user_id=actor;
 if actor_role is null then raise exception 'Organisation access denied'; end if;

 if operation='snapshot' then
  return jsonb_build_object(
   'organisation',(select jsonb_build_object('id',id,'name',name) from retreat.organisations where id=org),
   'role',actor_role,
   'events',coalesce((select jsonb_agg(to_jsonb(e) order by starts_on desc) from retreat.events e where organisation_id=org),'[]'::jsonb),
   'branches',coalesce((select jsonb_agg(to_jsonb(b) order by name) from retreat.branches b where organisation_id=org),'[]'::jsonb),
   'orders',case when actor_role='gate' then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(o)) from retreat.orders o join retreat.events e on e.id=o.event_id where e.organisation_id=org),'[]'::jsonb) end,
   'attendees',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'event_id',o.event_id,'branch_id',o.branch_id,'order_id',case when actor_role='gate' then null else o.id end,'name',a.name,'category',a.category,'code',a.code,'eligible',o.total_kobo<=coalesce((select sum(p.amount_kobo) from retreat.payments p where p.order_id=o.id and p.status='approved'),0))) from retreat.attendees a join retreat.orders o on o.id=a.order_id join retreat.events e on e.id=o.event_id where e.organisation_id=org),'[]'::jsonb),
   'payments',case when actor_role='gate' then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc) from retreat.payments p where p.organisation_id=org),'[]'::jsonb) end,
   'checkins',coalesce((select jsonb_agg(to_jsonb(c)) from retreat.checkins c join retreat.events e on e.id=c.event_id where e.organisation_id=org),'[]'::jsonb),
   'audit',case when actor_role='gate' then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(a)) from (select id,action,created_at from retreat.audit where organisation_id=org order by created_at desc limit 50) a),'[]'::jsonb) end
  );
 end if;

 if operation='create_event' then
  if actor_role not in ('owner','admin') then raise exception 'Administrator access required'; end if;
  insert into retreat.events(organisation_id,name,venue,starts_on,ends_on,capacity,price_kobo) values(org,trim(payload->>'name'),trim(payload->>'venue'),(payload->>'starts_on')::date,(payload->>'ends_on')::date,(payload->>'capacity')::integer,(payload->>'price_kobo')::bigint) returning id into entity;
 elsif operation='create_branch' then
  if actor_role not in ('owner','admin') then raise exception 'Administrator access required'; end if;
  insert into retreat.branches(organisation_id,name) values(org,trim(payload->>'name')) returning id into entity;
 elsif operation='register_group' then
  if actor_role not in ('owner','admin') then raise exception 'Administrator access required'; end if;
  select * into ev from retreat.events where id=(payload->>'event_id')::uuid and organisation_id=org for update;
  if ev.id is null then raise exception 'Event not found'; end if;
  if not exists(select 1 from retreat.branches where id=(payload->>'branch_id')::uuid and organisation_id=org) then raise exception 'Branch not found'; end if;
  names:=payload->'attendees'; n:=jsonb_array_length(names);
  if n is null or n<1 or n>100 then raise exception 'Register between 1 and 100 people per group'; end if;
  entity:=(payload->>'request_id')::uuid;
  -- Retry before capacity check: the same request must never create a second order.
  if exists(select 1 from retreat.orders where id=entity and event_id=ev.id) then return jsonb_build_object('id',entity,'replayed',true); end if;
  select count(*) into count_now from retreat.attendees a join retreat.orders o on o.id=a.order_id where o.event_id=ev.id;
  if count_now+n>ev.capacity then raise exception 'This group exceeds the remaining event capacity'; end if;
  insert into retreat.orders(id,event_id,branch_id,contact_name,total_kobo) values(entity,ev.id,(payload->>'branch_id')::uuid,trim(payload->>'contact_name'),ev.price_kobo*n);
  insert into retreat.attendees(order_id,name,category) select entity,trim(x->>'name'),coalesce(x->>'category','Participant') from jsonb_array_elements(names) x;
 elsif operation='record_payment' then
  if actor_role not in ('owner','admin','finance') then raise exception 'Finance access required'; end if;
  select o.* into ord from retreat.orders o join retreat.events e on e.id=o.event_id where o.id=(payload->>'order_id')::uuid and e.organisation_id=org for update of o;
  if ord.id is null then raise exception 'Order not found'; end if;
  entity:=(payload->>'request_id')::uuid;
  if exists(select 1 from retreat.payments where id=entity and organisation_id=org) then return jsonb_build_object('id',entity,'replayed',true); end if;
  insert into retreat.payments(id,organisation_id,order_id,amount_kobo,reference,note,recorded_by) values(entity,org,ord.id,(payload->>'amount_kobo')::bigint,trim(payload->>'reference'),trim(payload->>'note'),actor);
 elsif operation='review_payment' then
  if actor_role not in ('owner','finance') then raise exception 'Owner or finance reviewer required'; end if;
  select * into pay from retreat.payments where id=(payload->>'payment_id')::uuid and organisation_id=org;
  if pay.id is null then raise exception 'Payment not found'; end if;
  perform 1 from retreat.orders where id=pay.order_id for update;
  select * into pay from retreat.payments where id=pay.id for update;
  if payload->>'status' not in ('approved','rejected') then raise exception 'Invalid review decision'; end if;
  if pay.status<>'pending' then
   if pay.status=payload->>'status' then return jsonb_build_object('id',pay.id,'replayed',true); end if;
   raise exception 'Payment already reviewed';
  end if;
  if length(trim(coalesce(payload->>'reason','')))<3 then raise exception 'A review note is required'; end if;
  update retreat.payments set status=payload->>'status',reviewed_by=actor,note=note||' | Review: '||left(trim(payload->>'reason'),500) where id=pay.id;
  entity:=pay.id;
 elsif operation='checkin' then
  if actor_role not in ('owner','admin','gate') then raise exception 'Gate access required'; end if;
  select a.* into person from retreat.attendees a join retreat.orders o on o.id=a.order_id join retreat.events e on e.id=o.event_id where a.id=(payload->>'attendee_id')::uuid and e.organisation_id=org;
  if person.id is null then raise exception 'Attendee not found'; end if;
  select * into ord from retreat.orders where id=person.order_id for update;
  select * into ev from retreat.events where id=ord.event_id;
  if ev.id<>(payload->>'event_id')::uuid then raise exception 'Ticket belongs to another event'; end if;
  admission_day:=(payload->>'day')::date;
  if admission_day is null or admission_day<ev.starts_on or admission_day>ev.ends_on then raise exception 'Invalid event day'; end if;
  select coalesce(sum(amount_kobo),0) into paid from retreat.payments where order_id=ord.id and status='approved';
  if paid<ord.total_kobo then raise exception 'Group payment has not been fully approved'; end if;
  entity:=(payload->>'request_id')::uuid;
  if exists(select 1 from retreat.checkins where id=entity and attendee_id=person.id and day=admission_day) then return jsonb_build_object('status','accepted','replayed',true); end if;
  if exists(select 1 from retreat.checkins where attendee_id=person.id and day=admission_day) then return jsonb_build_object('status','duplicate'); end if;
  insert into retreat.checkins(id,attendee_id,event_id,day,operator_id) values(entity,person.id,ev.id,admission_day,actor);
 elsif operation='add_member' then
  if actor_role<>'owner' then raise exception 'Owner access required'; end if;
  if payload->>'role' not in ('admin','finance','gate') then raise exception 'Invalid staff role'; end if;
  select id into entity from auth.users where lower(email)=lower(trim(payload->>'email')) and email_confirmed_at is not null;
  if entity is null then raise exception 'Staff member must first create and confirm an account'; end if;
  if entity=actor then raise exception 'You cannot change your own owner role'; end if;
  if exists(select 1 from retreat.memberships where organisation_id=org and user_id=entity and role='owner') then raise exception 'Owner role cannot be changed here'; end if;
  insert into retreat.memberships values(org,entity,payload->>'role') on conflict(organisation_id,user_id) do update set role=excluded.role;
 else raise exception 'Unknown operation';
 end if;
 insert into retreat.audit(organisation_id,actor_id,action) values(org,actor,operation||' · '||entity::text);
 return jsonb_build_object('id',entity,'status','accepted');
end;$$;
revoke all on function retreat.api(text,jsonb) from public,anon,authenticated;
grant execute on function retreat.api(text,jsonb) to authenticated;
create function public.retreat_api(operation text,payload jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$ select retreat.api(operation,payload); $$;
revoke all on function public.retreat_api(text,jsonb) from public,anon;
grant execute on function public.retreat_api(text,jsonb) to authenticated;
commit;

begin;

insert into public.permissions (code, description) values
  ('appointments.view', 'View appointments and appointment history in assigned facilities.'),
  ('appointments.create', 'Schedule appointments for patients in assigned facilities.'),
  ('appointments.manage', 'Check in, cancel, and reschedule appointments in assigned facilities.'),
  ('queue.manage', 'Manage outpatient queue status and staff-selected priority in assigned facilities.')
on conflict (code) do nothing;

with role_grants(role_code, permission_code) as (
  values
    ('hospital_administrator', 'appointments.view'),
    ('hospital_administrator', 'appointments.create'),
    ('hospital_administrator', 'appointments.manage'),
    ('hospital_administrator', 'queue.manage'),
    ('receptionist', 'appointments.view'),
    ('receptionist', 'appointments.create'),
    ('receptionist', 'appointments.manage'),
    ('doctor', 'appointments.view'),
    ('doctor', 'queue.manage'),
    ('nurse', 'appointments.view'),
    ('nurse', 'queue.manage')
)
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from role_grants rg
join public.roles r on r.code = rg.role_code
join public.permissions p on p.code = rg.permission_code
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.code = 'super_administrator'
  and p.code in ('appointments.view', 'appointments.create', 'appointments.manage', 'queue.manage')
on conflict do nothing;

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities(id) on delete restrict,
  patient_id uuid not null,
  department_id uuid not null,
  staff_id uuid,
  scheduled_at timestamptz not null,
  appointment_type text not null check (appointment_type in ('consultation', 'follow_up', 'new_patient', 'procedure', 'telemedicine', 'walk_in')),
  status text not null default 'scheduled' check (status in ('scheduled', 'checked_in', 'completed', 'cancelled', 'no_show')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (facility_id, id),
  foreign key (facility_id, patient_id) references public.patients(facility_id, id) on delete restrict,
  foreign key (facility_id, department_id) references public.departments(facility_id, id) on delete restrict,
  foreign key (staff_id, facility_id) references public.staff_facilities(staff_id, facility_id) on delete restrict
);

create table public.appointment_events (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null,
  appointment_id uuid not null,
  actor_user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('created', 'rescheduled', 'cancelled', 'checked_in', 'completed', 'no_show')),
  previous_status text,
  status text not null,
  previous_scheduled_at timestamptz,
  scheduled_at timestamptz not null,
  metadata jsonb not null default '{}'::jsonb check (pg_catalog.jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (facility_id, appointment_id) references public.appointments(facility_id, id) on delete restrict
);

create table public.appointment_requests (
  actor_user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  facility_id uuid not null,
  patient_id uuid not null,
  department_id uuid not null,
  staff_id uuid,
  scheduled_at timestamptz not null,
  appointment_type text not null,
  appointment_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (actor_user_id, request_id),
  unique (appointment_id),
  foreign key (facility_id, appointment_id) references public.appointments(facility_id, id) on delete restrict
);

create table public.queue_token_counters (
  facility_id uuid not null references public.facilities(id) on delete restrict,
  department_id uuid not null,
  service_date date not null,
  next_number integer not null check (next_number > 0),
  primary key (facility_id, department_id, service_date),
  foreign key (facility_id, department_id) references public.departments(facility_id, id) on delete restrict
);

create table public.queue_entries (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null,
  department_id uuid not null,
  appointment_id uuid not null,
  service_date date not null,
  token_number integer not null check (token_number > 0),
  priority text not null default 'normal' check (priority in ('normal', 'urgent', 'emergency')),
  status text not null default 'waiting' check (status in ('waiting', 'in_consultation', 'completed', 'cancelled', 'no_show')),
  entered_at timestamptz not null default now(),
  called_at timestamptz,
  completed_at timestamptz,
  closed_at timestamptz,
  created_by uuid not null references auth.users(id) on delete restrict,
  unique (facility_id, department_id, service_date, token_number),
  unique (appointment_id),
  foreign key (facility_id, department_id) references public.departments(facility_id, id) on delete restrict,
  foreign key (facility_id, appointment_id) references public.appointments(facility_id, id) on delete restrict,
  check (
    (status = 'waiting' and called_at is null and completed_at is null and closed_at is null)
    or (status = 'in_consultation' and called_at is not null and completed_at is null and closed_at is null)
    or (status = 'completed' and called_at is not null and completed_at is not null and closed_at is null)
    or (status in ('cancelled', 'no_show') and completed_at is null and closed_at is not null)
  )
);

create index appointments_facility_schedule_idx on public.appointments (facility_id, scheduled_at, status);
create index appointments_patient_schedule_idx on public.appointments (patient_id, scheduled_at desc);
create index appointments_department_schedule_idx on public.appointments (facility_id, department_id, scheduled_at);
create unique index appointments_staff_slot_unique
  on public.appointments (facility_id, staff_id, scheduled_at)
  where staff_id is not null and status not in ('cancelled', 'no_show');
create index appointment_events_facility_created_idx on public.appointment_events (facility_id, created_at desc);
create index appointment_events_appointment_created_idx on public.appointment_events (appointment_id, created_at desc);
create index queue_entries_department_date_status_idx on public.queue_entries (facility_id, department_id, service_date, status, token_number);

create trigger appointments_set_updated_at
before update on public.appointments
for each row execute function public.set_updated_at();

alter table public.appointments enable row level security;
alter table public.appointment_events enable row level security;
alter table public.appointment_requests enable row level security;
alter table public.queue_token_counters enable row level security;
alter table public.queue_entries enable row level security;

revoke all on table public.appointments, public.appointment_events, public.appointment_requests,
  public.queue_token_counters, public.queue_entries from public, anon, authenticated;

create or replace function public.scheduling_module_ready()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.to_regclass('public.appointments') is not null
    and pg_catalog.to_regclass('public.appointment_events') is not null
    and pg_catalog.to_regclass('public.queue_entries') is not null;
$$;

create or replace function public.get_scheduling_options(p_facility_id uuid)
returns table (
  option_type text,
  option_id uuid,
  label text,
  secondary_label text,
  department_id uuid
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_facility_id is null
    or not public.has_permission('appointments.create', p_facility_id)
    or not public.has_permission('patients.read_demographics', p_facility_id)
    or not exists (select 1 from public.facilities f where f.id = p_facility_id and f.is_active) then
    raise exception using errcode = '42501', message = 'Scheduling options are not permitted.';
  end if;

  return query
  select 'patient'::text, patients.id, patients.display_name, patients.mrn, null::uuid
  from (
    select p.id,
      p.first_name || ' ' || p.last_name as display_name,
      p.mrn
    from public.patients p
    where p.facility_id = p_facility_id and p.status = 'active'
    order by p.last_name, p.first_name, p.id
    limit 500
  ) patients
  union all
  select 'department'::text, d.id, d.name, null::text, null::uuid
  from public.departments d
  where d.facility_id = p_facility_id and d.is_active
  union all
  select 'clinician'::text,
    sp.id,
    sp.first_name || ' ' || sp.last_name,
    coalesce(sp.job_title, r.name),
    sp.department_id
  from public.staff_profiles sp
  join public.staff_facilities sf on sf.staff_id = sp.id and sf.facility_id = p_facility_id
  join public.staff_roles sr on sr.staff_id = sp.id and sr.facility_id = p_facility_id
  join public.roles r on r.id = sr.role_id and r.code in ('doctor', 'nurse')
  where sp.status = 'active'
  order by 1, 3;
end;
$$;

create or replace function public.list_appointments(
  p_facility_id uuid,
  p_service_date date
)
returns table (
  appointment_id uuid,
  patient_id uuid,
  patient_mrn text,
  patient_name text,
  department_id uuid,
  department_name text,
  staff_id uuid,
  staff_name text,
  scheduled_at timestamptz,
  appointment_type text,
  status text,
  history jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start timestamptz;
  v_end timestamptz;
  v_today date := pg_catalog.timezone('Africa/Freetown', pg_catalog.now())::date;
begin
  if p_service_date is null or p_service_date < v_today - 365 or p_service_date > v_today + 365 then
    raise exception using errcode = '22023', message = 'The selected service date is invalid.';
  end if;
  if p_facility_id is null
    or not public.has_permission('appointments.view', p_facility_id)
    or not public.has_permission('patients.read_demographics', p_facility_id) then
    raise exception using errcode = '42501', message = 'Appointment access is not permitted.';
  end if;

  v_start := p_service_date::timestamp at time zone 'Africa/Freetown';
  v_end := (p_service_date + 1)::timestamp at time zone 'Africa/Freetown';

  return query
  select a.id,
    p.id,
    p.mrn,
    p.first_name || ' ' || p.last_name,
    d.id,
    d.name,
    sp.id,
    case when sp.id is null then null else sp.first_name || ' ' || sp.last_name end,
    a.scheduled_at,
    a.appointment_type,
    a.status,
    coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'eventType', e.event_type,
          'previousStatus', e.previous_status,
          'status', e.status,
          'previousScheduledAt', e.previous_scheduled_at,
          'scheduledAt', e.scheduled_at,
          'occurredAt', e.created_at
        ) order by e.created_at desc
      )
      from (
        select ae.event_type, ae.previous_status, ae.status, ae.previous_scheduled_at, ae.scheduled_at, ae.created_at
        from public.appointment_events ae
        where ae.appointment_id = a.id and ae.facility_id = a.facility_id
        order by ae.created_at desc
        limit 10
      ) e
    ), '[]'::jsonb)
  from public.appointments a
  join public.patients p on p.id = a.patient_id and p.facility_id = a.facility_id
  join public.departments d on d.id = a.department_id and d.facility_id = a.facility_id
  left join public.staff_profiles sp on sp.id = a.staff_id
  where a.facility_id = p_facility_id and a.scheduled_at >= v_start and a.scheduled_at < v_end
  order by a.scheduled_at, a.id
  limit 500;
end;
$$;

create or replace function public.list_queue_entries(
  p_facility_id uuid,
  p_service_date date
)
returns table (
  queue_entry_id uuid,
  appointment_id uuid,
  patient_id uuid,
  patient_mrn text,
  patient_name text,
  department_id uuid,
  department_name text,
  staff_name text,
  token_number integer,
  priority text,
  status text,
  entered_at timestamptz,
  called_at timestamptz,
  completed_at timestamptz,
  wait_minutes integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := pg_catalog.timezone('Africa/Freetown', pg_catalog.now())::date;
begin
  if p_service_date is null or p_service_date < v_today - 365 or p_service_date > v_today + 365 then
    raise exception using errcode = '22023', message = 'The selected service date is invalid.';
  end if;
  if p_facility_id is null
    or not public.has_permission('appointments.view', p_facility_id)
    or not public.has_permission('patients.read_demographics', p_facility_id) then
    raise exception using errcode = '42501', message = 'Queue access is not permitted.';
  end if;

  return query
  select q.id,
    a.id,
    p.id,
    p.mrn,
    p.first_name || ' ' || p.last_name,
    d.id,
    d.name,
    case when sp.id is null then null else sp.first_name || ' ' || sp.last_name end,
    q.token_number,
    q.priority,
    q.status,
    q.entered_at,
    q.called_at,
    q.completed_at,
    greatest(0, pg_catalog.floor(extract(epoch from (coalesce(q.called_at, pg_catalog.now()) - q.entered_at)) / 60)::integer)
  from public.queue_entries q
  join public.appointments a on a.id = q.appointment_id and a.facility_id = q.facility_id
  join public.patients p on p.id = a.patient_id and p.facility_id = a.facility_id
  join public.departments d on d.id = q.department_id and d.facility_id = q.facility_id
  left join public.staff_profiles sp on sp.id = a.staff_id
  where q.facility_id = p_facility_id and q.service_date = p_service_date
  order by q.department_id, q.token_number
  limit 500;
end;
$$;

create or replace function public.create_appointment(
  p_facility_id uuid,
  p_patient_id uuid,
  p_department_id uuid,
  p_staff_id uuid,
  p_scheduled_at timestamptz,
  p_appointment_type text,
  p_request_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_appointment_id uuid;
  v_existing public.appointment_requests%rowtype;
begin
  if v_actor is null or p_facility_id is null or p_request_id is null
    or not public.has_permission('appointments.create', p_facility_id)
    or not public.has_permission('patients.read_demographics', p_facility_id) then
    raise exception using errcode = '42501', message = 'Appointment creation is not permitted.';
  end if;
  if p_patient_id is null or p_department_id is null or p_scheduled_at is null
    or p_appointment_type is null
    or p_appointment_type not in ('consultation', 'follow_up', 'new_patient', 'procedure', 'telemedicine', 'walk_in') then
    raise exception using errcode = '22023', message = 'Appointment details are invalid.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_actor::text || ':' || p_request_id::text, 0)
  );
  select ar.* into v_existing
  from public.appointment_requests ar
  where ar.actor_user_id = v_actor and ar.request_id = p_request_id;
  if found then
    if v_existing.facility_id is distinct from p_facility_id
      or v_existing.patient_id is distinct from p_patient_id
      or v_existing.department_id is distinct from p_department_id
      or v_existing.staff_id is distinct from p_staff_id
      or v_existing.scheduled_at is distinct from p_scheduled_at
      or v_existing.appointment_type is distinct from p_appointment_type then
      raise exception using errcode = '22023', message = 'The request id was already used for different appointment details.';
    end if;
    return v_existing.appointment_id;
  end if;

  if p_scheduled_at < pg_catalog.now() - interval '5 minutes'
    or p_scheduled_at > pg_catalog.now() + interval '366 days' then
    raise exception using errcode = '22023', message = 'Appointment date and time are invalid.';
  end if;
  if not exists (select 1 from public.facilities f where f.id = p_facility_id and f.is_active)
    or not exists (select 1 from public.patients p where p.id = p_patient_id and p.facility_id = p_facility_id and p.status = 'active')
    or not exists (select 1 from public.departments d where d.id = p_department_id and d.facility_id = p_facility_id and d.is_active) then
    raise exception using errcode = '22023', message = 'The patient, department, or facility is not available for scheduling.';
  end if;
  if p_staff_id is not null and not exists (
    select 1
    from public.staff_profiles sp
    join public.staff_facilities sf on sf.staff_id = sp.id and sf.facility_id = p_facility_id
    join public.staff_roles sr on sr.staff_id = sp.id and sr.facility_id = p_facility_id
    join public.roles r on r.id = sr.role_id and r.code in ('doctor', 'nurse')
    where sp.id = p_staff_id and sp.status = 'active'
  ) then
    raise exception using errcode = '22023', message = 'The selected clinician is not assigned to this facility.';
  end if;

  insert into public.appointments (
    facility_id, patient_id, department_id, staff_id, scheduled_at, appointment_type, created_by
  ) values (
    p_facility_id, p_patient_id, p_department_id, p_staff_id, p_scheduled_at, p_appointment_type, v_actor
  ) returning id into v_appointment_id;

  insert into public.appointment_requests (
    actor_user_id, request_id, facility_id, patient_id, department_id, staff_id,
    scheduled_at, appointment_type, appointment_id
  ) values (
    v_actor, p_request_id, p_facility_id, p_patient_id, p_department_id, p_staff_id,
    p_scheduled_at, p_appointment_type, v_appointment_id
  );

  insert into public.appointment_events (
    facility_id, appointment_id, actor_user_id, event_type, status, scheduled_at, metadata
  ) values (
    p_facility_id, v_appointment_id, v_actor, 'created', 'scheduled', p_scheduled_at,
    pg_catalog.jsonb_build_object('appointment_type', p_appointment_type)
  );
  insert into public.audit_logs (actor_user_id, facility_id, action, entity_type, entity_id, metadata)
  values (v_actor, p_facility_id, 'appointments.created', 'appointment', v_appointment_id,
    pg_catalog.jsonb_build_object('appointment_type', p_appointment_type, 'status', 'scheduled'));

  return v_appointment_id;
end;
$$;

create or replace function public.reschedule_appointment(
  p_appointment_id uuid,
  p_scheduled_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_facility_id uuid;
  v_previous_scheduled_at timestamptz;
  v_status text;
begin
  if p_appointment_id is null or p_scheduled_at is null
    or p_scheduled_at < pg_catalog.now() - interval '5 minutes'
    or p_scheduled_at > pg_catalog.now() + interval '366 days' then
    raise exception using errcode = '22023', message = 'Appointment date and time are invalid.';
  end if;

  select a.facility_id, a.scheduled_at, a.status
    into v_facility_id, v_previous_scheduled_at, v_status
  from public.appointments a
  where a.id = p_appointment_id
  for update;
  if v_facility_id is null or v_actor is null
    or not public.has_permission('appointments.manage', v_facility_id) then
    raise exception using errcode = '42501', message = 'Appointment management is not permitted.';
  end if;
  if v_status <> 'scheduled' then
    raise exception using errcode = '22023', message = 'Only scheduled appointments can be rescheduled.';
  end if;
  if v_previous_scheduled_at = p_scheduled_at then
    return p_appointment_id;
  end if;

  update public.appointments set scheduled_at = p_scheduled_at where id = p_appointment_id;
  insert into public.appointment_events (
    facility_id, appointment_id, actor_user_id, event_type, previous_status, status,
    previous_scheduled_at, scheduled_at, metadata
  ) values (
    v_facility_id, p_appointment_id, v_actor, 'rescheduled', v_status, v_status,
    v_previous_scheduled_at, p_scheduled_at, '{}'::jsonb
  );
  insert into public.audit_logs (actor_user_id, facility_id, action, entity_type, entity_id, metadata)
  values (v_actor, v_facility_id, 'appointments.rescheduled', 'appointment', p_appointment_id,
    pg_catalog.jsonb_build_object('previous_scheduled_at', v_previous_scheduled_at, 'scheduled_at', p_scheduled_at));

  return p_appointment_id;
end;
$$;

create or replace function public.cancel_appointment(p_appointment_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_facility_id uuid;
  v_scheduled_at timestamptz;
  v_status text;
begin
  if p_appointment_id is null then
    raise exception using errcode = '22023', message = 'Appointment id is required.';
  end if;
  select a.facility_id, a.scheduled_at, a.status
    into v_facility_id, v_scheduled_at, v_status
  from public.appointments a where a.id = p_appointment_id for update;
  if v_facility_id is null or v_actor is null
    or not public.has_permission('appointments.manage', v_facility_id) then
    raise exception using errcode = '42501', message = 'Appointment management is not permitted.';
  end if;
  if v_status = 'cancelled' then return p_appointment_id; end if;
  if v_status <> 'scheduled' then
    raise exception using errcode = '22023', message = 'Only scheduled appointments can be cancelled.';
  end if;

  update public.appointments set status = 'cancelled' where id = p_appointment_id;
  insert into public.appointment_events (
    facility_id, appointment_id, actor_user_id, event_type, previous_status, status, scheduled_at
  ) values (v_facility_id, p_appointment_id, v_actor, 'cancelled', v_status, 'cancelled', v_scheduled_at);
  insert into public.audit_logs (actor_user_id, facility_id, action, entity_type, entity_id, metadata)
  values (v_actor, v_facility_id, 'appointments.cancelled', 'appointment', p_appointment_id,
    pg_catalog.jsonb_build_object('previous_status', v_status, 'status', 'cancelled'));

  return p_appointment_id;
end;
$$;

create or replace function public.check_in_appointment(p_appointment_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_facility_id uuid;
  v_department_id uuid;
  v_scheduled_at timestamptz;
  v_status text;
  v_service_date date := pg_catalog.timezone('Africa/Freetown', pg_catalog.now())::date;
  v_token_number integer;
  v_queue_entry_id uuid;
begin
  if p_appointment_id is null then
    raise exception using errcode = '22023', message = 'Appointment id is required.';
  end if;
  select a.facility_id, a.department_id, a.scheduled_at, a.status
    into v_facility_id, v_department_id, v_scheduled_at, v_status
  from public.appointments a where a.id = p_appointment_id for update;
  if v_facility_id is null or v_actor is null
    or not public.has_permission('appointments.manage', v_facility_id) then
    raise exception using errcode = '42501', message = 'Appointment check-in is not permitted.';
  end if;

  select q.id into v_queue_entry_id
  from public.queue_entries q
  where q.appointment_id = p_appointment_id;
  if v_queue_entry_id is not null then
    return v_queue_entry_id;
  end if;
  if v_status <> 'scheduled' then
    raise exception using errcode = '22023', message = 'This appointment cannot be checked in.';
  end if;

  insert into public.queue_token_counters (facility_id, department_id, service_date, next_number)
  values (v_facility_id, v_department_id, v_service_date, 2)
  on conflict (facility_id, department_id, service_date)
  do update set next_number = public.queue_token_counters.next_number + 1
  returning next_number - 1 into v_token_number;

  insert into public.queue_entries (
    facility_id, department_id, appointment_id, service_date, token_number, created_by
  ) values (
    v_facility_id, v_department_id, p_appointment_id, v_service_date, v_token_number, v_actor
  ) returning id into v_queue_entry_id;

  update public.appointments set status = 'checked_in' where id = p_appointment_id;
  insert into public.appointment_events (
    facility_id, appointment_id, actor_user_id, event_type, previous_status, status, scheduled_at,
    metadata
  ) values (
    v_facility_id, p_appointment_id, v_actor, 'checked_in', v_status, 'checked_in', v_scheduled_at,
    pg_catalog.jsonb_build_object('queue_entry_id', v_queue_entry_id, 'token_number', v_token_number)
  );
  insert into public.audit_logs (actor_user_id, facility_id, action, entity_type, entity_id, metadata)
  values (v_actor, v_facility_id, 'appointments.checked_in', 'appointment', p_appointment_id,
    pg_catalog.jsonb_build_object('queue_entry_id', v_queue_entry_id, 'token_number', v_token_number));

  return v_queue_entry_id;
end;
$$;

create or replace function public.update_queue_entry(
  p_queue_entry_id uuid,
  p_status text default null,
  p_priority text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_facility_id uuid;
  v_appointment_id uuid;
  v_current_status text;
  v_current_priority text;
  v_new_status text;
  v_new_priority text;
  v_scheduled_at timestamptz;
begin
  if p_queue_entry_id is null
    or (p_status is not null and p_status not in ('in_consultation', 'completed', 'cancelled', 'no_show'))
    or (p_priority is not null and p_priority not in ('normal', 'urgent', 'emergency')) then
    raise exception using errcode = '22023', message = 'Queue update details are invalid.';
  end if;

  select q.facility_id, q.appointment_id, q.status, q.priority
    into v_facility_id, v_appointment_id, v_current_status, v_current_priority
  from public.queue_entries q where q.id = p_queue_entry_id for update;
  if v_facility_id is null or v_actor is null
    or not public.has_permission('queue.manage', v_facility_id) then
    raise exception using errcode = '42501', message = 'Queue management is not permitted.';
  end if;

  v_new_status := coalesce(p_status, v_current_status);
  v_new_priority := coalesce(p_priority, v_current_priority);
  if v_new_status <> v_current_status and not (
    (v_current_status = 'waiting' and v_new_status in ('in_consultation', 'cancelled', 'no_show'))
    or (v_current_status = 'in_consultation' and v_new_status = 'completed')
  ) then
    raise exception using errcode = '22023', message = 'The queue entry has changed or the requested transition is not allowed.';
  end if;
  if v_new_status = v_current_status and v_new_priority = v_current_priority then
    return p_queue_entry_id;
  end if;

  update public.queue_entries
  set status = v_new_status,
      priority = v_new_priority,
      called_at = case when v_new_status = 'in_consultation' then coalesce(called_at, pg_catalog.now()) else called_at end,
      completed_at = case when v_new_status = 'completed' then pg_catalog.now() else completed_at end,
      closed_at = case when v_new_status in ('cancelled', 'no_show') then pg_catalog.now() else closed_at end
  where id = p_queue_entry_id;

  if v_new_status in ('completed', 'cancelled', 'no_show') and v_new_status <> v_current_status then
    update public.appointments
    set status = v_new_status
    where id = v_appointment_id and status = 'checked_in';
    select a.scheduled_at into v_scheduled_at
    from public.appointments a where a.id = v_appointment_id;
    insert into public.appointment_events (
      facility_id, appointment_id, actor_user_id, event_type, previous_status, status, scheduled_at
    ) values (
      v_facility_id, v_appointment_id, v_actor,
      case v_new_status when 'completed' then 'completed' when 'no_show' then 'no_show' else 'cancelled' end,
      'checked_in', v_new_status, v_scheduled_at
    );
  end if;

  if v_new_status <> v_current_status then
    insert into public.audit_logs (actor_user_id, facility_id, action, entity_type, entity_id, metadata)
    values (v_actor, v_facility_id, 'queue.status_changed', 'queue_entry', p_queue_entry_id,
      pg_catalog.jsonb_build_object('previous_status', v_current_status, 'status', v_new_status));
  end if;
  if v_new_priority <> v_current_priority then
    insert into public.audit_logs (actor_user_id, facility_id, action, entity_type, entity_id, metadata)
    values (v_actor, v_facility_id, 'queue.priority_changed', 'queue_entry', p_queue_entry_id,
      pg_catalog.jsonb_build_object('previous_priority', v_current_priority, 'priority', v_new_priority));
  end if;

  return p_queue_entry_id;
end;
$$;

revoke all on function public.scheduling_module_ready() from public, anon, authenticated;
revoke all on function public.get_scheduling_options(uuid) from public, anon, authenticated;
revoke all on function public.list_appointments(uuid, date) from public, anon, authenticated;
revoke all on function public.list_queue_entries(uuid, date) from public, anon, authenticated;
revoke all on function public.create_appointment(uuid, uuid, uuid, uuid, timestamptz, text, uuid) from public, anon, authenticated;
revoke all on function public.reschedule_appointment(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.cancel_appointment(uuid) from public, anon, authenticated;
revoke all on function public.check_in_appointment(uuid) from public, anon, authenticated;
revoke all on function public.update_queue_entry(uuid, text, text) from public, anon, authenticated;

grant execute on function public.scheduling_module_ready() to authenticated;
grant execute on function public.get_scheduling_options(uuid) to authenticated;
grant execute on function public.list_appointments(uuid, date) to authenticated;
grant execute on function public.list_queue_entries(uuid, date) to authenticated;
grant execute on function public.create_appointment(uuid, uuid, uuid, uuid, timestamptz, text, uuid) to authenticated;
grant execute on function public.reschedule_appointment(uuid, timestamptz) to authenticated;
grant execute on function public.cancel_appointment(uuid) to authenticated;
grant execute on function public.check_in_appointment(uuid) to authenticated;
grant execute on function public.update_queue_entry(uuid, text, text) to authenticated;

commit;

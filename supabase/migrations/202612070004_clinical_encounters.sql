begin;

do $$
begin
  if pg_catalog.to_regclass('public.appointments') is null
    or pg_catalog.to_regclass('public.appointment_events') is null
    or pg_catalog.to_regclass('public.queue_entries') is null then
    raise exception 'Phase 2E scheduling migration must be installed before Phase 2F clinical encounters.';
  end if;
end;
$$;

insert into public.permissions (code, description) values
  ('clinical.view', 'View clinical encounter records in assigned facilities.'),
  ('clinical.write', 'Record nursing assessments and clinical observations.'),
  ('clinical.consult', 'Document doctor consultations and create clinical orders.'),
  ('clinical.finalize', 'Finalize clinical encounters and their consultation notes.'),
  ('clinical.amend', 'Add an auditable addendum to a finalized clinical encounter.'),
  ('clinical.cancel', 'Cancel an in-progress clinical encounter and its linked visit.')
on conflict (code) do nothing;

with role_grants(role_code, permission_code) as (
  values
    ('hospital_administrator', 'clinical.view'),
    ('hospital_administrator', 'clinical.write'),
    ('hospital_administrator', 'clinical.consult'),
    ('hospital_administrator', 'clinical.finalize'),
    ('hospital_administrator', 'clinical.amend'),
    ('hospital_administrator', 'clinical.cancel'),
    ('doctor', 'clinical.view'),
    ('doctor', 'clinical.write'),
    ('doctor', 'clinical.consult'),
    ('doctor', 'clinical.finalize'),
    ('doctor', 'clinical.amend'),
    ('doctor', 'clinical.cancel'),
    ('nurse', 'clinical.view'),
    ('nurse', 'clinical.write')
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
  and p.code in ('clinical.view', 'clinical.write', 'clinical.consult', 'clinical.finalize', 'clinical.amend', 'clinical.cancel')
on conflict do nothing;

create table public.clinical_encounters (
  id uuid primary key default gen_random_uuid(),
  encounter_reference text not null unique,
  facility_id uuid not null,
  patient_id uuid not null,
  department_id uuid not null,
  assigned_clinician_id uuid not null,
  appointment_id uuid not null,
  queue_entry_id uuid,
  encounter_type text not null check (encounter_type in ('consultation', 'follow_up', 'emergency', 'inpatient')),
  status text not null default 'waiting' check (status in ('waiting', 'in_progress', 'completed', 'cancelled')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason text check (cancellation_reason is null or pg_catalog.length(cancellation_reason) <= 1000),
  updated_at timestamptz not null default now(),
  unique (facility_id, id),
  foreign key (facility_id, patient_id) references public.patients(facility_id, id) on delete restrict,
  foreign key (facility_id, department_id) references public.departments(facility_id, id) on delete restrict,
  foreign key (assigned_clinician_id, facility_id) references public.staff_facilities(staff_id, facility_id) on delete restrict,
  foreign key (facility_id, appointment_id) references public.appointments(facility_id, id) on delete restrict,
  foreign key (queue_entry_id) references public.queue_entries(id) on delete restrict,
  check ((status = 'completed') = (completed_at is not null)),
  check ((status = 'cancelled') = (cancelled_at is not null)),
  check (status <> 'waiting' or started_at is null),
  check (status not in ('in_progress', 'completed') or started_at is not null)
);

create unique index clinical_encounters_one_per_appointment_idx
  on public.clinical_encounters (appointment_id)
  where status <> 'cancelled';
create unique index clinical_encounters_one_per_queue_entry_idx
  on public.clinical_encounters (queue_entry_id)
  where queue_entry_id is not null and status <> 'cancelled';
create index clinical_encounters_facility_patient_created_idx
  on public.clinical_encounters (facility_id, patient_id, created_at desc);
create index clinical_encounters_facility_status_created_idx
  on public.clinical_encounters (facility_id, status, created_at desc);

create table public.encounter_events (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null,
  encounter_id uuid not null,
  actor_user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in (
    'started', 'began', 'assessment_recorded', 'note_saved', 'note_finalized', 'order_created', 'amended', 'completed', 'cancelled'
  )),
  previous_status text,
  status text not null,
  metadata jsonb not null default '{}'::jsonb check (pg_catalog.jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (facility_id, encounter_id) references public.clinical_encounters(facility_id, id) on delete restrict
);
create index encounter_events_encounter_created_idx on public.encounter_events (encounter_id, created_at desc);

create table public.encounter_assessments (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null,
  encounter_id uuid not null,
  patient_id uuid not null,
  systolic_blood_pressure integer check (systolic_blood_pressure between 40 and 300),
  diastolic_blood_pressure integer check (diastolic_blood_pressure between 20 and 200),
  temperature_celsius numeric(4,1) check (temperature_celsius between 25 and 45),
  pulse_bpm integer check (pulse_bpm between 20 and 300),
  respiratory_rate_bpm integer check (respiratory_rate_bpm between 5 and 80),
  oxygen_saturation_percent numeric(5,2) check (oxygen_saturation_percent between 0 and 100),
  weight_kg numeric(6,2) check (weight_kg between 0.2 and 500),
  height_cm numeric(6,2) check (height_cm between 20 and 250),
  bmi numeric(5,2) generated always as (
    case when weight_kg is not null and height_cm is not null and height_cm > 0
      then round(weight_kg / nullif((height_cm / 100.0) * (height_cm / 100.0), 0), 2)
      else null end
  ) stored,
  pain_score integer check (pain_score between 0 and 10),
  presenting_complaint text not null default '' check (pg_catalog.length(presenting_complaint) <= 2000),
  nursing_observations text not null default '' check (pg_catalog.length(nursing_observations) <= 5000),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  foreign key (facility_id, encounter_id) references public.clinical_encounters(facility_id, id) on delete restrict,
  foreign key (facility_id, patient_id) references public.patients(facility_id, id) on delete restrict
);
create index encounter_assessments_patient_time_idx on public.encounter_assessments (facility_id, patient_id, recorded_at desc);
create index encounter_assessments_encounter_time_idx on public.encounter_assessments (encounter_id, recorded_at desc);

create table public.clinical_notes (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null,
  encounter_id uuid not null,
  revision integer not null check (revision > 0),
  note_status text not null check (note_status in ('draft', 'finalized', 'addendum')),
  parent_note_id uuid references public.clinical_notes(id) on delete restrict,
  history_of_present_illness text not null default '' check (pg_catalog.length(history_of_present_illness) <= 5000),
  medical_history text not null default '' check (pg_catalog.length(medical_history) <= 5000),
  surgical_history text not null default '' check (pg_catalog.length(surgical_history) <= 5000),
  clinical_examination text not null default '' check (pg_catalog.length(clinical_examination) <= 5000),
  clinical_findings text not null default '' check (pg_catalog.length(clinical_findings) <= 5000),
  diagnosis text not null default '' check (pg_catalog.length(diagnosis) <= 1000),
  differential_diagnosis text not null default '' check (pg_catalog.length(differential_diagnosis) <= 2000),
  treatment_plan text not null default '' check (pg_catalog.length(treatment_plan) <= 5000),
  clinical_notes text not null default '' check (pg_catalog.length(clinical_notes) <= 10000),
  follow_up_instructions text not null default '' check (pg_catalog.length(follow_up_instructions) <= 3000),
  author_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  finalized_at timestamptz,
  unique (encounter_id, revision),
  foreign key (facility_id, encounter_id) references public.clinical_encounters(facility_id, id) on delete restrict,
  check ((note_status = 'draft' and finalized_at is null) or (note_status in ('finalized', 'addendum') and finalized_at is not null)),
  check ((note_status = 'addendum') = (parent_note_id is not null))
);
create index clinical_notes_encounter_revision_idx on public.clinical_notes (encounter_id, revision desc);

create or replace function public.prevent_finalized_clinical_note_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '42501', message = 'Clinical notes cannot be deleted.';
  end if;
  if old.note_status <> 'draft'
    or new.note_status <> 'finalized'
    or new.finalized_at is null
    or (pg_catalog.to_jsonb(new) - 'note_status' - 'finalized_at')
      is distinct from (pg_catalog.to_jsonb(old) - 'note_status' - 'finalized_at') then
    raise exception using errcode = '42501', message = 'Saved clinical notes are immutable; use an auditable addendum.';
  end if;
  return new;
end;
$$;
create trigger clinical_notes_immutable_trigger
before update or delete on public.clinical_notes
for each row execute function public.prevent_finalized_clinical_note_mutation();

create table public.encounter_orders (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null,
  encounter_id uuid not null,
  patient_id uuid not null,
  order_type text not null check (order_type in ('lab_test', 'medication', 'referral', 'follow_up')),
  order_name text not null check (pg_catalog.length(order_name) between 1 and 160),
  details jsonb not null default '{}'::jsonb check (pg_catalog.jsonb_typeof(details) = 'object'),
  status text not null default 'ordered' check (status in ('draft', 'ordered', 'cancelled')),
  ordered_by uuid not null references auth.users(id) on delete restrict,
  ordered_at timestamptz not null default now(),
  foreign key (facility_id, encounter_id) references public.clinical_encounters(facility_id, id) on delete restrict,
  foreign key (facility_id, patient_id) references public.patients(facility_id, id) on delete restrict
);
create index encounter_orders_patient_time_idx on public.encounter_orders (facility_id, patient_id, ordered_at desc);
create index encounter_orders_encounter_time_idx on public.encounter_orders (encounter_id, ordered_at desc);

create or replace function public.set_clinical_encounter_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
create trigger clinical_encounters_set_updated_at
before update on public.clinical_encounters
for each row execute function public.set_clinical_encounter_updated_at();

create or replace function public.prevent_clinical_encounter_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = '42501', message = 'Clinical encounters cannot be deleted.';
end;
$$;
create trigger clinical_encounters_no_delete
before delete on public.clinical_encounters
for each row execute function public.prevent_clinical_encounter_delete();

alter table public.clinical_encounters enable row level security;
alter table public.encounter_events enable row level security;
alter table public.encounter_assessments enable row level security;
alter table public.clinical_notes enable row level security;
alter table public.encounter_orders enable row level security;

revoke all on table public.clinical_encounters, public.encounter_events, public.encounter_assessments,
  public.clinical_notes, public.encounter_orders from public, anon, authenticated;

create or replace function public.encounter_module_ready()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.to_regclass('public.clinical_encounters') is not null
    and pg_catalog.to_regclass('public.encounter_assessments') is not null
    and pg_catalog.to_regclass('public.clinical_notes') is not null
    and pg_catalog.to_regclass('public.encounter_orders') is not null
    and pg_catalog.to_regclass('public.appointments') is not null
    and pg_catalog.to_regclass('public.queue_entries') is not null;
$$;

create or replace function public.list_encounter_candidates(
  p_facility_id uuid,
  p_service_date date
)
returns table (
  appointment_id uuid,
  queue_entry_id uuid,
  patient_id uuid,
  patient_mrn text,
  patient_name text,
  department_id uuid,
  department_name text,
  clinician_name text,
  scheduled_at timestamptz,
  appointment_type text,
  queue_status text,
  queue_priority text,
  encounter_id uuid,
  encounter_reference text,
  encounter_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := pg_catalog.timezone('Africa/Freetown', pg_catalog.now())::date;
begin
  if p_facility_id is null or p_service_date is null
    or p_service_date < v_today - 365 or p_service_date > v_today + 365 then
    raise exception using errcode = '22023', message = 'The selected encounter service date is invalid.';
  end if;
  if not public.has_permission('clinical.view', p_facility_id)
    or not public.has_permission('appointments.view', p_facility_id)
    or not public.has_permission('patients.read_demographics', p_facility_id) then
    raise exception using errcode = '42501', message = 'Encounter queue access is not permitted.';
  end if;

  return query
  select a.id,
    q.id,
    p.id,
    p.mrn,
    p.first_name || ' ' || p.last_name,
    d.id,
    d.name,
    case when sp.id is null then null else sp.first_name || ' ' || sp.last_name end,
    a.scheduled_at,
    a.appointment_type,
    q.status,
    q.priority,
    e.id,
    e.encounter_reference,
    e.status
  from public.appointments a
  join public.patients p on p.id = a.patient_id and p.facility_id = a.facility_id
  join public.departments d on d.id = a.department_id and d.facility_id = a.facility_id
  left join public.staff_profiles sp on sp.id = a.staff_id
  left join public.queue_entries q on q.appointment_id = a.id and q.facility_id = a.facility_id
  left join public.clinical_encounters e on e.appointment_id = a.id and e.status <> 'cancelled'
  where a.facility_id = p_facility_id
    and a.status = 'checked_in'
    and a.scheduled_at >= p_service_date::timestamp at time zone 'Africa/Freetown'
    and a.scheduled_at < (p_service_date + 1)::timestamp at time zone 'Africa/Freetown'
    and (q.id is null or q.status in ('waiting', 'in_consultation'))
  order by q.entered_at nulls last, a.scheduled_at, p.last_name, p.first_name
  limit 300;
end;
$$;

create or replace function public.get_patient_clinical_context(
  p_patient_id uuid,
  p_facility_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_context jsonb;
begin
  if p_patient_id is null or p_facility_id is null
    or not public.has_permission('clinical.view', p_facility_id)
    or not public.has_permission('patients.read_demographics', p_facility_id) then
    raise exception using errcode = '42501', message = 'Clinical record access is not permitted.';
  end if;

  select pg_catalog.jsonb_build_object(
    'id', p.id,
    'facilityId', p.facility_id,
    'mrn', p.mrn,
    'name', pg_catalog.concat_ws(' ', p.first_name, p.middle_name, p.last_name),
    'dateOfBirth', p.date_of_birth,
    'gender', p.gender,
    'status', p.status
  ) into v_context
  from public.patients p
  where p.id = p_patient_id and p.facility_id = p_facility_id;
  if v_context is null then
    raise exception using errcode = '22023', message = 'The selected patient is not available in this facility.';
  end if;

  return v_context || pg_catalog.jsonb_build_object(
    'allergies', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'allergen', pa.allergen,
        'reaction', pa.reaction,
        'severity', pa.severity,
        'recordedAt', pa.recorded_at
      ) order by pa.recorded_at desc)
      from public.patient_allergies pa
      where pa.patient_id = p_patient_id and pa.status = 'active'
    ), '[]'::jsonb),
    'previousEncounters', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', history.encounter_id,
        'reference', history.encounter_reference,
        'date', history.created_at,
        'status', history.status,
        'chiefComplaint', history.chief_complaint,
        'diagnosis', history.diagnosis,
        'medicalHistory', history.medical_history,
        'surgicalHistory', history.surgical_history
      ) order by history.created_at desc)
      from (
        select e.id as encounter_id, e.encounter_reference, e.created_at, e.status,
          latest.history_of_present_illness as chief_complaint,
          latest.diagnosis, latest.medical_history, latest.surgical_history
        from public.clinical_encounters e
        left join lateral (
          select n.history_of_present_illness, n.diagnosis, n.medical_history, n.surgical_history
          from public.clinical_notes n
          where n.encounter_id = e.id and n.note_status = 'finalized'
          order by n.revision desc
          limit 1
        ) latest on true
        where e.patient_id = p_patient_id and e.facility_id = p_facility_id and e.status = 'completed'
        order by e.created_at desc
        limit 10
      ) history
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.get_encounter_record(p_encounter_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_encounter public.clinical_encounters%rowtype;
begin
  if p_encounter_id is null then
    raise exception using errcode = '22023', message = 'The encounter selection is invalid.';
  end if;

  select e.* into v_encounter
  from public.clinical_encounters e
  where e.id = p_encounter_id;
  if not found
    or not public.has_permission('clinical.view', v_encounter.facility_id)
    or not public.has_permission('patients.read_demographics', v_encounter.facility_id) then
    raise exception using errcode = '42501', message = 'Clinical record access is not permitted.';
  end if;

  return pg_catalog.jsonb_build_object(
    'encounter', pg_catalog.jsonb_build_object(
      'id', v_encounter.id,
      'reference', v_encounter.encounter_reference,
      'facilityId', v_encounter.facility_id,
      'patientId', v_encounter.patient_id,
      'departmentId', v_encounter.department_id,
      'assignedClinicianId', v_encounter.assigned_clinician_id,
      'appointmentId', v_encounter.appointment_id,
      'queueEntryId', v_encounter.queue_entry_id,
      'type', v_encounter.encounter_type,
      'status', v_encounter.status,
      'createdAt', v_encounter.created_at,
      'startedAt', v_encounter.started_at,
      'completedAt', v_encounter.completed_at,
      'cancellationReason', v_encounter.cancellation_reason
    ),
    'facilityName', (select f.name from public.facilities f where f.id = v_encounter.facility_id),
    'departmentName', (select d.name from public.departments d where d.id = v_encounter.department_id and d.facility_id = v_encounter.facility_id),
    'clinicianName', (select pg_catalog.concat_ws(' ', s.first_name, s.last_name) from public.staff_profiles s where s.id = v_encounter.assigned_clinician_id),
    'patient', public.get_patient_clinical_context(v_encounter.patient_id, v_encounter.facility_id),
    'assessments', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', a.id,
        'systolicBloodPressure', a.systolic_blood_pressure,
        'diastolicBloodPressure', a.diastolic_blood_pressure,
        'temperatureCelsius', a.temperature_celsius,
        'pulseBpm', a.pulse_bpm,
        'respiratoryRateBpm', a.respiratory_rate_bpm,
        'oxygenSaturationPercent', a.oxygen_saturation_percent,
        'weightKg', a.weight_kg,
        'heightCm', a.height_cm,
        'bmi', a.bmi,
        'painScore', a.pain_score,
        'presentingComplaint', a.presenting_complaint,
        'nursingObservations', a.nursing_observations,
        'recordedAt', a.recorded_at,
        'recordedBy', pg_catalog.concat_ws(' ', s.first_name, s.last_name)
      ) order by a.recorded_at desc)
      from public.encounter_assessments a
      join public.staff_profiles s on s.id = a.recorded_by
      where a.encounter_id = v_encounter.id
    ), '[]'::jsonb),
    'notes', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', n.id,
        'revision', n.revision,
        'status', n.note_status,
        'parentNoteId', n.parent_note_id,
        'historyOfPresentIllness', n.history_of_present_illness,
        'medicalHistory', n.medical_history,
        'surgicalHistory', n.surgical_history,
        'clinicalExamination', n.clinical_examination,
        'clinicalFindings', n.clinical_findings,
        'diagnosis', n.diagnosis,
        'differentialDiagnosis', n.differential_diagnosis,
        'treatmentPlan', n.treatment_plan,
        'clinicalNotes', n.clinical_notes,
        'followUpInstructions', n.follow_up_instructions,
        'author', pg_catalog.concat_ws(' ', s.first_name, s.last_name),
        'createdAt', n.created_at,
        'finalizedAt', n.finalized_at
      ) order by n.revision desc)
      from public.clinical_notes n
      join public.staff_profiles s on s.id = n.author_id
      where n.encounter_id = v_encounter.id
    ), '[]'::jsonb),
    'orders', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', o.id,
        'type', o.order_type,
        'name', o.order_name,
        'details', o.details,
        'status', o.status,
        'orderedAt', o.ordered_at,
        'orderedBy', pg_catalog.concat_ws(' ', s.first_name, s.last_name)
      ) order by o.ordered_at desc)
      from public.encounter_orders o
      join public.staff_profiles s on s.id = o.ordered_by
      where o.encounter_id = v_encounter.id
    ), '[]'::jsonb),
    'events', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'type', ev.event_type,
        'previousStatus', ev.previous_status,
        'status', ev.status,
        'metadata', ev.metadata,
        'createdAt', ev.created_at,
        'actor', pg_catalog.concat_ws(' ', s.first_name, s.last_name)
      ) order by ev.created_at desc)
      from public.encounter_events ev
      left join public.staff_profiles s on s.id = ev.actor_user_id
      where ev.encounter_id = v_encounter.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.start_clinical_encounter(
  p_facility_id uuid,
  p_appointment_id uuid,
  p_queue_entry_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_appointment public.appointments%rowtype;
  v_queue_id uuid;
  v_queue_status text;
  v_clinician_id uuid;
  v_encounter_id uuid;
  v_encounter_reference text;
  v_encounter_type text;
begin
  if v_actor is null or p_facility_id is null or p_appointment_id is null
    or not public.has_permission('clinical.write', p_facility_id)
    or not public.has_permission('appointments.view', p_facility_id)
    or not public.has_permission('patients.read_demographics', p_facility_id) then
    raise exception using errcode = '42501', message = 'Starting a clinical encounter is not permitted.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_appointment_id::text, 0));
  select a.* into v_appointment
  from public.appointments a
  where a.id = p_appointment_id and a.facility_id = p_facility_id
  for update;
  if not found or v_appointment.status <> 'checked_in' then
    raise exception using errcode = '22023', message = 'Only checked-in appointments can start an encounter.';
  end if;

  if p_queue_entry_id is not null then
    select q.id, q.status into v_queue_id, v_queue_status
    from public.queue_entries q
    where q.id = p_queue_entry_id
      and q.facility_id = p_facility_id
      and q.appointment_id = p_appointment_id
    for update;
    if not found or v_queue_status not in ('waiting', 'in_consultation') then
      raise exception using errcode = '22023', message = 'The selected queue entry is not available for an encounter.';
    end if;
  else
    select q.id, q.status into v_queue_id, v_queue_status
    from public.queue_entries q
    where q.facility_id = p_facility_id and q.appointment_id = p_appointment_id
    for update;
    if found and v_queue_status not in ('waiting', 'in_consultation') then
      raise exception using errcode = '22023', message = 'The appointment queue entry is not available for an encounter.';
    end if;
  end if;

  select e.id into v_encounter_id
  from public.clinical_encounters e
  where e.appointment_id = p_appointment_id and e.status <> 'cancelled';
  if v_encounter_id is not null then
    return v_encounter_id;
  end if;

  v_clinician_id := coalesce(v_appointment.staff_id, v_actor);
  if not exists (
    select 1
    from public.staff_profiles sp
    join public.staff_facilities sf on sf.staff_id = sp.id and sf.facility_id = p_facility_id
    join public.staff_roles sr on sr.staff_id = sp.id and sr.facility_id = p_facility_id
    join public.roles r on r.id = sr.role_id and r.code in ('doctor', 'nurse')
    where sp.id = v_clinician_id and sp.status = 'active'
  ) then
    raise exception using errcode = '22023', message = 'An active facility-assigned clinician is required to start this encounter.';
  end if;

  v_encounter_type := case when v_appointment.appointment_type = 'follow_up' then 'follow_up' else 'consultation' end;
  v_encounter_reference := 'ENC-' || pg_catalog.to_char(pg_catalog.now() at time zone 'Africa/Freetown', 'YYMMDD') || '-' ||
    pg_catalog.upper(pg_catalog.replace(gen_random_uuid()::text, '-', ''));

  insert into public.clinical_encounters (
    encounter_reference, facility_id, patient_id, department_id, assigned_clinician_id,
    appointment_id, queue_entry_id, encounter_type, status, created_by
  ) values (
    v_encounter_reference, p_facility_id, v_appointment.patient_id, v_appointment.department_id,
    v_clinician_id, p_appointment_id, v_queue_id, v_encounter_type, 'waiting', v_actor
  ) returning id into v_encounter_id;

  insert into public.encounter_events (facility_id, encounter_id, actor_user_id, event_type, status, metadata)
  values (p_facility_id, v_encounter_id, v_actor, 'started', 'waiting',
    pg_catalog.jsonb_build_object('appointment_id', p_appointment_id, 'queue_entry_id', v_queue_id));
  insert into public.audit_logs (actor_user_id, facility_id, action, entity_type, entity_id, metadata)
  values (v_actor, p_facility_id, 'clinical.encounter.started', 'clinical_encounter', v_encounter_id,
    pg_catalog.jsonb_build_object('appointment_id', p_appointment_id, 'queue_entry_id', v_queue_id));

  return v_encounter_id;
end;
$$;

create or replace function public.begin_clinical_encounter(p_encounter_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_encounter public.clinical_encounters%rowtype;
  v_queue_status text;
begin
  select e.* into v_encounter from public.clinical_encounters e where e.id = p_encounter_id for update;
  if not found or v_actor is null
    or not public.has_permission('clinical.write', v_encounter.facility_id) then
    raise exception using errcode = '42501', message = 'You cannot begin this clinical encounter.';
  end if;
  if v_encounter.status = 'in_progress' then return v_encounter.id; end if;
  if v_encounter.status <> 'waiting' then
    raise exception using errcode = '22023', message = 'Only a waiting encounter can be started.';
  end if;

  if v_encounter.queue_entry_id is not null then
    select q.status into v_queue_status
    from public.queue_entries q
    where q.id = v_encounter.queue_entry_id and q.facility_id = v_encounter.facility_id
    for update;
    if not found or v_queue_status not in ('waiting', 'in_consultation') then
      raise exception using errcode = '22023', message = 'The linked queue entry is not available.';
    end if;
    if v_queue_status = 'waiting' then
      update public.queue_entries
      set status = 'in_consultation', called_at = coalesce(called_at, pg_catalog.now())
      where id = v_encounter.queue_entry_id and facility_id = v_encounter.facility_id;
    end if;
  end if;

  update public.clinical_encounters
  set status = 'in_progress', started_at = pg_catalog.now()
  where id = v_encounter.id;
  insert into public.encounter_events (facility_id, encounter_id, actor_user_id, event_type, previous_status, status)
  values (v_encounter.facility_id, v_encounter.id, v_actor, 'began', 'waiting', 'in_progress');
  insert into public.audit_logs (actor_user_id, facility_id, action, entity_type, entity_id, metadata)
  values (v_actor, v_encounter.facility_id, 'clinical.encounter.began', 'clinical_encounter', v_encounter.id, '{}'::jsonb);
  return v_encounter.id;
end;
$$;

create or replace function public.save_encounter_assessment(
  p_encounter_id uuid,
  p_assessment jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_encounter public.clinical_encounters%rowtype;
  v_assessment_id uuid;
begin
  if p_assessment is null or pg_catalog.jsonb_typeof(p_assessment) <> 'object'
    or p_assessment - array[
      'systolicBloodPressure', 'diastolicBloodPressure', 'temperatureCelsius', 'pulseBpm',
      'respiratoryRateBpm', 'oxygenSaturationPercent', 'weightKg', 'heightCm', 'painScore',
      'presentingComplaint', 'nursingObservations'
    ] <> '{}'::jsonb
    or exists (
      select 1 from pg_catalog.jsonb_each(p_assessment) as item(key, value)
      where item.key in ('presentingComplaint', 'nursingObservations')
        and pg_catalog.jsonb_typeof(item.value) <> 'string'
    ) then
    raise exception using errcode = '22023', message = 'The nursing assessment fields are invalid.';
  end if;

  select e.* into v_encounter from public.clinical_encounters e where e.id = p_encounter_id for update;
  if not found or v_actor is null or v_encounter.status <> 'in_progress'
    or not public.has_permission('clinical.write', v_encounter.facility_id) then
    raise exception using errcode = '42501', message = 'You cannot record an assessment for this encounter.';
  end if;

  insert into public.encounter_assessments (
    facility_id, encounter_id, patient_id, systolic_blood_pressure, diastolic_blood_pressure,
    temperature_celsius, pulse_bpm, respiratory_rate_bpm, oxygen_saturation_percent,
    weight_kg, height_cm, pain_score, presenting_complaint, nursing_observations, recorded_by
  ) values (
    v_encounter.facility_id, v_encounter.id, v_encounter.patient_id,
    nullif(p_assessment->>'systolicBloodPressure', '')::integer,
    nullif(p_assessment->>'diastolicBloodPressure', '')::integer,
    nullif(p_assessment->>'temperatureCelsius', '')::numeric,
    nullif(p_assessment->>'pulseBpm', '')::integer,
    nullif(p_assessment->>'respiratoryRateBpm', '')::integer,
    nullif(p_assessment->>'oxygenSaturationPercent', '')::numeric,
    nullif(p_assessment->>'weightKg', '')::numeric,
    nullif(p_assessment->>'heightCm', '')::numeric,
    nullif(p_assessment->>'painScore', '')::integer,
    coalesce(p_assessment->>'presentingComplaint', ''),
    coalesce(p_assessment->>'nursingObservations', ''),
    v_actor
  ) returning id into v_assessment_id;

  insert into public.encounter_events (facility_id, encounter_id, actor_user_id, event_type, status, metadata)
  values (v_encounter.facility_id, v_encounter.id, v_actor, 'assessment_recorded', v_encounter.status,
    pg_catalog.jsonb_build_object('assessment_id', v_assessment_id));
  insert into public.audit_logs (actor_user_id, facility_id, action, entity_type, entity_id, metadata)
  values (v_actor, v_encounter.facility_id, 'clinical.assessment.recorded', 'clinical_encounter', v_encounter.id,
    pg_catalog.jsonb_build_object('assessment_id', v_assessment_id));
  return v_assessment_id;
end;
$$;

create or replace function public.save_clinical_note(
  p_encounter_id uuid,
  p_note jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_encounter public.clinical_encounters%rowtype;
  v_revision integer;
  v_note_id uuid;
begin
  if p_note is null or pg_catalog.jsonb_typeof(p_note) <> 'object'
    or p_note - array[
      'historyOfPresentIllness', 'medicalHistory', 'surgicalHistory', 'clinicalExamination',
      'clinicalFindings', 'diagnosis', 'differentialDiagnosis', 'treatmentPlan', 'clinicalNotes',
    'followUpInstructions'
  ] <> '{}'::jsonb
    or exists (
      select 1 from pg_catalog.jsonb_each(p_note) as item(key, value)
      where pg_catalog.jsonb_typeof(item.value) <> 'string'
    ) then
    raise exception using errcode = '22023', message = 'The clinical note fields are invalid.';
  end if;

  select e.* into v_encounter from public.clinical_encounters e where e.id = p_encounter_id for update;
  if not found or v_actor is null or v_encounter.status <> 'in_progress'
    or not public.has_permission('clinical.consult', v_encounter.facility_id) then
    raise exception using errcode = '42501', message = 'You cannot save a consultation note for this encounter.';
  end if;

  select coalesce(pg_catalog.max(n.revision), 0) + 1 into v_revision
  from public.clinical_notes n where n.encounter_id = v_encounter.id;
  insert into public.clinical_notes (
    facility_id, encounter_id, revision, note_status, history_of_present_illness, medical_history,
    surgical_history, clinical_examination, clinical_findings, diagnosis, differential_diagnosis,
    treatment_plan, clinical_notes, follow_up_instructions, author_id
  ) values (
    v_encounter.facility_id, v_encounter.id, v_revision, 'draft',
    coalesce(p_note->>'historyOfPresentIllness', ''), coalesce(p_note->>'medicalHistory', ''),
    coalesce(p_note->>'surgicalHistory', ''), coalesce(p_note->>'clinicalExamination', ''),
    coalesce(p_note->>'clinicalFindings', ''), coalesce(p_note->>'diagnosis', ''),
    coalesce(p_note->>'differentialDiagnosis', ''), coalesce(p_note->>'treatmentPlan', ''),
    coalesce(p_note->>'clinicalNotes', ''), coalesce(p_note->>'followUpInstructions', ''), v_actor
  ) returning id into v_note_id;

  insert into public.encounter_events (facility_id, encounter_id, actor_user_id, event_type, status, metadata)
  values (v_encounter.facility_id, v_encounter.id, v_actor, 'note_saved', v_encounter.status,
    pg_catalog.jsonb_build_object('note_id', v_note_id, 'revision', v_revision));
  insert into public.audit_logs (actor_user_id, facility_id, action, entity_type, entity_id, metadata)
  values (v_actor, v_encounter.facility_id, 'clinical.note.draft_saved', 'clinical_encounter', v_encounter.id,
    pg_catalog.jsonb_build_object('note_id', v_note_id, 'revision', v_revision));
  return v_note_id;
end;
$$;

create or replace function public.create_encounter_order(
  p_encounter_id uuid,
  p_order_type text,
  p_order_name text,
  p_details jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_encounter public.clinical_encounters%rowtype;
  v_allowed_keys text[];
  v_order_id uuid;
begin
  select e.* into v_encounter from public.clinical_encounters e where e.id = p_encounter_id for update;
  if not found or v_actor is null or v_encounter.status <> 'in_progress'
    or not public.has_permission('clinical.consult', v_encounter.facility_id) then
    raise exception using errcode = '42501', message = 'You cannot place orders for this encounter.';
  end if;
  if p_order_type is null or p_order_type not in ('lab_test', 'medication', 'referral', 'follow_up')
    or p_order_name is null or pg_catalog.length(pg_catalog.btrim(p_order_name)) not between 1 and 160
    or p_details is null or pg_catalog.jsonb_typeof(p_details) <> 'object' then
    raise exception using errcode = '22023', message = 'The clinical order details are invalid.';
  end if;

  v_allowed_keys := case p_order_type
    when 'lab_test' then array['testCode', 'priority', 'instructions']
    when 'medication' then array['medicineName', 'strength', 'dose', 'route', 'frequency', 'duration', 'instructions']
    when 'referral' then array['service', 'reason']
    else array['recommendedDate', 'instructions']
  end;
  if exists (select 1 from pg_catalog.jsonb_object_keys(p_details) as keys(key) where not (keys.key = any(v_allowed_keys)))
    or exists (
      select 1 from pg_catalog.jsonb_each(p_details) as item(key, value)
      where pg_catalog.jsonb_typeof(item.value) not in ('string', 'null')
        or pg_catalog.length(item.value #>> '{}') > 1000
    )
    or pg_catalog.jsonb_object_length(p_details) > 10
    or (p_details ?| array['result', 'resultValue', 'dispensed', 'dispensedAt', 'dispensingStatus']) then
    raise exception using errcode = '22023', message = 'Order payload contains unsupported fields.';
  end if;
  if (p_order_type = 'lab_test' and (
      not (p_details ? 'testCode') or pg_catalog.length(pg_catalog.btrim(p_details->>'testCode')) not between 1 and 80
      or coalesce(p_details->>'priority', 'routine') not in ('routine', 'urgent')
    ))
    or (p_order_type = 'medication' and (
      not (p_details ?& array['medicineName', 'dose', 'route', 'frequency'])
      or pg_catalog.btrim(p_details->>'medicineName') = '' or pg_catalog.btrim(p_details->>'dose') = ''
      or pg_catalog.btrim(p_details->>'route') = '' or pg_catalog.btrim(p_details->>'frequency') = ''
    ))
    or (p_order_type = 'referral' and (
      not (p_details ?& array['service', 'reason'])
      or pg_catalog.btrim(p_details->>'service') = '' or pg_catalog.btrim(p_details->>'reason') = ''
    ))
    or (p_order_type = 'follow_up' and p_details ? 'recommendedDate'
      and p_details->>'recommendedDate' is not null
      and p_details->>'recommendedDate' !~ '^\\d{4}-\\d{2}-\\d{2}$') then
    raise exception using errcode = '22023', message = 'Required clinical order details are missing.';
  end if;

  insert into public.encounter_orders (
    facility_id, encounter_id, patient_id, order_type, order_name, details, status, ordered_by
  ) values (
    v_encounter.facility_id, v_encounter.id, v_encounter.patient_id, p_order_type,
    pg_catalog.btrim(p_order_name), p_details, 'ordered', v_actor
  ) returning id into v_order_id;
  insert into public.encounter_events (facility_id, encounter_id, actor_user_id, event_type, status, metadata)
  values (v_encounter.facility_id, v_encounter.id, v_actor, 'order_created', v_encounter.status,
    pg_catalog.jsonb_build_object('order_id', v_order_id, 'order_type', p_order_type));
  insert into public.audit_logs (actor_user_id, facility_id, action, entity_type, entity_id, metadata)
  values (v_actor, v_encounter.facility_id, 'clinical.order.created', 'clinical_encounter', v_encounter.id,
    pg_catalog.jsonb_build_object('order_id', v_order_id, 'order_type', p_order_type));
  return v_order_id;
end;
$$;

create or replace function public.finalize_clinical_encounter(p_encounter_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_encounter public.clinical_encounters%rowtype;
  v_note public.clinical_notes%rowtype;
begin
  select e.* into v_encounter from public.clinical_encounters e where e.id = p_encounter_id for update;
  if not found or v_actor is null
    or not public.has_permission('clinical.finalize', v_encounter.facility_id) then
    raise exception using errcode = '42501', message = 'You cannot finalize this encounter.';
  end if;
  if v_encounter.status = 'completed' then return v_encounter.id; end if;
  if v_encounter.status <> 'in_progress' then
    raise exception using errcode = '22023', message = 'Only an in-progress encounter can be finalized.';
  end if;

  select n.* into v_note
  from public.clinical_notes n
  where n.encounter_id = v_encounter.id and n.note_status = 'draft'
  order by n.revision desc limit 1 for update;
  if not found or pg_catalog.btrim(v_note.diagnosis) = '' then
    raise exception using errcode = '22023', message = 'Save a consultation draft with a documented assessment before finalizing.';
  end if;

  update public.clinical_notes set note_status = 'finalized', finalized_at = pg_catalog.now() where id = v_note.id;
  insert into public.encounter_events (facility_id, encounter_id, actor_user_id, event_type, previous_status, status, metadata)
  values (v_encounter.facility_id, v_encounter.id, v_actor, 'note_finalized', 'draft', 'finalized',
    pg_catalog.jsonb_build_object('note_id', v_note.id));
  update public.clinical_encounters set status = 'completed', completed_at = pg_catalog.now() where id = v_encounter.id;

  if v_encounter.queue_entry_id is not null then
    update public.queue_entries
    set status = 'completed', completed_at = pg_catalog.now()
    where id = v_encounter.queue_entry_id and facility_id = v_encounter.facility_id
      and status = 'in_consultation';
    if not found then
      raise exception using errcode = '22023', message = 'The linked queue entry is not in consultation.';
    end if;
  end if;

  update public.appointments set status = 'completed'
  where id = v_encounter.appointment_id and facility_id = v_encounter.facility_id and status = 'checked_in';
  if not found then
    raise exception using errcode = '22023', message = 'The linked appointment is not checked in.';
  end if;
  insert into public.appointment_events (
    facility_id, appointment_id, actor_user_id, event_type, previous_status, status, scheduled_at, metadata
  )
  select a.facility_id, a.id, v_actor, 'completed', 'checked_in', 'completed', a.scheduled_at,
    pg_catalog.jsonb_build_object('encounter_id', v_encounter.id)
  from public.appointments a where a.id = v_encounter.appointment_id;

  insert into public.encounter_events (facility_id, encounter_id, actor_user_id, event_type, previous_status, status, metadata)
  values (v_encounter.facility_id, v_encounter.id, v_actor, 'completed', 'in_progress', 'completed',
    pg_catalog.jsonb_build_object('final_note_id', v_note.id));
  insert into public.audit_logs (actor_user_id, facility_id, action, entity_type, entity_id, metadata)
  values (v_actor, v_encounter.facility_id, 'clinical.encounter.completed', 'clinical_encounter', v_encounter.id,
    pg_catalog.jsonb_build_object('final_note_id', v_note.id, 'appointment_id', v_encounter.appointment_id, 'queue_entry_id', v_encounter.queue_entry_id));
  return v_encounter.id;
end;
$$;

create or replace function public.cancel_clinical_encounter(
  p_encounter_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_encounter public.clinical_encounters%rowtype;
begin
  select e.* into v_encounter from public.clinical_encounters e where e.id = p_encounter_id for update;
  if not found or v_actor is null
    or not public.has_permission('clinical.cancel', v_encounter.facility_id) then
    raise exception using errcode = '42501', message = 'You cannot cancel this clinical encounter.';
  end if;
  if v_encounter.status = 'cancelled' then return v_encounter.id; end if;
  if v_encounter.status not in ('waiting', 'in_progress') then
    raise exception using errcode = '22023', message = 'Only a waiting or in-progress encounter can be cancelled.';
  end if;
  if p_reason is null or pg_catalog.length(pg_catalog.btrim(p_reason)) not between 5 and 1000 then
    raise exception using errcode = '22023', message = 'Enter a cancellation reason between 5 and 1000 characters.';
  end if;

  if v_encounter.queue_entry_id is not null then
    update public.queue_entries
    set status = 'cancelled', closed_at = pg_catalog.now()
    where id = v_encounter.queue_entry_id and facility_id = v_encounter.facility_id
      and status in ('waiting', 'in_consultation');
    if not found then
      raise exception using errcode = '22023', message = 'The linked queue entry cannot be cancelled from its current state.';
    end if;
  end if;

  update public.appointments
  set status = 'cancelled'
  where id = v_encounter.appointment_id and facility_id = v_encounter.facility_id and status = 'checked_in';
  if not found then
    raise exception using errcode = '22023', message = 'The linked appointment cannot be cancelled from its current state.';
  end if;
  insert into public.appointment_events (
    facility_id, appointment_id, actor_user_id, event_type, previous_status, status, scheduled_at, metadata
  )
  select a.facility_id, a.id, v_actor, 'cancelled', 'checked_in', 'cancelled', a.scheduled_at,
    pg_catalog.jsonb_build_object('encounter_id', v_encounter.id)
  from public.appointments a where a.id = v_encounter.appointment_id;

  update public.clinical_encounters
  set status = 'cancelled', cancelled_at = pg_catalog.now(), cancellation_reason = pg_catalog.btrim(p_reason)
  where id = v_encounter.id;
  insert into public.encounter_events (facility_id, encounter_id, actor_user_id, event_type, previous_status, status)
  values (v_encounter.facility_id, v_encounter.id, v_actor, 'cancelled', v_encounter.status, 'cancelled');
  insert into public.audit_logs (actor_user_id, facility_id, action, entity_type, entity_id, metadata)
  values (v_actor, v_encounter.facility_id, 'clinical.encounter.cancelled', 'clinical_encounter', v_encounter.id,
    pg_catalog.jsonb_build_object('appointment_id', v_encounter.appointment_id, 'queue_entry_id', v_encounter.queue_entry_id));
  return v_encounter.id;
end;
$$;

create or replace function public.create_clinical_addendum(
  p_encounter_id uuid,
  p_content text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_encounter public.clinical_encounters%rowtype;
  v_parent_note_id uuid;
  v_revision integer;
  v_note_id uuid;
begin
  select e.* into v_encounter from public.clinical_encounters e where e.id = p_encounter_id for update;
  if not found or v_actor is null or v_encounter.status <> 'completed'
    or not public.has_permission('clinical.amend', v_encounter.facility_id) then
    raise exception using errcode = '42501', message = 'You cannot amend this clinical encounter.';
  end if;
  if p_content is null or pg_catalog.length(pg_catalog.btrim(p_content)) not between 1 and 5000 then
    raise exception using errcode = '22023', message = 'The addendum text is invalid.';
  end if;

  select n.id into v_parent_note_id
  from public.clinical_notes n
  where n.encounter_id = v_encounter.id and n.note_status = 'finalized'
  order by n.revision desc limit 1;
  if v_parent_note_id is null then
    raise exception using errcode = '22023', message = 'A finalized consultation note is required before an addendum.';
  end if;
  select coalesce(pg_catalog.max(n.revision), 0) + 1 into v_revision
  from public.clinical_notes n where n.encounter_id = v_encounter.id;

  insert into public.clinical_notes (
    facility_id, encounter_id, revision, note_status, parent_note_id, clinical_notes, author_id, finalized_at
  ) values (
    v_encounter.facility_id, v_encounter.id, v_revision, 'addendum', v_parent_note_id,
    pg_catalog.btrim(p_content), v_actor, pg_catalog.now()
  ) returning id into v_note_id;
  insert into public.encounter_events (facility_id, encounter_id, actor_user_id, event_type, status, metadata)
  values (v_encounter.facility_id, v_encounter.id, v_actor, 'amended', 'completed',
    pg_catalog.jsonb_build_object('note_id', v_note_id, 'parent_note_id', v_parent_note_id, 'revision', v_revision));
  insert into public.audit_logs (actor_user_id, facility_id, action, entity_type, entity_id, metadata)
  values (v_actor, v_encounter.facility_id, 'clinical.encounter.amended', 'clinical_encounter', v_encounter.id,
    pg_catalog.jsonb_build_object('note_id', v_note_id, 'parent_note_id', v_parent_note_id, 'revision', v_revision));
  return v_note_id;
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
  if v_new_status <> v_current_status and exists (
    select 1 from public.clinical_encounters e
    where e.appointment_id = v_appointment_id and e.status in ('waiting', 'in_progress')
  ) then
    raise exception using errcode = '22023', message = 'Use the clinical encounter workflow to begin, complete, or cancel this visit.';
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
    update public.appointments set status = v_new_status
    where id = v_appointment_id and status = 'checked_in';
    select a.scheduled_at into v_scheduled_at from public.appointments a where a.id = v_appointment_id;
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

revoke all on function public.update_queue_entry(uuid, text, text) from public, anon, authenticated;
grant execute on function public.update_queue_entry(uuid, text, text) to authenticated;

revoke all on function public.prevent_finalized_clinical_note_mutation() from public, anon, authenticated;
revoke all on function public.set_clinical_encounter_updated_at() from public, anon, authenticated;
revoke all on function public.prevent_clinical_encounter_delete() from public, anon, authenticated;
revoke all on function public.encounter_module_ready() from public, anon, authenticated;
revoke all on function public.list_encounter_candidates(uuid, date) from public, anon, authenticated;
revoke all on function public.get_patient_clinical_context(uuid, uuid) from public, anon, authenticated;
revoke all on function public.get_encounter_record(uuid) from public, anon, authenticated;
revoke all on function public.start_clinical_encounter(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.begin_clinical_encounter(uuid) from public, anon, authenticated;
revoke all on function public.save_encounter_assessment(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.save_clinical_note(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.create_encounter_order(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.finalize_clinical_encounter(uuid) from public, anon, authenticated;
revoke all on function public.cancel_clinical_encounter(uuid, text) from public, anon, authenticated;
revoke all on function public.create_clinical_addendum(uuid, text) from public, anon, authenticated;

grant execute on function public.encounter_module_ready() to authenticated;
grant execute on function public.list_encounter_candidates(uuid, date) to authenticated;
grant execute on function public.get_patient_clinical_context(uuid, uuid) to authenticated;
grant execute on function public.get_encounter_record(uuid) to authenticated;
grant execute on function public.start_clinical_encounter(uuid, uuid, uuid) to authenticated;
grant execute on function public.begin_clinical_encounter(uuid) to authenticated;
grant execute on function public.save_encounter_assessment(uuid, jsonb) to authenticated;
grant execute on function public.save_clinical_note(uuid, jsonb) to authenticated;
grant execute on function public.create_encounter_order(uuid, text, text, jsonb) to authenticated;
grant execute on function public.finalize_clinical_encounter(uuid) to authenticated;
grant execute on function public.cancel_clinical_encounter(uuid, text) to authenticated;
grant execute on function public.create_clinical_addendum(uuid, text) to authenticated;

commit;

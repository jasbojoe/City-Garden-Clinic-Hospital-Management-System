begin;

create extension if not exists pgcrypto with schema extensions;

alter table public.patient_registration_requests
  add column if not exists request_fingerprint text;

create or replace function public.register_patient(
  p_facility_id uuid,
  p_patient jsonb,
  p_emergency_contact jsonb,
  p_allergies jsonb,
  p_request_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_patient_id uuid;
  v_request_fingerprint text;
  v_existing_fingerprint text;
  v_allergy jsonb;
begin
  if v_actor is null or not public.has_permission('patients.register', p_facility_id) then
    raise exception using errcode = '42501', message = 'Patient registration is not permitted.';
  end if;

  if p_request_id is null or p_facility_id is null then
    raise exception using errcode = '22023', message = 'A registration request id and facility are required.';
  end if;

  if p_patient is null or pg_catalog.jsonb_typeof(p_patient) <> 'object'
    or p_allergies is null or pg_catalog.jsonb_typeof(p_allergies) <> 'array'
    or pg_catalog.jsonb_array_length(p_allergies) > 20 then
    raise exception using errcode = '22023', message = 'Patient registration details are invalid.';
  end if;

  if p_emergency_contact is not null and (
    pg_catalog.jsonb_typeof(p_emergency_contact) <> 'object'
    or nullif(pg_catalog.btrim(p_emergency_contact ->> 'full_name'), '') is null
    or pg_catalog.length(pg_catalog.btrim(p_emergency_contact ->> 'full_name')) > 160
    or nullif(pg_catalog.btrim(p_emergency_contact ->> 'phone'), '') is null
    or pg_catalog.length(pg_catalog.btrim(p_emergency_contact ->> 'phone')) > 40
    or pg_catalog.length(pg_catalog.btrim(p_emergency_contact ->> 'relationship')) > 100
    or pg_catalog.length(pg_catalog.btrim(p_emergency_contact ->> 'address')) > 500
  ) then
    raise exception using errcode = '22023', message = 'Emergency contact details are invalid.';
  end if;

  v_request_fingerprint := pg_catalog.encode(
    extensions.digest(
      pg_catalog.convert_to(
        pg_catalog.jsonb_build_object(
          'facility_id', p_facility_id,
          'patient', p_patient,
          'emergency_contact', p_emergency_contact,
          'allergies', p_allergies
        )::text,
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_actor::text || ':' || p_request_id::text, 0)
  );

  select r.patient_id, r.request_fingerprint
    into v_patient_id, v_existing_fingerprint
  from public.patient_registration_requests r
  where r.actor_user_id = v_actor and r.request_id = p_request_id;

  if found then
    if v_existing_fingerprint is not null and v_existing_fingerprint <> v_request_fingerprint then
      raise exception using errcode = '22023', message = 'The registration request id was already used for different details.';
    end if;
    return v_patient_id;
  end if;

  if nullif(pg_catalog.btrim(p_patient ->> 'first_name'), '') is null
    or pg_catalog.length(pg_catalog.btrim(p_patient ->> 'first_name')) > 100
    or nullif(pg_catalog.btrim(p_patient ->> 'last_name'), '') is null
    or pg_catalog.length(pg_catalog.btrim(p_patient ->> 'last_name')) > 100
    or pg_catalog.length(pg_catalog.btrim(p_patient ->> 'middle_name')) > 100
    or pg_catalog.length(pg_catalog.btrim(p_patient ->> 'phone_primary')) > 40
    or pg_catalog.length(pg_catalog.btrim(p_patient ->> 'phone_secondary')) > 40
    or pg_catalog.length(pg_catalog.btrim(p_patient ->> 'email')) > 254
    or pg_catalog.length(pg_catalog.btrim(p_patient ->> 'address_line_1')) > 200
    or pg_catalog.length(pg_catalog.btrim(p_patient ->> 'address_line_2')) > 200
    or pg_catalog.length(pg_catalog.btrim(p_patient ->> 'city')) > 120
    or pg_catalog.length(pg_catalog.btrim(p_patient ->> 'region')) > 120
    or pg_catalog.length(pg_catalog.btrim(p_patient ->> 'country')) > 100 then
    raise exception using errcode = '22023', message = 'Patient registration details are invalid.';
  end if;

  if p_patient ? 'next_of_kin' and (p_patient -> 'next_of_kin') <> 'null'::jsonb then
    if pg_catalog.jsonb_typeof(p_patient -> 'next_of_kin') <> 'object'
      or nullif(pg_catalog.btrim(p_patient #>> '{next_of_kin,full_name}'), '') is null
      or pg_catalog.length(pg_catalog.btrim(p_patient #>> '{next_of_kin,full_name}')) > 160
      or nullif(pg_catalog.btrim(p_patient #>> '{next_of_kin,phone}'), '') is null
      or pg_catalog.length(pg_catalog.btrim(p_patient #>> '{next_of_kin,phone}')) > 40
      or pg_catalog.length(pg_catalog.btrim(p_patient #>> '{next_of_kin,relationship}')) > 100 then
      raise exception using errcode = '22023', message = 'Next-of-kin contact details are invalid.';
    end if;
    if not public.has_permission('patients.contacts.manage', p_facility_id) then
      raise exception using errcode = '42501', message = 'Patient contact management is not permitted.';
    end if;
  end if;

  if pg_catalog.jsonb_array_length(p_allergies) > 0
    and not public.has_permission('patients.allergies.record', p_facility_id) then
    raise exception using errcode = '42501', message = 'Patient allergy recording is not permitted.';
  end if;

  insert into public.patients (
    facility_id, mrn, first_name, middle_name, last_name, date_of_birth,
    date_of_birth_estimated, gender, phone_primary, phone_secondary, email,
    address_line_1, address_line_2, city, region, country, status, created_by
  ) values (
    p_facility_id,
    public.generate_patient_mrn(),
    pg_catalog.btrim(p_patient ->> 'first_name'),
    nullif(pg_catalog.btrim(p_patient ->> 'middle_name'), ''),
    pg_catalog.btrim(p_patient ->> 'last_name'),
    nullif(p_patient ->> 'date_of_birth', '')::date,
    coalesce((p_patient ->> 'date_of_birth_estimated')::boolean, false),
    coalesce(nullif(pg_catalog.lower(p_patient ->> 'gender'), ''), 'unknown'),
    nullif(pg_catalog.btrim(p_patient ->> 'phone_primary'), ''),
    nullif(pg_catalog.btrim(p_patient ->> 'phone_secondary'), ''),
    nullif(pg_catalog.btrim(p_patient ->> 'email'), ''),
    nullif(pg_catalog.btrim(p_patient ->> 'address_line_1'), ''),
    nullif(pg_catalog.btrim(p_patient ->> 'address_line_2'), ''),
    nullif(pg_catalog.btrim(p_patient ->> 'city'), ''),
    nullif(pg_catalog.btrim(p_patient ->> 'region'), ''),
    coalesce(nullif(pg_catalog.btrim(p_patient ->> 'country'), ''), 'Sierra Leone'),
    'active', v_actor
  ) returning id into v_patient_id;

  if p_emergency_contact is not null
    and nullif(pg_catalog.btrim(p_emergency_contact ->> 'full_name'), '') is not null
    and nullif(pg_catalog.btrim(p_emergency_contact ->> 'phone'), '') is not null then
    insert into public.patient_contacts (patient_id, contact_type, full_name, relationship, phone, address, is_primary)
    values (
      v_patient_id,
      'emergency',
      pg_catalog.btrim(p_emergency_contact ->> 'full_name'),
      nullif(pg_catalog.btrim(p_emergency_contact ->> 'relationship'), ''),
      pg_catalog.btrim(p_emergency_contact ->> 'phone'),
      nullif(pg_catalog.btrim(p_emergency_contact ->> 'address'), ''),
      true
    );
  end if;

  if p_patient ? 'next_of_kin' and (p_patient -> 'next_of_kin') <> 'null'::jsonb then
    insert into public.patient_contacts (patient_id, contact_type, full_name, relationship, phone, address, is_primary)
    values (
      v_patient_id,
      'next_of_kin',
      pg_catalog.btrim(p_patient #>> '{next_of_kin,full_name}'),
      nullif(pg_catalog.btrim(p_patient #>> '{next_of_kin,relationship}'), ''),
      pg_catalog.btrim(p_patient #>> '{next_of_kin,phone}'),
      nullif(pg_catalog.btrim(p_patient #>> '{next_of_kin,address}'), ''),
      false
    );
  end if;

  for v_allergy in select value from pg_catalog.jsonb_array_elements(p_allergies)
  loop
    if pg_catalog.jsonb_typeof(v_allergy) <> 'string'
      or nullif(pg_catalog.btrim(v_allergy #>> '{}'), '') is null
      or pg_catalog.length(pg_catalog.btrim(v_allergy #>> '{}')) > 160 then
      raise exception using errcode = '22023', message = 'Allergy names are invalid.';
    end if;
    insert into public.patient_allergies (patient_id, allergen, recorded_by)
    values (v_patient_id, pg_catalog.btrim(v_allergy #>> '{}'), v_actor);
  end loop;

  insert into public.patient_registration_requests (actor_user_id, request_id, patient_id, request_fingerprint)
  values (v_actor, p_request_id, v_patient_id, v_request_fingerprint);

  return v_patient_id;
end;
$$;

create or replace function public.get_patient_registration_result(
  p_facility_id uuid,
  p_patient jsonb,
  p_emergency_contact jsonb,
  p_allergies jsonb,
  p_request_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_patient_id uuid;
  v_saved_fingerprint text;
  v_request_fingerprint text;
begin
  if v_actor is null or p_facility_id is null or p_request_id is null
    or not public.has_permission('patients.register', p_facility_id) then
    raise exception using errcode = '42501', message = 'Patient registration is not permitted.';
  end if;

  if p_patient is null or pg_catalog.jsonb_typeof(p_patient) <> 'object'
    or p_allergies is null or pg_catalog.jsonb_typeof(p_allergies) <> 'array' then
    raise exception using errcode = '22023', message = 'Patient registration details are invalid.';
  end if;

  v_request_fingerprint := pg_catalog.encode(
    extensions.digest(
      pg_catalog.convert_to(
        pg_catalog.jsonb_build_object(
          'facility_id', p_facility_id,
          'patient', p_patient,
          'emergency_contact', p_emergency_contact,
          'allergies', p_allergies
        )::text,
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );

  select r.patient_id, r.request_fingerprint
    into v_patient_id, v_saved_fingerprint
  from public.patient_registration_requests r
  where r.actor_user_id = v_actor
    and r.request_id = p_request_id
    and r.patient_id in (
      select p.id from public.patients p
      where p.id = r.patient_id and p.facility_id = p_facility_id
    );

  if not found then
    return null;
  end if;

  if v_saved_fingerprint is not null and v_saved_fingerprint <> v_request_fingerprint then
    raise exception using errcode = '22023', message = 'The registration request id was already used for different details.';
  end if;

  return v_patient_id;
end;
$$;

revoke all on function public.register_patient(uuid, jsonb, jsonb, jsonb, uuid) from public, anon, authenticated;
revoke all on function public.get_patient_registration_result(uuid, jsonb, jsonb, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.register_patient(uuid, jsonb, jsonb, jsonb, uuid) to authenticated;
grant execute on function public.get_patient_registration_result(uuid, jsonb, jsonb, jsonb, uuid) to authenticated;

commit;

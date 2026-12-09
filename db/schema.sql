-- Yardline core schema. PostgreSQL 16 + PostGIS 3 + TimescaleDB 2.
-- Every tenant-owned table carries tenant_id and is covered by row-level security
-- (bottom of file). The API sets app.tenant_id per transaction from the verified token.

create extension if not exists postgis;
create extension if not exists timescaledb;
create extension if not exists btree_gist;

-- ---------------------------------------------------------------- tenancy
create table plan (
  id                text primary key,             -- starter | fleet | enterprise
  name              text not null,
  base_monthly      numeric(10,2) not null,
  included_assets   int not null,
  per_asset_monthly numeric(8,2) not null,
  limits            jsonb not null default '{}'   -- {"users":25,"api_calls_day":50000,"history_days":400}
);

create table tenant (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  plan_id     text not null references plan(id),
  currency    char(3) not null default 'USD',
  time_zone   text not null default 'UTC',
  status      text not null default 'active' check (status in ('trial','active','past_due','suspended','closed')),
  created_at  timestamptz not null default now()
);

create table app_user (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  email       text not null,
  name        text not null,
  phone       text,
  locale      text not null default 'en',
  time_zone   text,
  quiet_hours jsonb,                               -- {"from":"21:00","to":"06:00","except":["critical"]}
  party_id    uuid,                                -- set for customer and supplier users
  disabled_at timestamptz,
  unique (tenant_id, email)
);

create table role (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  name        text not null,                       -- fleet_manager, dispatcher, operator, finance, admin, customer
  permissions text[] not null,                     -- 'asset:read', 'ledger:approve', 'invoice:export', ...
  unique (tenant_id, name)
);

-- Attribute scope: a grant can be limited to one project or one customer party.
create table user_role (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  user_id     uuid not null references app_user(id),
  role_id     uuid not null references role(id),
  project_id  uuid,                                -- null = all projects
  party_id    uuid,                                -- customer portal users: their own party only
  unique nulls not distinct (user_id, role_id, project_id, party_id)
);

create table party (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  kind        text not null check (kind in ('customer','supplier','subcontractor')),
  name        text not null,
  accounting_ref text,                             -- id in Xero / QuickBooks / Sage / SAP
  unique (tenant_id, kind, name)
);

-- ---------------------------------------------------------------- assets
create table asset_class (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid references tenant(id),          -- null = platform catalogue
  code        text not null,                       -- EXC-30T, CRN-MOB-50, GEN-100KVA
  name        text not null,
  category    text not null check (category in ('vehicle','earthmoving','lifting','power','lighting','trailer','attachment','tool')),
  idle_rule   jsonb not null default '{}',         -- see docs: engine-state rules per class
  unique (tenant_id, code)
);

create table site (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  project_id  uuid,
  name        text not null,
  kind        text not null check (kind in ('jobsite','yard','workshop','supplier','customer','restricted')),
  boundary    geography(Polygon, 4326) not null,
  working_hours jsonb not null default '{"mon-fri":["06:00","18:00"]}',
  time_zone   text not null
);
create index site_boundary_gix on site using gist (boundary);

create table asset (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenant(id),
  code          text not null,                     -- fleet number painted on the machine
  class_id      uuid not null references asset_class(id),
  name          text not null,
  make          text, model text, year smallint,
  serial_vin    text,
  ownership     text not null check (ownership in ('owned','leased','rented_in','customer_owned')),
  owner_party_id uuid references party(id),
  parent_asset_id uuid references asset(id),       -- attachments and companion equipment
  status        text not null default 'available'
                check (status in ('available','assigned','on_rent','in_transit','maintenance','down','retired')),
  specs         jsonb not null default '{}',       -- operating weight, lift capacity, kVA, axle loads
  home_site_id  uuid references site(id),
  cost_profile  jsonb not null default '{}',       -- ownership/h, operating/h, idle/h for chargebacks
  created_at    timestamptz not null default now(),
  unique (tenant_id, code)
);

create table device (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  kind        text not null check (kind in ('gps_tracker','can_tracker','obd_dongle','ble_tag','battery_tracker','oem_api','gateway')),
  vendor      text not null, model text not null,
  identifier  text not null,                       -- IMEI, BLE MAC, OEM equipment id
  protocol    text not null,                       -- teltonika_codec8e, queclink, j1939_gateway, aemp2, ...
  firmware    text,
  sim_iccid   text,
  credential_fingerprint text,                     -- per-device cert or token, never shared
  status      text not null default 'provisioned' check (status in ('provisioned','active','offline','retired')),
  last_seen_at timestamptz,
  unique (protocol, identifier)
);

create table device_install (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  device_id   uuid not null references device(id),
  asset_id    uuid not null references asset(id),
  period      tstzrange not null,
  installer_id uuid references app_user(id),
  wiring      jsonb not null default '{}',         -- ignition source, CAN tap point, bitrate, inputs
  photo_keys  text[] not null default '{}',
  exclude using gist (device_id with =, period with &&)
);

-- ---------------------------------------------------------------- projects
create table project (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  code        text not null,
  name        text not null,
  customer_party_id uuid references party(id),
  status      text not null default 'active' check (status in ('planned','active','closed')),
  dates       daterange not null,
  equipment_budget numeric(12,2),
  unique (tenant_id, code)
);
alter table site add foreign key (project_id) references project(id);

create table cost_code (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  project_id  uuid not null references project(id),
  code        text not null,                       -- 02-315
  name        text not null,                       -- Trenching
  unique (project_id, code)
);

create table task (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  project_id  uuid not null references project(id),
  site_id     uuid references site(id),
  cost_code_id uuid references cost_code(id),
  name        text not null,
  planned     tstzrange not null,
  required_class_id uuid references asset_class(id),
  crew_size   smallint not null default 0,
  crew_cost_per_hour numeric(8,2) not null default 0,
  penalty_per_day numeric(10,2) not null default 0, -- liquidated damages exposure if the task slips
  depends_on  uuid[] not null default '{}'
);

create table assignment (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  asset_id    uuid not null references asset(id),
  project_id  uuid not null references project(id),
  site_id     uuid references site(id),
  task_id     uuid references task(id),
  cost_code_id uuid references cost_code(id),
  operator_id uuid references app_user(id),
  period      tstzrange not null,
  status      text not null default 'planned' check (status in ('planned','active','done','cancelled')),
  exclude using gist (asset_id with =, period with &&) where (status in ('planned','active'))
);

create table operator_certification (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  user_id     uuid not null references app_user(id),
  kind        text not null,                       -- crane operator card, excavator > 10 t, slinger/signaller
  class_id    uuid references asset_class(id),
  expires_on  date not null,
  document_key text
);

-- ---------------------------------------------------------------- telemetry (hypertables)
-- Raw frames are kept as received for replay and audit. Decoders are versioned.
create table telemetry_raw (
  time        timestamptz not null,                -- device timestamp
  received_at timestamptz not null default now(),
  tenant_id   uuid not null,
  device_id   uuid not null,
  protocol    text not null,
  seq         bigint,
  payload     bytea not null
);
select create_hypertable('telemetry_raw', 'time', chunk_time_interval => interval '1 day');

create table asset_position (
  time        timestamptz not null,
  tenant_id   uuid not null,
  asset_id    uuid not null,
  device_id   uuid not null,
  geom        geography(Point, 4326) not null,
  speed_kmh   real, heading smallint, hdop real, sats smallint,
  ignition    boolean,
  quality     smallint not null default 0          -- bit flags: 1 no fix, 2 high hdop, 4 jump, 8 late, 16 jamming suspected
);
select create_hypertable('asset_position', 'time', chunk_time_interval => interval '1 day');
create index asset_position_asset_time on asset_position (asset_id, time desc);

create table can_reading (
  time        timestamptz not null,
  tenant_id   uuid not null,
  asset_id    uuid not null,
  spn         int not null,                        -- J1939 SPN, or 100000+PID for OBD-II
  value       double precision,                    -- null when not available / error
  raw         bigint not null,
  quality     smallint not null,                   -- 0 ok, 1 not available, 2 error, 3 out of range
  decoder_version text not null
);
select create_hypertable('can_reading', 'time', chunk_time_interval => interval '1 day');
create index can_reading_asset_spn on can_reading (asset_id, spn, time desc);

create table engine_state (
  tenant_id   uuid not null,
  asset_id    uuid not null references asset(id),
  period      tstzrange not null,
  state       text not null check (state in ('off','idle','working','travel','unknown')),
  site_id     uuid references site(id),
  rule_version int not null,
  exclude using gist (asset_id with =, period with &&)
);

create table fault_event (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  asset_id    uuid not null references asset(id),
  source_address smallint,
  spn         int not null, fmi smallint not null, occurrences smallint,
  lamp        text check (lamp in ('mil','red_stop','amber_warning','protect')),
  first_seen  timestamptz not null, last_seen timestamptz not null,
  cleared_at  timestamptz
);

-- ---------------------------------------------------------------- hours ledger
-- Append-only. Corrections are new rows that reference the row they correct.
-- Approval is a separate table so ledger rows are never touched again.
create table hours_ledger (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  asset_id    uuid not null references asset(id),
  day         date not null,                       -- in the site's time zone
  engine_hours numeric(6,2) not null,
  productive_hours numeric(6,2) not null,
  idle_hours  numeric(6,2) not null,
  source      text not null check (source in ('telematics','manual','adjustment','oem_api')),
  adjusts     uuid references hours_ledger(id),
  reason      text,
  quality     text not null default 'ok' check (quality in ('ok','gap','suspect')),
  project_id  uuid references project(id),
  cost_code_id uuid references cost_code(id),
  contract_id uuid,
  evidence    jsonb not null default '[]',         -- trip ids, telemetry windows, photo keys
  rule_version int not null,
  author_id   uuid not null,
  created_at  timestamptz not null default now(),
  idempotency_key text not null,
  unique (tenant_id, idempotency_key),
  check ((source = 'adjustment') = (adjusts is not null)),
  check (source = 'adjustment' or (engine_hours >= 0 and productive_hours >= 0 and idle_hours >= 0
                                     and productive_hours + idle_hours = engine_hours))
);
create index hours_ledger_asset_day on hours_ledger (asset_id, day);

create table ledger_decision (
  entry_id    uuid primary key references hours_ledger(id),
  tenant_id   uuid not null,
  decision    text not null check (decision in ('approved','rejected')),
  decided_by  uuid not null,                       -- 'system' user for clean telematics
  decided_at  timestamptz not null default now()
);

create function forbid_change() returns trigger language plpgsql as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'insufficient_privilege';
end $$;
create trigger hours_ledger_immutable before update or delete on hours_ledger
  for each row execute function forbid_change();
create trigger ledger_decision_immutable before update or delete on ledger_decision
  for each row execute function forbid_change();

create function ledger_four_eyes() returns trigger language plpgsql as $$
begin
  if exists (select 1 from hours_ledger h where h.id = new.entry_id and h.author_id = new.decided_by
             and h.source <> 'telematics') then
    raise exception 'author cannot decide own ledger entry';
  end if;
  return new;
end $$;
create trigger ledger_decision_four_eyes before insert on ledger_decision
  for each row execute function ledger_four_eyes();

-- The rating engine reads only this view.
create view ledger_effective as
select b.tenant_id, b.asset_id, b.day, b.project_id, b.cost_code_id, b.contract_id,
       b.engine_hours + coalesce(sum(a.engine_hours), 0)         as engine_hours,
       b.productive_hours + coalesce(sum(a.productive_hours), 0) as productive_hours,
       b.idle_hours + coalesce(sum(a.idle_hours), 0)             as idle_hours,
       array_prepend(b.id, coalesce(array_agg(a.id) filter (where a.id is not null), '{}')) as entry_ids
from hours_ledger b
join ledger_decision bd on bd.entry_id = b.id and bd.decision = 'approved'
left join (hours_ledger a join ledger_decision ad on ad.entry_id = a.id and ad.decision = 'approved')
       on a.adjusts = b.id
where b.source <> 'adjustment'
group by b.id;

-- ---------------------------------------------------------------- rentals
create table rate_card (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  party_id    uuid references party(id),           -- supplier (rented in) or null for our own price list
  class_id    uuid not null references asset_class(id),
  currency    char(3) not null,
  hourly numeric(10,2) not null default 0, daily numeric(10,2) not null default 0,
  weekly numeric(10,2) not null default 0, four_week numeric(10,2) not null default 0,
  hours_day numeric(4,1) not null default 8, hours_week numeric(5,1) not null default 40,
  hours_four_week numeric(5,1) not null default 160,
  overtime_factor numeric(4,3) not null default 0.5,
  overtime_premium numeric(4,3) not null default 1.5,
  min_hours_day numeric(4,1) not null default 0,
  idle_factor numeric(4,3) not null default 1,
  standby_factor numeric(4,3) not null default 0.5,
  damage_waiver_pct numeric(5,2) not null default 0,
  valid       daterange not null
);

create table rental_contract (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  number      text not null,
  direction   text not null check (direction in ('in','out')),
  counterparty_id uuid not null references party(id),
  asset_id    uuid not null references asset(id),
  project_id  uuid references project(id),
  basis       text not null check (basis in ('time','meter')),
  rate_card_id uuid not null references rate_card(id),
  on_rent     date not null,
  planned_off date,
  off_rent    date,                                -- call-off date, inclusive
  hours_cap   numeric(8,1),
  amount_cap  numeric(12,2),
  transport   numeric(10,2) not null default 0,
  po_number   text,
  unique (tenant_id, number)
);
alter table hours_ledger add foreign key (contract_id) references rental_contract(id);

create table rental_event (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  contract_id uuid not null references rental_contract(id),
  kind        text not null check (kind in ('on_rent','extended','standby_start','standby_end',
                                            'breakdown_start','breakdown_end','call_off','collected')),
  at          timestamptz not null,
  actor_id    uuid not null,
  reference   text,                                -- supplier call-off number, photo, email id
  note        text
);

-- ---------------------------------------------------------------- invoicing
create table invoice (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  direction   text not null check (direction in ('receivable','payable','chargeback','platform')),
  party_id    uuid references party(id),
  number      text not null,
  period      daterange not null,
  currency    char(3) not null,
  status      text not null default 'draft' check (status in ('draft','approved','sent','paid','disputed','void')),
  total       numeric(12,2) not null default 0,
  rating_version text not null,
  exported_at timestamptz,
  unique (tenant_id, direction, number)
);

create table invoice_line (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  invoice_id  uuid not null references invoice(id),
  contract_id uuid references rental_contract(id),
  project_id  uuid references project(id),
  cost_code_id uuid references cost_code(id),
  code        text not null,                       -- RENT, OT, STANDBY, WORK, IDLE, MIN, DW, TRN, SUB
  description text not null,
  quantity    numeric(10,2) not null,
  unit        text not null,
  unit_price  numeric(10,2) not null,
  amount      numeric(12,2) not null
);

-- Every rated line points at the ledger rows it was computed from.
create table invoice_line_evidence (
  tenant_id   uuid not null,
  line_id     uuid not null references invoice_line(id),
  ledger_entry_id uuid not null references hours_ledger(id),
  primary key (line_id, ledger_entry_id)
);

create table reconciliation_finding (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  invoice_id  uuid not null references invoice(id),  -- the supplier invoice (direction payable)
  code        text not null,
  billed      numeric(12,2) not null,
  expected    numeric(12,2) not null,
  reason      text not null,
  status      text not null default 'open' check (status in ('open','disputed','accepted','credited'))
);

create table subscription (
  tenant_id   uuid primary key references tenant(id),
  plan_id     text not null references plan(id),
  current_period daterange not null,
  payment_status text not null default 'ok' check (payment_status in ('ok','failed','retrying','disputed')),
  processor_ref text
);

create table usage_meter (
  tenant_id   uuid not null references tenant(id),
  day         date not null,
  active_assets int not null, devices int not null,
  sms_sent    int not null default 0, api_calls int not null default 0,
  primary key (tenant_id, day)
);

-- ---------------------------------------------------------------- logistics
create table delivery (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  number      text not null,
  customer_party_id uuid references party(id),
  project_id  uuid references project(id),
  site_id     uuid not null references site(id),
  kind        text not null check (kind in ('equipment','material','concrete')),
  vehicle_asset_id uuid references asset(id),
  driver_id   uuid references app_user(id),
  status      text not null default 'planned'
              check (status in ('planned','dispatched','loading','en_route','on_site','delivered','rejected','cancelled')),
  time_window tstzrange,
  eta         timestamptz,
  planned_route geography(LineString, 4326),
  discharge_by timestamptz,                         -- concrete: batch time + allowed minutes
  unique (tenant_id, number)
);

create table delivery_item (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  delivery_id uuid not null references delivery(id),
  description text not null, unit text not null,
  qty_ordered numeric(10,2) not null,
  qty_delivered numeric(10,2),
  qty_rejected numeric(10,2),
  reject_reason text
);

create table proof_of_delivery (
  delivery_id uuid primary key references delivery(id),
  tenant_id   uuid not null,
  signed_by   text not null,
  signature_key text not null,
  photo_keys  text[] not null default '{}',
  geom        geography(Point, 4326),
  captured_at timestamptz not null,                -- device clock
  received_at timestamptz not null default now(),  -- server clock, differs when captured offline
  client_mutation_id uuid not null unique
);

-- ---------------------------------------------------------------- maintenance
create table service_plan (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  class_id    uuid references asset_class(id),
  asset_id    uuid references asset(id),
  name        text not null,                       -- 500 h service
  every_hours numeric(7,1), every_days int,
  checklist   jsonb not null default '[]'
);

create table work_order (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  asset_id    uuid not null references asset(id),
  kind        text not null check (kind in ('service','repair','defect','inspection')),
  status      text not null default 'open' check (status in ('open','scheduled','in_progress','done','cancelled')),
  due_at_hours numeric(8,1), due_on date,
  downtime    tstzrange,
  parts_cost  numeric(10,2) not null default 0, labour_cost numeric(10,2) not null default 0,
  fault_event_id uuid references fault_event(id)
);

create table inspection (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  asset_id    uuid not null references asset(id),
  operator_id uuid not null references app_user(id),
  template    text not null,
  result      text not null check (result in ('pass','pass_with_defects','fail')),
  answers     jsonb not null,
  photo_keys  text[] not null default '{}',
  captured_at timestamptz not null,
  client_mutation_id uuid not null unique
);

-- ---------------------------------------------------------------- alerts
create table escalation_policy (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  name        text not null,
  steps       jsonb not null   -- [{"after_s":0,"notify":["role:site_lead"],"channels":["push","sms"]}, {"after_s":600,...}]
);

create table alert_rule (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  version     int not null default 1,
  name        text not null,
  event_type  text not null,                       -- idle_exceeded, geofence_exit, dtc_active, ...
  condition   jsonb not null,                      -- {"metric":"idle_minutes","op":">","value":20}
  min_duration_s int not null default 0,
  schedule    jsonb,                               -- active windows; null = always
  scope       jsonb not null default '{}',         -- classes, projects, sites, ownership
  severity    text not null check (severity in ('critical','high','info')),
  cooldown_s  int not null default 900,
  group_window_s int not null default 120,
  suppress_in_maintenance boolean not null default true,
  escalation_policy_id uuid references escalation_policy(id),
  enabled     boolean not null default true
);

create table alert (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id),
  rule_id     uuid references alert_rule(id),
  rule_version int,
  dedup_key   text not null,                       -- rule + asset + condition instance
  severity    text not null check (severity in ('critical','high','info')),
  asset_id    uuid references asset(id),
  project_id  uuid references project(id),
  status      text not null default 'open'
              check (status in ('open','acknowledged','snoozed','resolved','suppressed')),
  first_at    timestamptz not null, last_at timestamptz not null,
  occurrences int not null default 1,
  explanation text not null,
  estimated_cost numeric(12,2),
  cost_basis  jsonb,                               -- the inputs behind estimated_cost
  recommendation jsonb not null,
  assignee_id uuid references app_user(id),
  snoozed_until timestamptz
);
create unique index alert_open_dedup on alert (tenant_id, dedup_key) where status in ('open','acknowledged','snoozed');

create table alert_activity (
  id          bigserial primary key,
  alert_id    uuid not null references alert(id),
  tenant_id   uuid not null,
  at          timestamptz not null default now(),
  actor_id    uuid,                                -- null = system
  kind        text not null check (kind in ('created','grouped','notified','delivered','read','acknowledged',
                                            'reminded','escalated','assigned','commented','snoozed','resolved','reopened')),
  detail      jsonb not null default '{}'
);
create trigger alert_activity_immutable before update or delete on alert_activity
  for each row execute function forbid_change();

create table notification (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  alert_id    uuid not null references alert(id),
  user_id     uuid not null references app_user(id),
  channel     text not null check (channel in ('push','sms','email','voice','webhook','in_app')),
  idempotency_key text not null unique,           -- alert id + step + user + channel
  status      text not null default 'queued' check (status in ('queued','sent','delivered','failed','dead')),
  attempts    smallint not null default 0,
  queued_at   timestamptz not null default now(),
  sent_at     timestamptz, delivered_at timestamptz,
  provider_receipt jsonb
);

-- ---------------------------------------------------------------- alternative plans
create table incident (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  alert_id    uuid references alert(id),
  task_id     uuid references task(id),
  asset_id    uuid references asset(id),
  opened_at   timestamptz not null default now(),
  closed_at   timestamptz
);

create table plan_option (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  incident_id uuid not null references incident(id),
  rank        smallint not null,
  kind        text not null check (kind in ('substitute_owned','rent','reschedule','reassign_operator','transfer_delivery','reroute','wait_repair')),
  summary     text not null,
  detail      jsonb not null,
  resume_minutes int not null,
  rental_cost numeric(10,2) not null default 0,
  idle_crew_cost numeric(10,2) not null default 0,
  penalty_exposure numeric(10,2) not null default 0,
  score       numeric(6,3) not null,
  score_breakdown jsonb not null,
  weights_version int not null
);

create table plan_decision (
  incident_id uuid primary key references incident(id),
  tenant_id   uuid not null,
  option_id   uuid not null references plan_option(id),
  decided_by  uuid not null,
  decided_at  timestamptz not null default now(),
  note        text,
  actual_resume_at timestamptz                     -- filled later; feeds model training in phase 3
);

-- ---------------------------------------------------------------- audit
create table audit_log (
  id          bigserial primary key,
  tenant_id   uuid not null,
  at          timestamptz not null default now(),
  actor_id    uuid,
  actor_kind  text not null check (actor_kind in ('user','device','service','support')),
  action      text not null,
  entity      text not null, entity_id text not null,
  before      jsonb, after jsonb,
  request_id  text, ip inet
);
create trigger audit_log_immutable before update or delete on audit_log
  for each row execute function forbid_change();

-- ---------------------------------------------------------------- row-level security
do $$
declare t text;
begin
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables tb on tb.table_name = c.table_name and tb.table_schema = c.table_schema
    where c.table_schema = 'public' and c.column_name = 'tenant_id' and tb.table_type = 'BASE TABLE'
      and c.table_name <> 'asset_class'
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format($p$create policy tenant_isolation on %I
                      using (tenant_id = current_setting('app.tenant_id')::uuid)
                      with check (tenant_id = current_setting('app.tenant_id')::uuid)$p$, t);
  end loop;
end $$;

-- The platform catalogue (tenant_id null) is readable by everyone, writable by no tenant.
alter table asset_class enable row level security;
alter table asset_class force row level security;
create policy catalogue_read on asset_class for select
  using (tenant_id is null or tenant_id = current_setting('app.tenant_id')::uuid);
create policy tenant_write on asset_class for all
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

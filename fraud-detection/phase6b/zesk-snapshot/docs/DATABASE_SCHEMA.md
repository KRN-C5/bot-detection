---
status: active
verified_against: packages/database/prisma/schema.prisma, packages/database/prisma/migrations
owner: data
---

# Database Schema

PostgreSQL 16. Prisma for access, reviewed SQL for constraints Prisma cannot express. All timestamps `timestamptz` in UTC. All money `BIGINT` in paise. Display timezone `Asia/Kolkata`.

## 1. Conventions

1. Primary keys are `TEXT` with a typed prefix (`usr_`, `cmp_`, `sub_`, `led_`). Generated in application code, not by the database, so outbox events carry the ID before commit.
2. Every mutable business table has `version INT NOT NULL DEFAULT 0` for optimistic concurrency.
3. Every table has `created_at`, and `updated_at` where mutable.
4. Foreign keys are explicit. Financial tables use `ON DELETE RESTRICT`.
5. Enums are Postgres enums for closed sets, lookup tables for sets admins edit.
6. Soft delete only where the domain needs it. Financial rows are never deleted.

## 2. Identity

```sql
users (
  id text primary key,
  email citext not null unique,
  email_verified_at timestamptz,
  password_hash text,                    -- null for OAuth-only
  status user_status not null default 'ACTIVE',
  default_workspace_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 0
);

user_profiles (
  user_id text primary key references users(id) on delete cascade,
  display_name text not null,
  avatar_url text,
  country_code char(2),
  locale text not null default 'en-IN',
  timezone text not null default 'Asia/Kolkata'
);

creator_profiles (
  user_id text primary key references users(id) on delete cascade,
  username citext not null unique,
  bio text,
  niche text[],
  languages text[],
  experience_level text,
  leaderboard_opt_in boolean not null default false
);

auth_sessions (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  family_id text not null,
  user_agent text,
  ip_hash text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_reason text
);

refresh_tokens (
  id text primary key,
  session_id text not null references auth_sessions(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  replaced_by text
);
```

Indexes: `auth_sessions(user_id, revoked_at)`, `refresh_tokens(session_id)`, `users(email)`.

## 3. Authorization

```sql
roles (id text primary key, key text unique not null, name text not null);
permissions (id text primary key, key text unique not null, description text);
role_permissions (role_id text references roles(id), permission_id text references permissions(id), primary key (role_id, permission_id));
user_roles (user_id text references users(id), role_id text references roles(id), organization_id text, primary key (user_id, role_id, coalesce(organization_id,'')));
```

Role keys: `CREATOR`, `BRAND_OWNER`, `BRAND_ADMIN`, `BRAND_MODERATOR`, `BRAND_ANALYST`, `BRAND_MEMBER`, `AGENCY_OWNER`, `AGENCY_MANAGER`, `SUPPORT_AGENT`, `FINANCE_ADMIN`, `RISK_REVIEWER`, `PLATFORM_ADMIN`, `SUPER_ADMIN`.

Permission keys follow `resource:action`, for example `campaign:create`, `submission:approve`, `ledger:read`, `withdrawal:approve`.

## 4. Organizations

```sql
organizations (
  id text primary key,
  type org_type not null,               -- BRAND | AGENCY | PLATFORM
  name text not null,
  slug citext not null unique,
  country_code char(2) not null default 'IN',
  status text not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  version int not null default 0
);

organization_members (
  id text primary key,
  organization_id text not null references organizations(id),
  user_id text not null references users(id),
  role_key text not null,
  status text not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

organization_brands (
  id text primary key,
  organization_id text not null references organizations(id),
  name text not null,
  logo_url text,
  website text,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

agency_clients (
  agency_organization_id text references organizations(id),
  client_organization_id text references organizations(id),
  status text not null default 'ACTIVE',
  primary key (agency_organization_id, client_organization_id),
  check (agency_organization_id <> client_organization_id)
);
```

## 5. Social

```sql
social_accounts (
  id text primary key,
  user_id text not null references users(id),
  platform social_platform not null,     -- YOUTUBE | INSTAGRAM | TIKTOK | X | FACEBOOK
  external_account_id text not null,
  handle text not null,
  avatar_url text,
  status text not null default 'CONNECTED',
  ownership_verified_at timestamptz,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  unique (platform, external_account_id),
  unique (user_id, platform, external_account_id)
);

social_credentials (
  social_account_id text primary key references social_accounts(id) on delete cascade,
  access_token_enc bytea not null,
  refresh_token_enc bytea,
  scopes text[] not null,
  expires_at timestamptz,
  key_version int not null
);

oauth_states (
  id text primary key,
  user_id text not null,
  platform social_platform not null,
  code_verifier text,
  redirect_uri text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz
);
```

## 6. Campaigns

```sql
campaigns (
  id text primary key,
  organization_id text not null references organizations(id),
  brand_id text not null references organization_brands(id),
  title text not null,
  slug citext not null unique,
  description text not null,
  content_type content_type not null,
  reward_model reward_model not null,   -- CPM | FIXED_POST | RETAINER | POOL
  visibility visibility not null,       -- PUBLIC | APPLICATION | PRIVATE
  status campaign_status not null default 'DRAFT',
  currency char(3) not null default 'INR',
  active_rule_version_id text,
  reward_budget_minor bigint not null,
  reserved_minor bigint not null default 0,
  allocated_minor bigint not null default 0,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 0,
  check (reward_budget_minor >= 0),
  check (reserved_minor >= 0),
  check (allocated_minor >= 0),
  check (reserved_minor + allocated_minor <= reward_budget_minor)
);

campaign_rule_versions (
  id text primary key,
  campaign_id text not null references campaigns(id),
  version_number int not null,
  rules jsonb not null,                 -- typed by reward model
  frozen_at timestamptz not null default now(),
  created_by text not null,
  unique (campaign_id, version_number)
);

campaign_members (
  id text primary key,
  campaign_id text not null references campaigns(id),
  creator_id text not null references users(id),
  status text not null default 'ACTIVE',
  rule_version_id text not null references campaign_rule_versions(id),
  joined_at timestamptz not null default now(),
  unique (campaign_id, creator_id)
);

campaign_applications (
  id text primary key,
  campaign_id text not null references campaigns(id),
  creator_id text not null references users(id),
  message text,
  portfolio_url text,
  status application_status not null default 'PENDING',
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (campaign_id, creator_id)
);

campaign_budget_events (
  id text primary key,
  campaign_id text not null references campaigns(id),
  kind budget_event_kind not null,
  amount_minor bigint not null,
  reference_type text not null,
  reference_id text not null,
  created_at timestamptz not null default now()
);
```

Constraint that protects money: `reserved_minor + allocated_minor <= reward_budget_minor`. Concurrent workers take `SELECT ... FOR UPDATE` on the campaign row before changing either.

Indexes: `campaigns(status, starts_at)`, `campaigns(visibility, status)`, partial index `campaigns(status) WHERE status = 'ACTIVE'`, `campaign_members(creator_id, status)`.

## 7. Submissions

```sql
submissions (
  id text primary key,
  campaign_id text not null references campaigns(id),
  campaign_rule_version_id text not null references campaign_rule_versions(id),
  creator_id text not null references users(id),
  social_account_id text references social_accounts(id),
  platform social_platform not null,
  canonical_url text not null,
  external_content_id text not null,
  published_at timestamptz,
  submitted_at timestamptz not null default now(),
  review_status review_status not null default 'SUBMITTED',
  verification_status verification_status not null default 'PENDING',
  verification_source verification_source not null default 'API',
  tracking_starts_at timestamptz,
  tracking_ends_at timestamptz,
  risk_assessment_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 0,
  unique (platform, external_content_id)
);

submission_reviews (
  id text primary key,
  submission_id text not null references submissions(id),
  reviewer_id text not null references users(id),
  decision review_decision not null,
  reason_code text,
  note text,
  expected_version int not null,
  created_at timestamptz not null default now()
);

submission_metric_snapshots (
  id text primary key,
  submission_id text not null references submissions(id),
  metric_name text not null,
  metric_value bigint not null,
  metric_definition_version text not null,
  observed_at timestamptz not null,
  provider_source text not null,
  retrieval_status text not null,
  verification_source verification_source not null,
  raw_evidence_ref text,
  created_at timestamptz not null default now(),
  unique (submission_id, metric_name, observed_at, provider_source)
);
```

The unique `(platform, external_content_id)` enforces duplicate prevention at the database, not in application code.

## 8. Financial

```sql
ledger_accounts (
  id text primary key,
  code text not null unique,
  name text not null,
  class ledger_class not null,          -- ASSET | LIABILITY | REVENUE | EXPENSE | EQUITY
  currency char(3) not null default 'INR',
  is_system boolean not null default true
);

ledger_transactions (
  id text primary key,
  kind ledger_txn_kind not null,
  reference_type text not null,
  reference_id text not null,
  idempotency_key text not null,
  currency char(3) not null,
  effective_at timestamptz not null,
  created_by text not null,
  calculation_version text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (idempotency_key)
);

ledger_entries (
  id text primary key,
  transaction_id text not null references ledger_transactions(id),
  account_id text not null references ledger_accounts(id),
  direction entry_direction not null,   -- DEBIT | CREDIT
  amount_minor bigint not null check (amount_minor > 0),
  created_at timestamptz not null default now()
);
```

Balance check, run inside the posting transaction:

```sql
select
  coalesce(sum(case when direction = 'DEBIT' then amount_minor else 0 end), 0) as debits,
  coalesce(sum(case when direction = 'CREDIT' then amount_minor else 0 end), 0) as credits
from ledger_entries where transaction_id = $1;
```

Posting is rejected when `debits <> credits`. A deferred constraint trigger also rejects an unbalanced transaction at commit.

Reward tables:

```sql
reward_calculations (
  id text primary key,
  submission_id text not null,
  campaign_id text not null,
  rule_version_id text not null,
  calculation_version text not null,
  eligible_views bigint not null,
  gross_minor bigint not null,
  creator_fee_minor bigint not null,
  deductions_minor bigint not null default 0,
  net_minor bigint not null,
  status text not null,
  created_at timestamptz not null default now()
);

reward_allocations (
  id text primary key,
  submission_id text not null,
  campaign_id text not null,
  payout_round_id text not null,
  calculation_id text not null,
  amount_minor bigint not null,
  ledger_transaction_id text not null,
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);
```

## 9. Payments and payouts

```sql
payment_orders (
  id text primary key,
  organization_id text not null,
  campaign_id text not null,
  provider text not null,
  provider_order_id text unique,
  amount_minor bigint not null,
  currency char(3) not null,
  status payment_status not null default 'CREATED',
  quote_id text not null,
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);

webhook_events (
  id text primary key,
  provider text not null,
  provider_event_id text not null,
  event_type text not null,
  payload jsonb not null,
  signature_valid boolean not null,
  processed_at timestamptz,
  unique (provider, provider_event_id)
);

withdrawals (
  id text primary key,
  creator_id text not null,
  payout_account_id text not null,
  requested_amount_minor bigint not null check (requested_amount_minor > 0),
  fee_minor bigint not null default 0,
  deduction_minor bigint not null default 0,
  net_minor bigint not null,
  currency char(3) not null default 'INR',
  status withdrawal_status not null default 'REQUESTED',
  provider_reference text,
  idempotency_key text not null unique,
  requested_at timestamptz not null default now(),
  completed_at timestamptz
);
```

## 10. Operational

```sql
audit_logs (
  id text primary key,
  actor_type text not null,
  actor_id text,
  action text not null,
  target_type text not null,
  target_id text not null,
  before jsonb,
  after jsonb,
  request_id text,
  ip_hash text,
  created_at timestamptz not null default now()
);

outbox_events (
  id text primary key,
  topic text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  dispatched_at timestamptz,
  attempts int not null default 0
);

idempotency_records (
  key text not null,
  scope text not null,
  request_hash text not null,
  response_status int not null,
  response_body jsonb not null,
  created_at timestamptz not null default now(),
  primary key (key, scope)
);

feature_flags (
  key text primary key,
  enabled boolean not null default false,
  description text,
  updated_by text,
  updated_at timestamptz not null default now()
);
```

`audit_logs` has no update or delete grant for the application role. `outbox_events` is drained by the worker with `FOR UPDATE SKIP LOCKED`.

## 11. Invariants

1. `sum(debits) = sum(credits)` per transaction.
2. `reserved_minor + allocated_minor <= reward_budget_minor` per campaign.
3. Available balance never negative from ordinary withdrawals.
4. One allocation per `(submission, payout_round)`.
5. One reward per `(platform, external_content_id)`.
6. Every state transition has an `audit_logs` row.
7. Posted ledger rows are never updated or deleted.

## 12. Migration policy

1. Every migration reviewed as SQL, not only as a Prisma diff.
2. Destructive changes require a two-step deploy: add, backfill, then remove.
3. Financial tables never drop columns in the same release that stops writing them.
4. Migrations run before deploy, are idempotent where possible, and have a documented rollback.

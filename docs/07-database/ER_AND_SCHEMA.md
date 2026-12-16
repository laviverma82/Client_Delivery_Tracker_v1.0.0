# ER Diagram & PostgreSQL Schema — CDT

## Purpose

Canonical relational design for CDT entities, primary keys, and foreign keys.

## Audience

Database architects, backend engineers, Power BI / analytics.

## Source of truth

Prisma schema: `apps/api/prisma/schema.prisma`  
Physical tables use snake_case names via `@@map`.

## Definitions

| Convention | Rule |
|------------|------|
| PK | UUID `id` (except `id_sequences`: composite `(organization_id, prefix)`) |
| Public business id | `public_id` unique per org (`CD-`, `LV-`, `TSH-`, `INV-`, `DEL-`) |
| Tenant scope | Most tables FK → `organizations.id` |
| Soft delete | `deleted_at timestamptz NULL` where applicable |
| Soft release | Candidate `status` / `released_at` (not hard delete) |
| Period | `year_month` text `YYYY-MM` |

---

## ER diagram

```mermaid
erDiagram
  organizations ||--o{ users : has
  organizations ||--o{ clients : has
  organizations ||--o{ client_ownerships : has
  organizations ||--o{ candidates : has
  organizations ||--o{ candidate_bench_feedback : has
  organizations ||--o{ leaves : has
  organizations ||--o{ timesheets : has
  organizations ||--o{ invoices : has
  organizations ||--o{ delivery_reviews : has
  organizations ||--o{ audit_logs : has
  organizations ||--o{ id_sequences : has

  users ||--o{ refresh_tokens : has
  users ||--o{ client_ownerships : owns
  users ||--o{ candidates : "released_by"
  users ||--o{ candidates : "account_manager"
  users ||--o{ candidates : "delivery_owner"
  users ||--o{ candidates : "sales_owner"
  users ||--o{ candidate_bench_feedback : authors
  users ||--o{ leaves : "requested_by"
  users ||--o{ leaves : approves
  users ||--o{ timesheets : approves
  users ||--o{ invoices : generates
  users ||--o{ invoices : reviews
  users ||--o{ delivery_reviews : reviews
  users ||--o{ audit_logs : "actor"

  clients ||--o{ client_ownerships : has
  clients ||--o{ candidates : employs

  candidates ||--o{ leaves : has
  candidates ||--o{ timesheets : has
  candidates ||--o{ invoices : has
  candidates ||--o{ delivery_review_employee_notes : mentioned
  candidates ||--o{ candidate_bench_feedback : has
  clients ||--o{ delivery_reviews : has
  delivery_reviews ||--o{ delivery_review_employee_notes : has

  timesheets ||--o| invoices : "1:1"

  lookup_types ||--o{ lookup_values : contains

  organizations {
    uuid id PK
    text slug UK
    text name
  }

  users {
    uuid id PK
    uuid organization_id FK
    text email
    text full_name
    enum role
    boolean is_active
  }

  refresh_tokens {
    uuid id PK
    uuid user_id FK
    text token_hash UK
  }

  clients {
    uuid id PK
    uuid organization_id FK
    text name
    text name_normalized
    text code
    text cost_center
  }

  client_ownerships {
    uuid id PK
    uuid organization_id FK
    uuid client_id FK
    uuid user_id FK
    enum ownership_role
  }

  candidates {
    uuid id PK
    uuid organization_id FK
    text public_id
    enum category
    uuid client_id FK
    text full_name
    uuid account_manager_user_id FK
    uuid delivery_owner_user_id FK
    uuid sales_owner_user_id FK
    uuid released_by_id FK
    enum status
  }

  candidate_bench_feedback {
    uuid id PK
    uuid organization_id FK
    uuid candidate_id FK
    uuid author_user_id FK
    enum kind
  }

  leaves {
    uuid id PK
    uuid organization_id FK
    text public_id
    uuid candidate_id FK
    text leave_type_code
    uuid requested_by_id FK
    uuid approver_id FK
    enum status
  }

  timesheets {
    uuid id PK
    uuid organization_id FK
    text public_id
    uuid candidate_id FK
    text year_month
    uuid approved_by_id FK
    enum approval_status
  }

  invoices {
    uuid id PK
    uuid organization_id FK
    text public_id
    uuid candidate_id FK
    uuid timesheet_id FK_UK
    uuid generated_by_id FK
    uuid reviewed_by_id FK
    enum status
  }

  delivery_reviews {
    uuid id PK
    uuid organization_id FK
    text public_id
    uuid client_id FK
    text year_month
    uuid reviewer_id FK
    enum engagement_health
  }

  delivery_review_employee_notes {
    uuid id PK
    uuid delivery_review_id FK
    uuid candidate_id FK
    enum note_type
    text notes
  }

  lookup_types {
    uuid id PK
    text code UK
  }

  lookup_values {
    uuid id PK
    uuid type_id FK
    text code
    text label
  }

  audit_logs {
    uuid id PK
    uuid organization_id FK
    text entity_type
    uuid entity_id
    uuid actor_user_id FK
  }

  id_sequences {
    uuid organization_id PK_FK
    text prefix PK
    int next_value
  }
```

---

## Primary keys

| Table | Primary key |
|-------|-------------|
| `organizations` | `id` |
| `users` | `id` |
| `refresh_tokens` | `id` |
| `clients` | `id` |
| `client_ownerships` | `id` |
| `candidates` | `id` |
| `candidate_bench_feedback` | `id` |
| `leaves` | `id` |
| `timesheets` | `id` |
| `invoices` | `id` |
| `delivery_reviews` | `id` |
| `delivery_review_employee_notes` | `id` |
| `lookup_types` | `id` |
| `lookup_values` | `id` |
| `audit_logs` | `id` |
| `id_sequences` | `(organization_id, prefix)` |

---

## Foreign key relationships

### Organization (tenant)

| From | FK | To |
|------|----|----|
| `users` | `organization_id` | `organizations.id` |
| `clients` | `organization_id` | `organizations.id` |
| `client_ownerships` | `organization_id` | `organizations.id` |
| `candidates` | `organization_id` | `organizations.id` |
| `candidate_bench_feedback` | `organization_id` | `organizations.id` |
| `leaves` | `organization_id` | `organizations.id` |
| `timesheets` | `organization_id` | `organizations.id` |
| `invoices` | `organization_id` | `organizations.id` |
| `delivery_reviews` | `organization_id` | `organizations.id` |
| `audit_logs` | `organization_id` | `organizations.id` |
| `id_sequences` | `organization_id` | `organizations.id` |

### Users

| From | FK | To | Required |
|------|----|----|----------|
| `refresh_tokens` | `user_id` | `users.id` | Yes |
| `client_ownerships` | `user_id` | `users.id` | Yes |
| `candidates` | `released_by_id` | `users.id` | No |
| `candidates` | `account_manager_user_id` | `users.id` | No |
| `candidates` | `delivery_owner_user_id` | `users.id` | No |
| `candidates` | `sales_owner_user_id` | `users.id` | No |
| `candidate_bench_feedback` | `author_user_id` | `users.id` | Yes |
| `leaves` | `requested_by_id` | `users.id` | Yes |
| `leaves` | `approver_id` | `users.id` | No |
| `timesheets` | `approved_by_id` | `users.id` | No |
| `invoices` | `generated_by_id` | `users.id` | Yes |
| `invoices` | `reviewed_by_id` | `users.id` | No |
| `delivery_reviews` | `reviewer_id` | `users.id` | Yes |
| `audit_logs` | `actor_user_id` | `users.id` | No |

### Client / candidate / operations

| From | FK | To | Cardinality | Notes |
|------|----|----|-------------|-------|
| `client_ownerships` | `client_id` | `clients.id` | N:1 | |
| `candidates` | `client_id` | `clients.id` | N:1 | Optional (bench / non-billable) |
| `leaves` | `candidate_id` | `candidates.id` | N:1 | |
| `timesheets` | `candidate_id` | `candidates.id` | N:1 | Unique `(candidate_id, year_month)` |
| `invoices` | `candidate_id` | `candidates.id` | N:1 | |
| `invoices` | `timesheet_id` | `timesheets.id` | **1:1** | `timesheet_id` unique |
| `delivery_reviews` | `client_id` | `clients.id` | N:1 | Unique `(client_id, year_month)` |
| `delivery_review_employee_notes` | `delivery_review_id` | `delivery_reviews.id` | N:1 | Cascade |
| `delivery_review_employee_notes` | `candidate_id` | `candidates.id` | N:1 | Unique per review |
| `candidate_bench_feedback` | `candidate_id` | `candidates.id` | N:1 | |

### Lookups

| From | FK | To |
|------|----|----|
| `lookup_values` | `type_id` | `lookup_types.id` |

**Logical only (no DB FK):** `leaves.leave_type_code` ↔ `lookup_values.code`  
**Polymorphic (no DB FK):** `audit_logs.entity_id` + `entity_type`

---

## Power BI join cheat sheet

| Need | Join |
|------|------|
| Candidate → Client | `candidates.client_id` → `clients.id` |
| Candidate → Org | `candidates.organization_id` → `organizations.id` |
| Timesheet → Candidate | `timesheets.candidate_id` → `candidates.id` |
| Invoice → Timesheet | `invoices.timesheet_id` → `timesheets.id` |
| Invoice → Candidate | `invoices.candidate_id` → `candidates.id` |
| Leave → Candidate | `leaves.candidate_id` → `candidates.id` |
| Delivery review → Client | `delivery_reviews.client_id` → `clients.id` |
| Employee note → Candidate | `delivery_review_employee_notes.candidate_id` → `candidates.id` |
| Client owners | `client_ownerships.client_id` → `clients.id`; `.user_id` → `users.id` |
| Candidate owners | `account_manager_user_id` / `delivery_owner_user_id` / `sales_owner_user_id` → `users.id` |

Prefer UUID `id` columns for relationships; use `public_id` for display/filters only.

---

## Power BI modeling worksheet

CSV join list (paste into Excel / Power BI): [table_relationships.csv](./table_relationships.csv)

Columns: `FromTable`, `FromColumn`, `ToTable`, `ToColumn`, `Cardinality`, `Required`, `Notes`

## References

- [PRISMA_DESIGN.md](./PRISMA_DESIGN.md)
- [INDEXING_AND_AUDIT.md](./INDEXING_AND_AUDIT.md)
- [../06-system-design/DATA_FLOW.md](../06-system-design/DATA_FLOW.md)

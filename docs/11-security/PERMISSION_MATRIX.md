# Permission Matrix — CDT

## Purpose

Map roles to operations for Nest Guards, service checks, and UI gates.

## Audience

Backend, frontend, security, QA.

## Scope

Shipped roles: `ADMIN`, `DELIVERY_OWNER`, `ACCOUNT_OWNER`, `FINANCE_OWNER`.

## Definitions

| Code | Meaning |
|------|---------|
| C | Create |
| R | Read |
| U | Update |
| D | Soft-delete / disable / release |
| A | Approve / reject / invoice lifecycle actions |
| — | Denied |

Abbreviations: **ADM**, **DO** (`DELIVERY_OWNER`), **AO** (`ACCOUNT_OWNER`), **FO** (`FINANCE_OWNER`).

---

## Matrix (API)

| Resource / Action | ADM | DO | AO | FO |
|-------------------|-----|----|----|----|
| Auth me / logout / refresh | R | R | R | R |
| Users manage (CRUD) | CRUD | R (assign lists) | — | — |
| Lookups read | R | R | R | — |
| Lookups mutate | CRUD | — | — | — |
| Clients create/update | CU | CU | CU | — |
| Clients read | R | R | R | — |
| Clients soft-delete | D | — | — | — |
| Employees create/update | CU | CU | — | — |
| Employees read | R | R | R | — |
| Employees release / delete | D | D | — | — |
| Bench feedback add | C | C | C (detail) | — |
| Leave create / update Pending | CU | CU | — | — |
| Leave read | R | R | R | — |
| Leave approve / reject | A | — | A | — |
| Timesheets read | R | R | R | — |
| Timesheets upsert | CU | CU | — | — |
| Timesheets approve / reject | A | — | A | — |
| Delivery reviews read | R | R | R | — |
| Delivery reviews upsert | CU | CU | — | — |
| Invoices generate | C | C | C | — |
| Invoices read | R | R | R | R |
| Invoices approve / reject draft | A | A | A | — |
| Invoices send / mark paid / reject approved|sent | A | — | A | A |
| Finance dashboard / employee cost / client finance | RU | — | — | RU |
| Dashboard read | R | R | R | — |
| Search | R | R | R | — |
| Audit logs read | R | — | — | — |
| Import dry-run / commit | C | — | — | — |

**Source alignment:** Account Owner owns leave/timesheet approval, full invoice lifecycle, and client create/edit. Delivery Owner owns employees, client create/edit, timesheet entry, delivery reviews, invoice generate + draft approve/reject, and can read later invoice stages. Finance Owner manages post-approval invoice stages (send / paid / reject) plus finance profiles. Only Admin soft-deletes clients.

### Clarified leave actions

| Action | ADM | DO | AO |
|--------|-----|----|----|
| Create / patch Pending | Y | Y | — |
| Approve | Y | — | Y |
| Reject | Y | — | Y |

### Clarified timesheet actions

| Action | ADM | DO | AO |
|--------|-----|----|----|
| Create / update Pending | Y | Y | — |
| Approve | Y | — | Y |
| Reject | Y | — | Y |

### Invoice actions

| Action | ADM | DO | AO | FO |
|--------|-----|----|----|----|
| Generate (from approved TS) | Y | Y | Y | — |
| Approve / reject draft (`PENDING_REVIEW`) | Y | Y | Y | — |
| Send / mark paid | Y | — | Y | Y |
| Reject approved or sent | Y | — | Y | Y |
| Read all stages | Y | Y | Y | Y |

---

## UI navigation gates

| Nav / Screen | ADM | DO | AO | FO |
|--------------|-----|----|----|----|
| Dashboard | Y | Y | Y | — |
| Employees | Y | Y | Y | — |
| Leave | Y | Y | Y | — |
| Timesheets | Y | Y | Y | — |
| Delivery Reviews | Y | Y | Y (read) | — |
| Approvals | Y | — | Y | — |
| Invoices | Y | Y | Y | Y |
| Clients | Y | Y | Y | — |
| Finance (dashboard / employee costs / client finance) | Y | — | — | Y |
| Settings → Users | Y | — | — | — |
| Settings → Lookups | Y | — | — | — |
| Settings → Audit | Y | — | — | — |
| Settings → Import | Y | — | — | — |

`FINANCE_OWNER` uses a Finance-focused shell (Finance + Invoices) and is redirected away from other delivery routes to `/finance`.

---

## Row / domain rules (beyond role)

| Rule | Enforcement |
|------|-------------|
| Released employee | Block new leave/timesheet/review creates |
| Category gates | Timesheets, invoices, delivery reviews only for **ACTIVE + BILLABLE** |
| Leave status machine | Invalid transitions → 400 |
| One TS / one DR per employee+month; one invoice per timesheet | Unique + 409 |
| Escalation notes | Required when health=`ESCALATED` |
| Approved leave only | Timesheet leave-day calc |
| Invoice generation | Requires approved timesheet + billing fields |
| Bench interviews | `interviewsClearedCount` ≤ `interviewsScheduledCount` |
| Cost center filter | Shell filter + API `costCenter` query |

---

## Enforcement

```mermaid
flowchart LR
  UI[UI hide/disable] -->|UX only| User
  API[JWT + RolesGuard] -->|authoritative| Svc[Service BR + client-scope]
```

UI never sole control.

## References

- [AUTH_RBAC.md](./AUTH_RBAC.md)
- [../10-api/API_CATALOG.md](../10-api/API_CATALOG.md)
- [../09-frontend/AUTH_AND_ROUTING.md](../09-frontend/AUTH_AND_ROUTING.md)

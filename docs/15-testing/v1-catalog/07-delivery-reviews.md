# 07 — Delivery Reviews

## Purpose

**Client** engagement reviews with free From–To periods, client utilization average (bucketed by period-start month), feedback/health, optional employee callouts. Multiple reviews per client are allowed.

## Cases

### TC-DR-001 — Create delivery review

| Field | Value |
|-------|-------|
| FR/BR | FR-DR-01 |
| Role | DELIVERY_MANAGER |
| Steps | Select client; Period From/To; review date; feedback; health On Track; save |
| Expected | `DEL-#####`; client stored; `yearMonth` derived from Period From; utilization averaged from billable timesheets for that month |
| Sev | S1 |

### TC-DR-020 — July DR pulls client utilization (UAT)

| Field | Value |
|-------|-------|
| FR/BR | BR-07, FR-DR-01 |
| Preconditions | July timesheets exist for active billable employees on the client |
| Steps | Create/open Delivery Review for that client with review date in July 2026 |
| Expected | Client utilization % = average of those employees’ attendance % values |
| Sev | S1 |
| UAT | **Mandatory** |

### TC-DR-021 — Missing timesheet → partial / blank utilization

| Field | Value |
|-------|-------|
| FR/BR | BR-08 |
| Preconditions | Some or all employees lack TS for that month |
| Steps | Create DR for that client/month |
| Expected | Utilization null if none present; `timesheetMissing` true if any missing; review still savable |
| Sev | S2 |

### TC-DR-030 — Poor + At Risk requires escalation notes (UAT)

| Field | Value |
|-------|-------|
| FR/BR | BR-09, FR-DR-02 |
| Role | DELIVERY_MANAGER |
| Steps | 1) Set Client Feedback=Poor, Engagement Health=At Risk, Escalation Notes empty → save 2) Add notes → save |
| Expected | Step 1 rejected (422/UI validation); Step 2 succeeds |
| Sev | S1 |
| UAT | **Mandatory** |

### TC-DR-031 — Escalated requires notes

| Field | Value |
|-------|-------|
| FR/BR | BR-09 |
| Steps | Health=Escalated without notes |
| Expected | Rejected |
| Sev | S1 |

### TC-DR-032 — On Track without notes allowed

| Field | Value |
|-------|-------|
| FR/BR | BR-09 |
| Steps | Health=On Track; notes empty |
| Expected | Allowed |
| Sev | S2 |

### TC-DR-040 — Multiple reviews same month allowed (UAT)

| Field | Value |
|-------|-------|
| FR/BR | FR-DR-03 |
| Preconditions | July DR exists for client (e.g. From 2026-07-01 To 2026-07-07) |
| Steps | Create another DR for same client with a different From–To in July 2026 |
| Expected | New `DEL-#####` row created; both reviews listed; dashboard July KPIs include both |
| Sev | S1 |
| UAT | **Mandatory** |

### TC-DR-041 — KPI detail opens the selected review

| Field | Value |
|-------|-------|
| FR/BR | FR-DR-04 |
| Steps | Dashboard → On Track / At Risk / Escalations KPI → click a review row |
| Expected | Navigates to Delivery Reviews and opens that review; From/To columns visible in KPI detail |
| Sev | S1 |
| UAT | **Mandatory** |

### TC-DR-050 — Engagement health is manual (not auto from utilization)

| Field | Value |
|-------|-------|
| FR/BR | FR-DR-02 |
| Steps | Set low utilization context but choose On Track |
| Expected | System does not override health |
| Sev | S2 |

### TC-DR-060 — Optional employee callouts

| Field | Value |
|-------|-------|
| FR/BR | FR-DR-01 |
| Steps | Record client review; add Escalation and Appreciation for two employees on that client |
| Expected | Notes saved; each employee at most once; utilization snapshotted per employee |
| Sev | S2 |

---

## References

- [06-timesheets.md](./06-timesheets.md)
- [09-dashboard.md](./09-dashboard.md)

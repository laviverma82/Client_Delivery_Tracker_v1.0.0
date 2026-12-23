import {
  ApprovalStatus,
  CandidateStatus,
  ClientFeedback,
  EmployeeCategory,
  EngagementHealth,
  InvoiceStatus,
  LeaveStatus,
  Prisma,
  PrismaClient,
  Role,
} from '@prisma/client';
import { toNumber } from '../common/prisma-error';
import {
  candidateAccessWhere,
  withClientIdScope,
  withCostCenterFilter,
  withTeamFilter,
} from '../common/client-scope';
import {
  missingDueTimesheetMonths,
  periodFromYearMonth,
  utcToday,
} from '../common/dates';

const INVOICED_STATUSES: InvoiceStatus[] = [
  InvoiceStatus.APPROVED,
  InvoiceStatus.SENT,
  InvoiceStatus.PAID,
];

export const DASHBOARD_KPI_IDS = [
  'total',
  'active',
  'billable',
  'non-billable',
  'bench',
  'on-track',
  'at-risk',
  'escalations',
  'inactive-total',
  'released-total',
  'total-invoiced',
  'draft-invoiced',
  'paid',
  'outstanding',
  'rejected-inv',
  'draft-inv',
  'overdue-inv',
  'pending-leave',
  'pending-ts',
  'missing-ts',
  'approved-ts',
  'on-leave',
  'avg-util',
  'avg-tat',
  'feedback',
  'team-headcount',
] as const;

export type DashboardKpiId = (typeof DASHBOARD_KPI_IDS)[number];

export type KpiDetailColumn = {
  key: string;
  label: string;
  align?: 'left' | 'right';
};

export type KpiDetailRow = {
  id: string;
  entityType?: 'candidate' | 'invoice' | 'leave' | 'timesheet' | 'review';
  entityId?: string;
  [key: string]: string | number | null | undefined;
};

export type KpiDetailResult = {
  kpi: DashboardKpiId;
  title: string;
  columns: KpiDetailColumn[];
  rows: KpiDetailRow[];
  /** Present for Missing Timesheets: months list vs candidates for one month. */
  view?: 'months' | 'candidates';
  detailMonth?: string | null;
  /** When view=months, candidates missing each YYYY-MM (for client drill-down). */
  candidatesByMonth?: Record<string, KpiDetailRow[]>;
};

function fmtDate(d: Date | null | undefined) {
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

function fmtAmount(amount: Prisma.Decimal | number, currency: string) {
  const n = toNumber(amount) ?? 0;
  const code =
    currency === 'DOLLAR' || currency === 'USD' ? 'USD' : currency || 'INR';
  return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency',
    currency: code,
    maximumFractionDigits: 0,
  }).format(n);
}

function fmtPct(n: Prisma.Decimal | number | null | undefined) {
  const v = toNumber(n);
  if (v == null || Number.isNaN(v)) return null;
  return `${v}%`;
}

function fmtStatus(status: string) {
  return status.replace(/_/g, ' ');
}

const MONTH_LABELS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

function formatYearMonthLabel(yearMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) return yearMonth;
  const monthIndex = Number(match[2]) - 1;
  if (monthIndex < 0 || monthIndex > 11) return yearMonth;
  return `${MONTH_LABELS[monthIndex]} ${match[1]}`;
}

function candidateBaseWhere(
  organizationId: string,
  ownedClientIds: string[] | null,
  clientId?: string,
  costCenter?: string,
): Prisma.CandidateWhereInput {
  const clientFilter = withClientIdScope(ownedClientIds, clientId);
  const cc = withCostCenterFilter(costCenter);
  return {
    organizationId,
    deletedAt: null,
    ...(clientFilter ? { clientId: clientFilter } : {}),
    ...(cc ? { costCenter: cc } : {}),
  };
}

export async function fetchKpiDetail(
  prisma: PrismaClient,
  params: {
    organizationId: string;
    kpi: string;
    clientId?: string;
    health?: EngagementHealth;
    month?: string;
    /** When true, omit yearMonth on month-scoped queries (all months). */
    allMonths?: boolean;
    /** For missing-ts: YYYY-MM of the month to list candidates for. */
    detailMonth?: string;
    ownedClientIds?: string[] | null;
    costCenter?: string;
    team?: string;
    role?: Role | string;
  },
): Promise<KpiDetailResult> {
  const kpi = params.kpi as DashboardKpiId;
  if (!DASHBOARD_KPI_IDS.includes(kpi)) {
    throw new Error(`Unknown KPI: ${params.kpi}`);
  }

  if (kpi === 'bench' || kpi === 'billable' || kpi === 'non-billable') {
    const seesBench =
      params.role === Role.ADMIN || params.role === Role.DELIVERY_OWNER;
    const cc = withCostCenterFilter(params.costCenter);
    const team = withTeamFilter(params.team);
    const owned = params.ownedClientIds ?? null;
    const access = candidateAccessWhere(
      params.role as Role,
      owned,
      params.clientId,
    );
    const title =
      kpi === 'bench'
        ? 'Bench'
        : kpi === 'billable'
          ? 'Billable employees'
          : 'Non-billable employees';
    if (access === null || (kpi === 'bench' && !seesBench)) {
      return candidateRows(kpi, title, []);
    }
    const category =
      kpi === 'billable'
        ? EmployeeCategory.BILLABLE
        : kpi === 'non-billable'
          ? EmployeeCategory.NON_BILLABLE
          : EmployeeCategory.BENCH;
    return candidateRows(
      kpi,
      title,
      await prisma.candidate.findMany({
        where: {
          organizationId: params.organizationId,
          deletedAt: null,
          status: CandidateStatus.ACTIVE,
          category,
          AND: [
            access,
            ...(cc ? [{ costCenter: cc }] : []),
            ...(team ? [{ team }] : []),
          ],
        },
        select: candidateSelect,
        orderBy: { publicId: 'asc' },
        take: 200,
      }),
    );
  }

  const ownedClientIds = params.ownedClientIds ?? null;
  const access = candidateAccessWhere(
    params.role as Role,
    ownedClientIds,
    params.clientId,
  );
  if (access === null) {
    return {
      kpi,
      title: kpi,
      columns: [],
      rows: [],
    };
  }

  const allMonths = params.allMonths === true || !params.month?.trim();
  const month = allMonths ? defaultMonth() : params.month!;
  if (!allMonths) {
    periodFromYearMonth(month);
  }
  const monthScope = allMonths ? {} : { yearMonth: month };
  const today = utcToday();
  const cc = withCostCenterFilter(params.costCenter);
  const team = withTeamFilter(params.team);
  // Client placements (billing / engagement KPIs).
  const candidateBase = candidateBaseWhere(
    params.organizationId,
    ownedClientIds,
    params.clientId,
    params.costCenter,
  );
  // Same visibility as Employees list / category headcounts.
  const employeeScope: Prisma.CandidateWhereInput = {
    organizationId: params.organizationId,
    deletedAt: null,
    AND: [
      access,
      ...(cc ? [{ costCenter: cc }] : []),
      ...(team ? [{ team }] : []),
    ],
  };
  const billableCandidate: Prisma.CandidateWhereInput = {
    ...candidateBase,
    category: EmployeeCategory.BILLABLE,
  };

  switch (kpi) {
    case 'team-headcount': {
      const teamCode = team;
      if (!teamCode) {
        return {
          kpi,
          title: 'Team headcount',
          columns: [
            { key: 'publicId', label: 'ID' },
            { key: 'name', label: 'Employee' },
            { key: 'category', label: 'Category' },
            { key: 'role', label: 'Role' },
            { key: 'status', label: 'Status' },
          ],
          rows: [],
        };
      }
      const lookup = await prisma.lookupValue.findFirst({
        where: {
          code: teamCode,
          isActive: true,
          type: { code: 'EMPLOYEE_TEAM' },
        },
        select: { label: true },
      });
      const title = lookup?.label
        ? `${lookup.label} — Team headcount`
        : `Team ${teamCode}`;
      const candidates = await prisma.candidate.findMany({
        where: {
          organizationId: params.organizationId,
          deletedAt: null,
          status: CandidateStatus.ACTIVE,
          team: teamCode,
          AND: [access, ...(cc ? [{ costCenter: cc }] : [])],
        },
        select: {
          ...candidateSelect,
          category: true,
          team: true,
          supportFunction: true,
        },
        orderBy: { publicId: 'asc' },
        take: 200,
      });
      return {
        kpi,
        title,
        columns: [
          { key: 'publicId', label: 'ID' },
          { key: 'name', label: 'Employee' },
          { key: 'category', label: 'Category' },
          { key: 'role', label: 'Role' },
          { key: 'status', label: 'Status' },
        ],
        rows: candidates.map((c) => ({
          id: c.id,
          entityType: 'candidate' as const,
          entityId: c.id,
          publicId: c.publicId,
          name: c.fullName,
          category: fmtStatus(c.category),
          role: c.supportFunction ?? c.roleTitle,
          status: fmtStatus(c.status),
        })),
      };
    }

    case 'active':
      return candidateRows(
        kpi,
        'Active Employees',
        await prisma.candidate.findMany({
          where: { ...employeeScope, status: CandidateStatus.ACTIVE },
          select: candidateSelect,
          orderBy: { publicId: 'asc' },
          take: 200,
        }),
      );

    case 'total':
      return candidateRows(
        kpi,
        'Total Employees (All Statuses)',
        await prisma.candidate.findMany({
          where: employeeScope,
          select: candidateSelect,
          orderBy: { publicId: 'asc' },
          take: 200,
        }),
        true,
      );

    case 'inactive-total':
    case 'released-total': // legacy KPI id alias
      return candidateRows(
        kpi,
        'Total Inactive Employees',
        await prisma.candidate.findMany({
          where: { ...employeeScope, status: CandidateStatus.INACTIVE },
          select: candidateSelect,
          orderBy: { publicId: 'asc' },
          take: 200,
        }),
        true,
        true,
      );

    case 'on-track':
    case 'at-risk':
    case 'escalations':
    case 'feedback': {
      const healthMap = {
        'on-track': EngagementHealth.ON_TRACK,
        'at-risk': EngagementHealth.AT_RISK,
        escalations: EngagementHealth.ESCALATED,
        feedback: null,
      } as const;
      const titleMap = {
        'on-track': 'On Track Engagements',
        'at-risk': 'At Risk Engagements',
        escalations: 'Escalations',
        feedback: 'Good Client Feedback',
      } as const;
      const engagementHealth = healthMap[kpi];
      if (
        params.health &&
        engagementHealth &&
        params.health !== engagementHealth
      ) {
        return emptyReviewDetail(kpi, titleMap[kpi]);
      }
      const clientIdFilter = withClientIdScope(ownedClientIds, params.clientId);
      const reviews = await prisma.deliveryReview.findMany({
        where: {
          organizationId: params.organizationId,
          deletedAt: null,
          ...monthScope,
          ...(engagementHealth ? { engagementHealth } : {}),
          ...(kpi === 'feedback' ? { clientFeedback: ClientFeedback.GOOD } : {}),
          client: {
            deletedAt: null,
            ...(clientIdFilter !== undefined ? { id: clientIdFilter } : {}),
            ...(cc ? { costCenter: cc } : {}),
          },
        },
        include: {
          client: { select: { id: true, name: true } },
          _count: { select: { employeeNotes: true } },
        },
        orderBy: { publicId: 'asc' },
        take: 200,
      });
      return {
        kpi,
        title: titleMap[kpi],
        columns: [
          { key: 'publicId', label: 'Review' },
          { key: 'client', label: 'Client' },
          { key: 'periodFrom', label: 'From' },
          { key: 'periodTo', label: 'To' },
          { key: 'health', label: 'Health' },
          { key: 'feedback', label: 'Feedback' },
          { key: 'utilization', label: 'Utilization', align: 'right' },
          { key: 'callouts', label: 'Callouts', align: 'right' },
        ],
        rows: reviews.map((r) => ({
          id: r.id,
          entityType: 'review' as const,
          entityId: r.id,
          publicId: r.publicId,
          client: r.client?.name ?? null,
          periodFrom: fmtDate(r.periodStart),
          periodTo: fmtDate(r.periodEnd),
          health: fmtStatus(r.engagementHealth),
          feedback: r.clientFeedback ? fmtStatus(r.clientFeedback) : null,
          utilization: fmtPct(r.utilizationPct),
          callouts: r._count.employeeNotes,
        })),
      };
    }

    case 'total-invoiced':
    case 'draft-invoiced':
    case 'paid':
    case 'outstanding':
    case 'rejected-inv':
    case 'draft-inv':
    case 'overdue-inv':
    case 'avg-tat': {
      const titleMap = {
        'total-invoiced': 'Total Invoiced',
        'draft-invoiced': 'Draft Invoiced',
        paid: 'Paid Invoices',
        outstanding: 'Outstanding (Sent)',
        'rejected-inv': 'Rejected Invoices',
        'draft-inv': 'Draft Invoices',
        'overdue-inv': 'Overdue Invoices',
        'avg-tat': 'Payment TAT Details',
      } as const;
      const statusWhere = invoiceStatusWhere(kpi, today);
      const invoices = await prisma.invoice.findMany({
        where: {
          ...(kpi === 'overdue-inv' || allMonths ? {} : { yearMonth: month }),
          organizationId: params.organizationId,
          candidate: candidateBase,
          ...statusWhere,
        },
        include: {
          candidate: {
            select: {
              id: true,
              fullName: true,
              client: { select: { name: true } },
            },
          },
        },
        orderBy: { publicId: 'asc' },
        take: 200,
      });
      const columns: KpiDetailColumn[] =
        kpi === 'avg-tat'
          ? [
              { key: 'publicId', label: 'Invoice' },
              { key: 'candidate', label: 'Employee' },
              { key: 'client', label: 'Client' },
              { key: 'amount', label: 'Amount', align: 'right' },
              { key: 'sentAt', label: 'Sent' },
              { key: 'paidAt', label: 'Paid' },
              { key: 'tatDays', label: 'TAT (days)', align: 'right' },
            ]
          : [
              { key: 'publicId', label: 'Invoice' },
              { key: 'candidate', label: 'Employee' },
              { key: 'client', label: 'Client' },
              { key: 'amount', label: 'Amount', align: 'right' },
              { key: 'status', label: 'Status' },
              { key: 'dueDate', label: 'Due' },
            ];
      return {
        kpi,
        title: titleMap[kpi],
        columns,
        rows: invoices.map((inv) => {
          const tatDays =
            inv.sentAt && inv.paidAt
              ? Math.round(
                  (inv.paidAt.getTime() - inv.sentAt.getTime()) /
                    (1000 * 60 * 60 * 24),
                )
              : null;
          return {
            id: inv.id,
            entityType: 'invoice' as const,
            entityId: inv.id,
            publicId: inv.publicId,
            candidate: inv.candidate.fullName,
            client: inv.candidate.client?.name ?? null,
            amount: fmtAmount(inv.amount, inv.currency),
            status: fmtStatus(inv.status),
            dueDate: fmtDate(inv.dueDate),
            sentAt: fmtDate(inv.sentAt),
            paidAt: fmtDate(inv.paidAt),
            tatDays,
          };
        }),
      };
    }

    case 'pending-leave': {
      const leaves = await prisma.leave.findMany({
        where: {
          deletedAt: null,
          status: LeaveStatus.PENDING,
          candidate: candidateBase,
        },
        include: {
          candidate: {
            select: {
              id: true,
              fullName: true,
              client: { select: { name: true } },
            },
          },
        },
        orderBy: { publicId: 'asc' },
        take: 200,
      });
      return {
        kpi,
        title: 'Pending Leave Approvals',
        columns: [
          { key: 'publicId', label: 'Leave' },
          { key: 'candidate', label: 'Employee' },
          { key: 'client', label: 'Client' },
          { key: 'type', label: 'Type' },
          { key: 'dates', label: 'Dates' },
          { key: 'days', label: 'Days', align: 'right' },
        ],
        rows: leaves.map((lv) => ({
          id: lv.id,
          entityType: 'leave' as const,
          entityId: lv.id,
          publicId: lv.publicId,
          candidate: lv.candidate.fullName,
          client: lv.candidate.client?.name ?? null,
          type: fmtStatus(lv.leaveTypeCode),
          dates: `${fmtDate(lv.startDate)} – ${fmtDate(lv.endDate)}`,
          days: toNumber(lv.days),
        })),
      };
    }

    case 'on-leave': {
      const leaves = await prisma.leave.findMany({
        where: {
          deletedAt: null,
          status: LeaveStatus.APPROVED,
          startDate: { lte: today },
          endDate: { gte: today },
          candidate: { ...candidateBase, status: CandidateStatus.ACTIVE },
        },
        include: {
          candidate: {
            select: {
              id: true,
              fullName: true,
              roleTitle: true,
              client: { select: { name: true } },
            },
          },
        },
        orderBy: { publicId: 'asc' },
        take: 200,
      });
      return {
        kpi,
        title: 'On Leave Today',
        columns: [
          { key: 'publicId', label: 'Leave' },
          { key: 'candidate', label: 'Employee' },
          { key: 'client', label: 'Client' },
          { key: 'role', label: 'Role' },
          { key: 'dates', label: 'Dates' },
          { key: 'days', label: 'Days', align: 'right' },
        ],
        rows: leaves.map((lv) => ({
          id: lv.id,
          entityType: 'leave' as const,
          entityId: lv.id,
          publicId: lv.publicId,
          candidate: lv.candidate.fullName,
          client: lv.candidate.client?.name ?? null,
          role: lv.candidate.roleTitle,
          dates: `${fmtDate(lv.startDate)} – ${fmtDate(lv.endDate)}`,
          days: toNumber(lv.days),
        })),
      };
    }

    case 'pending-ts':
    case 'approved-ts':
    case 'avg-util': {
      const timesheets = await prisma.timesheet.findMany({
        where: {
          organizationId: params.organizationId,
          deletedAt: null,
          ...monthScope,
          ...(kpi === 'pending-ts'
            ? { approvalStatus: ApprovalStatus.PENDING }
            : kpi === 'approved-ts'
              ? { approvalStatus: ApprovalStatus.APPROVED }
              : {}),
          candidate: kpi === 'pending-ts' ? candidateBase : billableCandidate,
        },
        include: {
          candidate: {
            select: {
              id: true,
              fullName: true,
              client: { select: { name: true } },
            },
          },
        },
        orderBy: { publicId: 'asc' },
        take: 200,
      });
      return {
        kpi,
        title:
          kpi === 'pending-ts'
            ? 'Pending Timesheet Approvals'
            : kpi === 'approved-ts'
              ? 'Approved Timesheets'
              : 'Utilization by Timesheet',
        columns: [
          { key: 'publicId', label: 'Timesheet' },
          { key: 'candidate', label: 'Employee' },
          { key: 'client', label: 'Client' },
          { key: 'daysWorked', label: 'Days worked', align: 'right' },
          { key: 'utilization', label: 'Utilization', align: 'right' },
          { key: 'status', label: 'Status' },
        ],
        rows: timesheets.map((ts) => ({
          id: ts.id,
          entityType: 'timesheet' as const,
          entityId: ts.id,
          publicId: ts.publicId,
          candidate: ts.candidate.fullName,
          client: ts.candidate.client?.name ?? null,
          daysWorked: toNumber(ts.daysWorked),
          utilization: fmtPct(ts.attendancePct),
          status: fmtStatus(ts.approvalStatus),
        })),
      };
    }

    case 'missing-ts': {
      const asOf = utcToday();
      let detailMonth: string | undefined;
      if (params.detailMonth) {
        try {
          periodFromYearMonth(params.detailMonth);
          detailMonth = params.detailMonth;
        } catch {
          throw new Error('Invalid detailMonth; expected YYYY-MM');
        }
      }
      const timesheetEligibleWhere: Prisma.CandidateWhereInput = {
        ...employeeScope,
        status: {
          in: [CandidateStatus.ACTIVE, CandidateStatus.INACTIVE],
        },
        OR: [
          { category: EmployeeCategory.BILLABLE },
          {
            category: EmployeeCategory.BENCH,
            benchStartDate: { not: null },
          },
        ],
      };
      const [eligibleCandidates, timesheets] = await Promise.all([
        prisma.candidate.findMany({
          where: timesheetEligibleWhere,
          select: {
            ...candidateSelect,
            benchStartDate: true,
            joinedOn: true,
            timesheetStartMonth: true,
            contractEndDate: true,
          },
          orderBy: { publicId: 'asc' },
          take: 2000,
        }),
        prisma.timesheet.findMany({
          where: {
            organizationId: params.organizationId,
            deletedAt: null,
            candidate: timesheetEligibleWhere,
          },
          select: { candidateId: true, yearMonth: true },
        }),
      ]);
      const timesheetsByCandidate = new Map<string, Set<string>>();
      for (const t of timesheets) {
        let set = timesheetsByCandidate.get(t.candidateId);
        if (!set) {
          set = new Set();
          timesheetsByCandidate.set(t.candidateId, set);
        }
        set.add(t.yearMonth);
      }
      const missing = eligibleCandidates
        .map((c) => {
          const months = missingDueTimesheetMonths(
            c,
            timesheetsByCandidate.get(c.id) ?? new Set(),
            asOf,
          );
          return { candidate: c, months };
        })
        .filter((row) => row.months.length > 0);

      if (!detailMonth) {
        const countByMonth = new Map<string, number>();
        const candidatesByMonth: Record<string, KpiDetailRow[]> = {};
        for (const row of missing) {
          const candidateRow: KpiDetailRow = {
            id: row.candidate.id,
            entityType: 'candidate',
            entityId: row.candidate.id,
            publicId: row.candidate.publicId,
            name: row.candidate.fullName,
            clientId: row.candidate.clientId,
            client: row.candidate.client?.name ?? null,
            role: row.candidate.roleTitle,
            status: fmtStatus(row.candidate.status),
            releasedAt:
              fmtDate(row.candidate.contractEndDate) ??
              fmtDate(row.candidate.releasedAt) ??
              null,
          };
          for (const m of row.months) {
            countByMonth.set(m, (countByMonth.get(m) ?? 0) + 1);
            if (!candidatesByMonth[m]) candidatesByMonth[m] = [];
            if (candidatesByMonth[m].length < 200) {
              candidatesByMonth[m].push(candidateRow);
            }
          }
        }
        const monthRows = [...countByMonth.entries()]
          .sort((a, b) => b[0].localeCompare(a[0]))
          .map(([yearMonth, candidateCount]) => ({
            id: yearMonth,
            yearMonth,
            month: formatYearMonthLabel(yearMonth),
            candidateCount,
          }));
        return {
          kpi,
          title: 'Missing Timesheets',
          view: 'months',
          detailMonth: null,
          columns: [
            { key: 'month', label: 'Month' },
            { key: 'candidateCount', label: 'Employees', align: 'right' },
          ],
          rows: monthRows,
          candidatesByMonth,
        };
      }

      const forMonth = missing.filter((row) =>
        row.months.includes(detailMonth),
      );
      return {
        kpi,
        title: `Missing Timesheets — ${formatYearMonthLabel(detailMonth)}`,
        view: 'candidates',
        detailMonth,
        columns: [
          { key: 'publicId', label: 'ID' },
          { key: 'name', label: 'Employee' },
          { key: 'client', label: 'Client' },
          { key: 'role', label: 'Role' },
          { key: 'status', label: 'Status' },
          { key: 'releasedAt', label: 'Inactive / end' },
        ],
        rows: forMonth.slice(0, 200).map(({ candidate: c }) => ({
          id: c.id,
          entityType: 'candidate' as const,
          entityId: c.id,
          publicId: c.publicId,
          name: c.fullName,
          clientId: c.clientId,
          client: c.client?.name ?? null,
          role: c.roleTitle,
          status: fmtStatus(c.status),
          releasedAt:
            fmtDate(c.contractEndDate) ?? fmtDate(c.releasedAt) ?? null,
        })),
      };
    }

    default:
      throw new Error(`Unhandled KPI: ${kpi}`);
  }
}

const candidateSelect = {
  id: true,
  publicId: true,
  fullName: true,
  roleTitle: true,
  status: true,
  releasedAt: true,
  clientId: true,
  client: { select: { name: true } },
} as const;

function candidateRows(
  kpi: DashboardKpiId,
  title: string,
  candidates: Array<{
    id: string;
    publicId: string;
    fullName: string;
    roleTitle: string | null;
    status: CandidateStatus;
    releasedAt: Date | null;
    client: { name: string } | null;
  }>,
  includeStatus = false,
  includeReleased = false,
): KpiDetailResult {
  const columns: KpiDetailColumn[] = [
    { key: 'publicId', label: 'ID' },
    { key: 'name', label: 'Employee' },
    { key: 'client', label: 'Client' },
    { key: 'role', label: 'Role' },
  ];
  if (includeStatus) columns.push({ key: 'status', label: 'Status' });
  if (includeReleased) columns.push({ key: 'releasedAt', label: 'Inactive' });

  return {
    kpi,
    title,
    columns,
    rows: candidates.map((c) => ({
      id: c.id,
      entityType: 'candidate' as const,
      entityId: c.id,
      publicId: c.publicId,
      name: c.fullName,
      client: c.client?.name ?? null,
      role: c.roleTitle,
      ...(includeStatus ? { status: fmtStatus(c.status) } : {}),
      ...(includeReleased ? { releasedAt: fmtDate(c.releasedAt) } : {}),
    })),
  };
}

function invoiceStatusWhere(
  kpi: DashboardKpiId,
  today: Date,
): Prisma.InvoiceWhereInput {
  switch (kpi) {
    case 'total-invoiced':
      return { status: { in: INVOICED_STATUSES } };
    case 'paid':
    case 'avg-tat':
      return {
        status: InvoiceStatus.PAID,
        ...(kpi === 'avg-tat'
          ? { sentAt: { not: null }, paidAt: { not: null } }
          : {}),
      };
    case 'outstanding':
      return { status: InvoiceStatus.SENT };
    case 'rejected-inv':
      return { status: InvoiceStatus.REJECTED };
    case 'draft-inv':
    case 'draft-invoiced':
      return { status: InvoiceStatus.PENDING_REVIEW };
    case 'overdue-inv':
      return { status: InvoiceStatus.SENT, dueDate: { lt: today } };
    default:
      return {};
  }
}

function defaultMonth() {
  const now = new Date();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${now.getUTCFullYear()}-${mm}`;
}

function emptyReviewDetail(
  kpi: DashboardKpiId,
  title: string,
): KpiDetailResult {
  return {
    kpi,
    title,
    columns: [
      { key: 'publicId', label: 'Review' },
      { key: 'client', label: 'Client' },
      { key: 'periodFrom', label: 'From' },
      { key: 'periodTo', label: 'To' },
      { key: 'health', label: 'Health' },
      { key: 'feedback', label: 'Feedback' },
      { key: 'utilization', label: 'Utilization', align: 'right' },
      { key: 'callouts', label: 'Callouts', align: 'right' },
    ],
    rows: [],
  };
}

import { BadRequestException, Injectable } from '@nestjs/common';
import {
  ApprovalStatus,
  CandidateStatus,
  ClientFeedback,
  EmployeeCategory,
  EngagementHealth,
  InvoiceStatus,
  LeaveStatus,
  Prisma,
  Role,
} from '@prisma/client';
import { periodFromYearMonth, previousYearMonth, utcToday, missingDueTimesheetMonths } from '../common/dates';
import { toNumber } from '../common/prisma-error';
import {
  candidateAccessWhere,
  emptyIfNoAccess,
  resolveClientIdsForOwnerFilters,
  resolveOwnedClientIds,
  withClientIdScope,
  withCostCenterFilter,
  withTeamFilter,
} from '../common/client-scope';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { CandidatesService } from '../candidates/candidates.service';
import { PrismaService } from '../prisma/prisma.service';
import { fetchKpiDetail } from './kpi-detail';
import { fetchDashboardCharts } from './dashboard-charts';

const INVOICED_STATUSES: InvoiceStatus[] = [
  InvoiceStatus.APPROVED,
  InvoiceStatus.SENT,
  InvoiceStatus.PAID,
];

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly candidates: CandidatesService,
  ) {}

  private resolveMonth(month?: string): string {
    if (month) {
      try {
        periodFromYearMonth(month);
        return month;
      } catch {
        throw new BadRequestException('Invalid month; expected YYYY-MM');
      }
    }
    const now = new Date();
    const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
    return `${now.getUTCFullYear()}-${mm}`;
  }

  /** Blank/omitted month → all months (null). Otherwise validated YYYY-MM. */
  private parseMonthFilter(month?: string): string | null {
    if (!month?.trim()) return null;
    return this.resolveMonth(month.trim());
  }

  private invoiceWhere(
    candidateBase: Prisma.CandidateWhereInput,
    month?: string | null,
  ): Prisma.InvoiceWhereInput {
    return {
      ...(month ? { yearMonth: month } : {}),
      candidate: candidateBase,
    };
  }

  /**
   * Role ownership first; ADMIN may further restrict via owner filter params.
   * Non-ADMIN owner query params are ignored.
   */
  private async resolveDashboardClientScope(
    user: Pick<AuthUser, 'id' | 'role' | 'organizationId'>,
    ownerFilters?: {
      deliveryOwnerUserId?: string;
      accountOwnerUserId?: string;
    },
  ): Promise<string[] | null> {
    let ownedClientIds = await resolveOwnedClientIds(this.prisma, user);
    const isAdmin = user.role === Role.ADMIN || user.role === 'ADMIN';
    if (
      isAdmin &&
      (ownerFilters?.deliveryOwnerUserId || ownerFilters?.accountOwnerUserId)
    ) {
      const ownerScoped = await resolveClientIdsForOwnerFilters(this.prisma, {
        organizationId: user.organizationId,
        deliveryOwnerUserId: ownerFilters.deliveryOwnerUserId,
        accountOwnerUserId: ownerFilters.accountOwnerUserId,
      });
      if (ownerScoped !== null) {
        ownedClientIds = ownerScoped;
      }
    }
    return ownedClientIds;
  }

  async summary(params: {
    user: Pick<AuthUser, 'id' | 'role' | 'organizationId'>;
    clientId?: string;
    health?: EngagementHealth;
    month?: string;
    deliveryOwnerUserId?: string;
    accountOwnerUserId?: string;
    costCenter?: string;
    team?: string;
  }) {
    await this.candidates.reconcileExpiredPlacements(
      params.user.organizationId,
    );
    const month = this.parseMonthFilter(params.month);
    const currentMonth = this.resolveMonth();
    const { periodStart, periodEnd } = periodFromYearMonth(currentMonth);
    const today = utcToday();
    const ownedClientIds = await this.resolveDashboardClientScope(params.user, {
      deliveryOwnerUserId: params.deliveryOwnerUserId,
      accountOwnerUserId: params.accountOwnerUserId,
    });
    const access = candidateAccessWhere(
      params.user.role,
      ownedClientIds,
      params.clientId,
    );
    if (access === null) {
      return this.emptySummary(month);
    }
    const clientFilter = withClientIdScope(ownedClientIds, params.clientId);
    const cc = withCostCenterFilter(params.costCenter);
    const team = withTeamFilter(params.team);

    // Client placements only (invoices, reviews, utilization).
    const candidateBase: Prisma.CandidateWhereInput = {
      organizationId: params.user.organizationId,
      deletedAt: null,
      ...(clientFilter ? { clientId: clientFilter } : {}),
      ...(cc ? { costCenter: cc } : {}),
    };

    // Base employee visibility (for team headcount tiles — not narrowed by team filter).
    const employeeScopeBase: Prisma.CandidateWhereInput = {
      organizationId: params.user.organizationId,
      deletedAt: null,
      AND: [access, ...(cc ? [{ costCenter: cc }] : [])],
    };

    // Same visibility rules as the Employees list (includes non-client categories).
    const employeeScope: Prisma.CandidateWhereInput = {
      organizationId: params.user.organizationId,
      deletedAt: null,
      AND: [
        access,
        ...(cc ? [{ costCenter: cc }] : []),
        ...(team ? [{ team }] : []),
      ],
    };

    const activeWhere: Prisma.CandidateWhereInput = {
      ...employeeScope,
      status: CandidateStatus.ACTIVE,
    };
    const billableCandidate: Prisma.CandidateWhereInput = {
      ...candidateBase,
      category: EmployeeCategory.BILLABLE,
    };
    const seesBench =
      params.user.role === Role.ADMIN ||
      params.user.role === Role.DELIVERY_OWNER;

    const monthScope = month ? { yearMonth: month } : {};
    const invoiceBase = this.invoiceWhere(candidateBase, month);
    const organizationId = params.user.organizationId;

    const [
      activeCandidates,
      totalCandidates,
      totalInactiveCandidates,
      onLeaveToday,
      pendingLeaveApprovals,
      pendingTimesheetApprovals,
      reviewsInMonth,
      timesheetsInMonth,
      clients,
      draftInvoices,
      rejectedInvoices,
      overdueInvoices,
      totalInvoicedAgg,
      draftInvoicedAgg,
      paidAgg,
      outstandingAgg,
      paidInvoicesForTat,
      benchHeadcount,
      billableHeadcount,
      nonBillableHeadcount,
    ] = await Promise.all([
      this.prisma.candidate.count({ where: activeWhere }),
      this.prisma.candidate.count({ where: employeeScope }),
      this.prisma.candidate.count({
        where: { ...employeeScope, status: CandidateStatus.INACTIVE },
      }),
      this.prisma.leave.count({
        where: {
          organizationId,
          deletedAt: null,
          status: LeaveStatus.APPROVED,
          startDate: { lte: today },
          endDate: { gte: today },
          candidate: activeWhere,
        },
      }),
      this.prisma.leave.count({
        where: {
          organizationId,
          deletedAt: null,
          status: LeaveStatus.PENDING,
          candidate: employeeScope,
        },
      }),
      this.prisma.timesheet.count({
        where: {
          organizationId,
          deletedAt: null,
          approvalStatus: ApprovalStatus.PENDING,
          ...monthScope,
          candidate: employeeScope,
        },
      }),
      this.prisma.deliveryReview.findMany({
        where: {
          organizationId,
          deletedAt: null,
          ...monthScope,
          ...(params.health ? { engagementHealth: params.health } : {}),
          client: {
            deletedAt: null,
            ...(clientFilter ? { id: clientFilter } : {}),
            ...(cc ? { costCenter: cc } : {}),
          },
        },
        select: {
          engagementHealth: true,
          clientFeedback: true,
          utilizationPct: true,
          clientId: true,
        },
      }),
      this.prisma.timesheet.findMany({
        where: {
          organizationId,
          deletedAt: null,
          ...monthScope,
          candidate: billableCandidate,
        },
        select: {
          attendancePct: true,
          candidateId: true,
          approvalStatus: true,
          candidate: { select: { clientId: true } },
        },
      }),
      this.prisma.client.findMany({
        where: {
          organizationId,
          deletedAt: null,
          ...(clientFilter ? { id: clientFilter } : {}),
          ...(cc ? { costCenter: cc } : {}),
        },
        select: {
          id: true,
          name: true,
          candidates: {
            where: {
              organizationId,
              deletedAt: null,
              status: CandidateStatus.ACTIVE,
              category: EmployeeCategory.BILLABLE,
              ...(cc ? { costCenter: cc } : {}),
            },
            select: { id: true },
          },
        },
      }),
      this.prisma.invoice.count({
        where: { ...invoiceBase, status: InvoiceStatus.PENDING_REVIEW },
      }),
      this.prisma.invoice.count({
        where: { ...invoiceBase, status: InvoiceStatus.REJECTED },
      }),
      this.prisma.invoice.count({
        where: {
          organizationId,
          candidate: candidateBase,
          status: InvoiceStatus.SENT,
          dueDate: { lt: today },
        },
      }),
      this.prisma.invoice.aggregate({
        where: { ...invoiceBase, status: { in: INVOICED_STATUSES } },
        _sum: { amount: true },
      }),
      this.prisma.invoice.aggregate({
        where: { ...invoiceBase, status: InvoiceStatus.PENDING_REVIEW },
        _sum: { amount: true },
      }),
      this.prisma.invoice.aggregate({
        where: { ...invoiceBase, status: InvoiceStatus.PAID },
        _sum: { amount: true },
      }),
      this.prisma.invoice.aggregate({
        where: { ...invoiceBase, status: InvoiceStatus.SENT },
        _sum: { amount: true },
      }),
      this.prisma.invoice.findMany({
        where: {
          ...invoiceBase,
          status: InvoiceStatus.PAID,
          sentAt: { not: null },
          paidAt: { not: null },
        },
        select: { sentAt: true, paidAt: true },
      }),
      seesBench
        ? this.prisma.candidate.count({
            where: {
              ...activeWhere,
              category: EmployeeCategory.BENCH,
            },
          })
        : Promise.resolve(0),
      this.prisma.candidate.count({
        where: {
          ...activeWhere,
          category: EmployeeCategory.BILLABLE,
        },
      }),
      this.prisma.candidate.count({
        where: {
          ...activeWhere,
          category: EmployeeCategory.NON_BILLABLE,
        },
      }),
    ]);

    const healthBreakdown = {
      onTrack: reviewsInMonth.filter(
        (r) => r.engagementHealth === EngagementHealth.ON_TRACK,
      ).length,
      atRisk: reviewsInMonth.filter(
        (r) => r.engagementHealth === EngagementHealth.AT_RISK,
      ).length,
      escalated: reviewsInMonth.filter(
        (r) => r.engagementHealth === EngagementHealth.ESCALATED,
      ).length,
    };

    const goodClientFeedback = reviewsInMonth.filter(
      (r) => r.clientFeedback === ClientFeedback.GOOD,
    ).length;

    const utilValues = timesheetsInMonth
      .map((t) => toNumber(t.attendancePct))
      .filter((n): n is number => n !== null && !Number.isNaN(n));
    const avgUtilizationPct =
      utilValues.length > 0
        ? Math.round(
            (utilValues.reduce((a, b) => a + b, 0) / utilValues.length) * 10,
          ) / 10
        : null;

    const tatDays = paidInvoicesForTat
      .map((inv) => {
        if (!inv.sentAt || !inv.paidAt) return null;
        const ms = inv.paidAt.getTime() - inv.sentAt.getTime();
        return ms / (1000 * 60 * 60 * 24);
      })
      .filter((d): d is number => d !== null && d >= 0);
    const avgPaymentTatDays =
      tatDays.length > 0
        ? Math.round((tatDays.reduce((a, b) => a + b, 0) / tatDays.length) * 10) /
          10
        : null;

    const utilByClient = new Map<string, number[]>();
    for (const t of timesheetsInMonth) {
      const cid = t.candidate.clientId;
      if (!cid) continue;
      const pct = toNumber(t.attendancePct);
      if (pct === null) continue;
      const arr = utilByClient.get(cid) ?? [];
      arr.push(pct);
      utilByClient.set(cid, arr);
    }

    const topClients = clients
      .map((c) => {
        const utils = utilByClient.get(c.id) ?? [];
        const avgUtilization =
          utils.length > 0
            ? Math.round(
                (utils.reduce((a, b) => a + b, 0) / utils.length) * 10,
              ) / 10
            : null;
        return {
          clientId: c.id,
          name: c.name,
          activeHeadcount: c.candidates.length,
          avgUtilization,
        };
      })
      .filter((c) => c.activeHeadcount > 0 || (c.avgUtilization ?? 0) > 0)
      .sort((a, b) => b.activeHeadcount - a.activeHeadcount)
      .slice(0, 3);

    const healthChart = [
      { key: 'ON_TRACK', label: 'On Track', count: healthBreakdown.onTrack },
      { key: 'AT_RISK', label: 'At Risk', count: healthBreakdown.atRisk },
      {
        key: 'ESCALATED',
        label: 'Escalated',
        count: healthBreakdown.escalated,
      },
    ];

    const categoryChart = [
      { key: 'BILLABLE', label: 'Billable', count: billableHeadcount },
      {
        key: 'NON_BILLABLE',
        label: 'Non-billable',
        count: nonBillableHeadcount,
      },
      {
        key: 'BENCH',
        label: 'Bench',
        count: seesBench ? benchHeadcount : 0,
      },
    ];

    const timesheetEligibleWhere: Prisma.CandidateWhereInput = {
      ...employeeScope,
      status: { in: [CandidateStatus.ACTIVE, CandidateStatus.INACTIVE] },
      OR: [
        { category: EmployeeCategory.BILLABLE },
        {
          category: EmployeeCategory.BENCH,
          benchStartDate: { not: null },
        },
      ],
    };

    const timesheetsByCandidate = new Map<string, Set<string>>();
    for (const t of await this.prisma.timesheet.findMany({
      where: {
        organizationId,
        deletedAt: null,
        candidate: timesheetEligibleWhere,
      },
      select: { candidateId: true, yearMonth: true },
    })) {
      let set = timesheetsByCandidate.get(t.candidateId);
      if (!set) {
        set = new Set();
        timesheetsByCandidate.set(t.candidateId, set);
      }
      set.add(t.yearMonth);
    }

    const timesheetEligible = await this.prisma.candidate.findMany({
      where: timesheetEligibleWhere,
      select: {
        id: true,
        status: true,
        category: true,
        benchStartDate: true,
        joinedOn: true,
        timesheetStartMonth: true,
        contractEndDate: true,
        releasedAt: true,
      },
    });
    // Count people with any overdue (due-but-missing) timesheet month.
    // ACTIVE: due through previous month only. INACTIVE: include inactive month.
    const missingTimesheetsCount = timesheetEligible.filter(
      (c) =>
        missingDueTimesheetMonths(
          c,
          timesheetsByCandidate.get(c.id) ?? new Set(),
          today,
        ).length > 0,
    ).length;
    const approvedTimesheetsCount = timesheetsInMonth.filter(
      (t) => t.approvalStatus === ApprovalStatus.APPROVED,
    ).length;
    const charts = await fetchDashboardCharts(this.prisma, {
      organizationId,
      month,
      clientId: params.clientId,
      ownedClientIds,
      health: params.health,
      costCenter: params.costCenter,
    });

    const teamHeadcounts = await this.buildTeamHeadcounts(employeeScopeBase);

    return {
      month,
      activeCandidates,
      benchHeadcount,
      billableHeadcount,
      nonBillableHeadcount,
      totalCandidates,
      onTrackEngagements: healthBreakdown.onTrack,
      atRiskEngagements: healthBreakdown.atRisk,
      escalations: healthBreakdown.escalated,
      totalInactiveCandidates,
      totalInvoiced: toNumber(totalInvoicedAgg._sum.amount) ?? 0,
      draftInvoiced: toNumber(draftInvoicedAgg._sum.amount) ?? 0,
      paidAmount: toNumber(paidAgg._sum.amount) ?? 0,
      outstandingAmount: toNumber(outstandingAgg._sum.amount) ?? 0,
      rejectedInvoices,
      draftInvoices,
      overdueInvoices,
      onLeaveToday,
      pendingLeaveApprovals,
      pendingTimesheetApprovals,
      approvedTimesheetsCount,
      avgUtilizationPct,
      avgPaymentTatDays,
      goodClientFeedback,
      inactiveInMonth: await this.prisma.candidate.count({
        where: {
          ...employeeScope,
          status: CandidateStatus.INACTIVE,
          releasedAt: { gte: periodStart, lte: periodEnd },
        },
      }),
      healthBreakdown,
      missingTimesheetsCount,
      healthChart,
      categoryChart,
      topClients,
      charts,
      teamHeadcounts,
    };
  }

  private async buildTeamHeadcounts(
    employeeScopeBase: Prisma.CandidateWhereInput,
  ) {
    const [lookupValues, activeWithTeam] = await Promise.all([
      this.prisma.lookupValue.findMany({
        where: {
          isActive: true,
          type: { code: 'EMPLOYEE_TEAM' },
        },
        orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
        select: { code: true, label: true },
      }),
      this.prisma.candidate.findMany({
        where: {
          ...employeeScopeBase,
          status: CandidateStatus.ACTIVE,
          team: { not: null },
        },
        select: { team: true, category: true },
      }),
    ]);

    const byTeam = new Map<
      string,
      { activeCount: number; nonBillableCount: number; benchCount: number }
    >();
    for (const row of activeWithTeam) {
      const code = (row.team ?? '').toUpperCase();
      if (!code) continue;
      const bucket = byTeam.get(code) ?? {
        activeCount: 0,
        nonBillableCount: 0,
        benchCount: 0,
      };
      bucket.activeCount += 1;
      if (row.category === EmployeeCategory.NON_BILLABLE) {
        bucket.nonBillableCount += 1;
      } else if (row.category === EmployeeCategory.BENCH) {
        bucket.benchCount += 1;
      }
      byTeam.set(code, bucket);
    }

    return lookupValues.map((v) => {
      const counts = byTeam.get(v.code.toUpperCase()) ?? {
        activeCount: 0,
        nonBillableCount: 0,
        benchCount: 0,
      };
      return {
        code: v.code,
        label: v.label,
        activeCount: counts.activeCount,
        nonBillableCount: counts.nonBillableCount,
        benchCount: counts.benchCount,
      };
    });
  }

  private emptySummary(month: string | null) {
    return {
      month,
      activeCandidates: 0,
      benchHeadcount: 0,
      billableHeadcount: 0,
      nonBillableHeadcount: 0,
      totalCandidates: 0,
      onTrackEngagements: 0,
      atRiskEngagements: 0,
      escalations: 0,
      totalInactiveCandidates: 0,
      totalInvoiced: 0,
      draftInvoiced: 0,
      paidAmount: 0,
      outstandingAmount: 0,
      rejectedInvoices: 0,
      draftInvoices: 0,
      overdueInvoices: 0,
      onLeaveToday: 0,
      pendingLeaveApprovals: 0,
      pendingTimesheetApprovals: 0,
      approvedTimesheetsCount: 0,
      avgUtilizationPct: null,
      avgPaymentTatDays: null,
      goodClientFeedback: 0,
      inactiveInMonth: 0,
      healthBreakdown: { onTrack: 0, atRisk: 0, escalated: 0 },
      missingTimesheetsCount: 0,
      healthChart: [
        { key: 'ON_TRACK', label: 'On Track', count: 0 },
        { key: 'AT_RISK', label: 'At Risk', count: 0 },
        { key: 'ESCALATED', label: 'Escalated', count: 0 },
      ],
      categoryChart: [
        { key: 'BILLABLE', label: 'Billable', count: 0 },
        { key: 'NON_BILLABLE', label: 'Non-billable', count: 0 },
        { key: 'BENCH', label: 'Bench', count: 0 },
      ],
      topClients: [],
      charts: {
        headcountByClient: [],
        paymentStatusByAmount: [],
        invoiceStatusBars: [],
        revenueTrendByMonth: [],
        topClientsByRevenue: [],
        atRiskClients: [],
      },
      teamHeadcounts: [],
    };
  }

  async overdueReviews(
    user: Pick<AuthUser, 'id' | 'role' | 'organizationId'>,
    params?: {
      month?: string;
      deliveryOwnerUserId?: string;
      accountOwnerUserId?: string;
      costCenter?: string;
    },
  ) {
    const month = params?.month;
    const yearMonth = month
      ? this.resolveMonth(month)
      : previousYearMonth(this.resolveMonth());
    const prev = previousYearMonth(yearMonth);
    const ownedClientIds = await this.resolveDashboardClientScope(user, {
      deliveryOwnerUserId: params?.deliveryOwnerUserId,
      accountOwnerUserId: params?.accountOwnerUserId,
    });
    if (emptyIfNoAccess(ownedClientIds)) {
      return { month: yearMonth, previousMonth: prev, count: 0, items: [] };
    }
    const clientFilter = withClientIdScope(ownedClientIds);
    const cc = withCostCenterFilter(params?.costCenter);

    const clientsWithBillable = await this.prisma.client.findMany({
      where: {
        organizationId: user.organizationId,
        deletedAt: null,
        ...(clientFilter ? { id: clientFilter } : {}),
        ...(cc ? { costCenter: cc } : {}),
        candidates: {
          some: {
            deletedAt: null,
            status: CandidateStatus.ACTIVE,
            category: EmployeeCategory.BILLABLE,
          },
        },
      },
      select: {
        id: true,
        name: true,
        code: true,
      },
      orderBy: { name: 'asc' },
    });

    const reviews = await this.prisma.deliveryReview.findMany({
      where: {
        organizationId: user.organizationId,
        deletedAt: null,
        yearMonth: { in: [yearMonth, prev] },
        clientId: { in: clientsWithBillable.map((c) => c.id) },
      },
      select: { clientId: true, yearMonth: true },
    });

    const reviewed = new Set(
      reviews.map((r) => `${r.clientId}:${r.yearMonth}`),
    );

    const items = clientsWithBillable.filter((c) => {
      const hasMonth = reviewed.has(`${c.id}:${yearMonth}`);
      const hasPrev = reviewed.has(`${c.id}:${prev}`);
      return !hasMonth && !hasPrev;
    });

    return {
      month: yearMonth,
      previousMonth: prev,
      count: items.length,
      items,
    };
  }

  async kpiDetail(params: {
    user: Pick<AuthUser, 'id' | 'role' | 'organizationId'>;
    kpi: string;
    clientId?: string;
    health?: EngagementHealth;
    month?: string;
    detailMonth?: string;
    deliveryOwnerUserId?: string;
    accountOwnerUserId?: string;
    costCenter?: string;
    team?: string;
  }) {
    const month = this.parseMonthFilter(params.month);
    const ownedClientIds = await this.resolveDashboardClientScope(params.user, {
      deliveryOwnerUserId: params.deliveryOwnerUserId,
      accountOwnerUserId: params.accountOwnerUserId,
    });
    try {
      return await fetchKpiDetail(this.prisma, {
        organizationId: params.user.organizationId,
        kpi: params.kpi,
        clientId: params.clientId,
        health: params.health,
        month: month ?? undefined,
        allMonths: month === null,
        detailMonth: params.detailMonth,
        ownedClientIds,
        costCenter: params.costCenter,
        team: params.team,
        role: params.user.role,
      });
    } catch (e) {
      if (
        e instanceof Error &&
        (e.message.startsWith('Unknown KPI') ||
          e.message.startsWith('Invalid detailMonth'))
      ) {
        throw new BadRequestException(e.message);
      }
      throw e;
    }
  }
}

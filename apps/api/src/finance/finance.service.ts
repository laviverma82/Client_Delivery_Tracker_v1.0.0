import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { paginationMeta, paginationSkip } from '@cdt/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { toNumber } from '../common/prisma-error';
import {
  UpsertClientFinanceDto,
  UpsertEmployeeCostDto,
} from './dto/finance.dto';

function dateOnly(value: Date | string): string {
  if (typeof value === 'string') return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private mapCostProfile(
    profile:
      | {
          id: string;
          monthlySalary: Prisma.Decimal | number;
          operatingCost: Prisma.Decimal | number;
          currency: string;
          effectiveFrom: Date;
          notes: string | null;
          updatedAt: Date;
          updatedById: string | null;
        }
      | null
      | undefined,
  ) {
    if (!profile) return null;
    return {
      id: profile.id,
      monthlySalary: toNumber(profile.monthlySalary) ?? 0,
      operatingCost: toNumber(profile.operatingCost) ?? 0,
      currency: profile.currency,
      effectiveFrom: dateOnly(profile.effectiveFrom),
      notes: profile.notes,
      updatedAt: profile.updatedAt.toISOString(),
      updatedById: profile.updatedById,
    };
  }

  private mapClientFinance(
    profile:
      | {
          id: string;
          legalBillingName: string | null;
          taxes: Prisma.Decimal | number;
          otherExpenses: Prisma.Decimal | number;
          notes: string | null;
          updatedAt: Date;
          updatedById: string | null;
        }
      | null
      | undefined,
  ) {
    if (!profile) return null;
    return {
      id: profile.id,
      legalBillingName: profile.legalBillingName,
      taxes: toNumber(profile.taxes) ?? 0,
      otherExpenses: toNumber(profile.otherExpenses) ?? 0,
      notes: profile.notes,
      updatedAt: profile.updatedAt.toISOString(),
      updatedById: profile.updatedById,
    };
  }

  async dashboard(
    user: AuthUser,
    filters?: {
      costCenter?: string;
      category?: string;
      status?: string;
    },
  ) {
    const orgId = user.organizationId;
    const costCenter = filters?.costCenter;
    const category = filters?.category?.trim().toUpperCase();
    const status = filters?.status?.trim().toUpperCase();

    const candidateWhere: Prisma.CandidateWhereInput = {
      organizationId: orgId,
      deletedAt: null,
    };
    const clientWhere: Prisma.ClientWhereInput = {
      organizationId: orgId,
      deletedAt: null,
    };
    if (costCenter && costCenter !== 'ALL') {
      candidateWhere.costCenter = costCenter;
      clientWhere.costCenter = costCenter;
    }
    if (
      category === 'BILLABLE' ||
      category === 'NON_BILLABLE' ||
      category === 'BENCH'
    ) {
      candidateWhere.category = category;
    }
    if (status === 'ACTIVE' || status === 'INACTIVE') {
      candidateWhere.status = status;
    }

    const [employees, clientExpenseAgg, clientCount, clientsWithProfile] =
      await this.prisma.$transaction([
        this.prisma.candidate.findMany({
          where: candidateWhere,
          select: {
            category: true,
            costCenter: true,
            costProfile: {
              select: { monthlySalary: true, operatingCost: true },
            },
          },
        }),
        this.prisma.clientFinanceProfile.aggregate({
          where: {
            organizationId: orgId,
            client: clientWhere,
          },
          _sum: { taxes: true, otherExpenses: true },
        }),
        this.prisma.client.count({ where: clientWhere }),
        this.prisma.client.count({
          where: { ...clientWhere, financeProfile: { isNot: null } },
        }),
      ]);

    const categoryKeys = ['BILLABLE', 'NON_BILLABLE', 'BENCH'] as const;
    const categoryLabels: Record<(typeof categoryKeys)[number], string> = {
      BILLABLE: 'Billable',
      NON_BILLABLE: 'Non-billable',
      BENCH: 'Bench',
    };
    const byCategoryMap = Object.fromEntries(
      categoryKeys.map((key) => [
        key,
        { headcount: 0, operatingCost: 0, monthlySalary: 0 },
      ]),
    ) as Record<
      (typeof categoryKeys)[number],
      { headcount: number; operatingCost: number; monthlySalary: number }
    >;
    const byCostCenterMap = new Map<
      string,
      { headcount: number; operatingCost: number; monthlySalary: number }
    >();

    let withCost = 0;
    let totalOperatingCost = 0;
    let totalMonthlySalary = 0;

    for (const emp of employees) {
      const salary = toNumber(emp.costProfile?.monthlySalary) ?? 0;
      const opCost = toNumber(emp.costProfile?.operatingCost) ?? 0;
      if (emp.costProfile) withCost += 1;
      totalMonthlySalary += salary;
      totalOperatingCost += opCost;

      const cat = emp.category as (typeof categoryKeys)[number];
      if (byCategoryMap[cat]) {
        byCategoryMap[cat].headcount += 1;
        byCategoryMap[cat].operatingCost += opCost;
        byCategoryMap[cat].monthlySalary += salary;
      }

      const cc = emp.costCenter || 'UNKNOWN';
      const ccRow = byCostCenterMap.get(cc) ?? {
        headcount: 0,
        operatingCost: 0,
        monthlySalary: 0,
      };
      ccRow.headcount += 1;
      ccRow.operatingCost += opCost;
      ccRow.monthlySalary += salary;
      byCostCenterMap.set(cc, ccRow);
    }

    const headcount = employees.length;
    const byCategory = categoryKeys.map((key) => ({
      key,
      label: categoryLabels[key],
      headcount: byCategoryMap[key].headcount,
      operatingCost: byCategoryMap[key].operatingCost,
      monthlySalary: byCategoryMap[key].monthlySalary,
    }));

    return {
      headcount,
      withCost,
      missingSalary: headcount - withCost,
      totalOperatingCost,
      totalMonthlySalary,
      billableHeadcount: byCategoryMap.BILLABLE.headcount,
      billableOperatingCost: byCategoryMap.BILLABLE.operatingCost,
      billableMonthlySalary: byCategoryMap.BILLABLE.monthlySalary,
      nonBillableHeadcount: byCategoryMap.NON_BILLABLE.headcount,
      nonBillableOperatingCost: byCategoryMap.NON_BILLABLE.operatingCost,
      nonBillableMonthlySalary: byCategoryMap.NON_BILLABLE.monthlySalary,
      benchHeadcount: byCategoryMap.BENCH.headcount,
      benchOperatingCost: byCategoryMap.BENCH.operatingCost,
      benchMonthlySalary: byCategoryMap.BENCH.monthlySalary,
      byCategory,
      byCostCenter: [...byCostCenterMap.entries()]
        .map(([cc, row]) => ({
          costCenter: cc,
          headcount: row.headcount,
          operatingCost: row.operatingCost,
          monthlySalary: row.monthlySalary,
        }))
        .sort((a, b) => a.costCenter.localeCompare(b.costCenter)),
      totalTaxes: toNumber(clientExpenseAgg._sum.taxes) ?? 0,
      totalOtherExpenses: toNumber(clientExpenseAgg._sum.otherExpenses) ?? 0,
      clientCount,
      clientsWithProfile,
      missingClientProfile: clientCount - clientsWithProfile,
      filters: {
        costCenter: costCenter && costCenter !== 'ALL' ? costCenter : 'ALL',
        category:
          category === 'BILLABLE' ||
          category === 'NON_BILLABLE' ||
          category === 'BENCH'
            ? category
            : 'ALL',
        status:
          status === 'ACTIVE' || status === 'INACTIVE' ? status : 'ALL',
      },
    };
  }

  async listEmployees(
    user: AuthUser,
    page = 1,
    pageSize = 20,
    q?: string,
    costCenter?: string,
  ) {
    const where: Prisma.CandidateWhereInput = {
      organizationId: user.organizationId,
      deletedAt: null,
    };
    if (costCenter && costCenter !== 'ALL') {
      where.costCenter = costCenter;
    }
    if (q?.trim()) {
      const term = q.trim();
      where.OR = [
        { fullName: { contains: term, mode: 'insensitive' } },
        { publicId: { contains: term, mode: 'insensitive' } },
        { email: { contains: term, mode: 'insensitive' } },
        { client: { name: { contains: term, mode: 'insensitive' } } },
      ];
    }

    const [total, items] = await this.prisma.$transaction([
      this.prisma.candidate.count({ where }),
      this.prisma.candidate.findMany({
        where,
        orderBy: [{ publicId: 'asc' }],
        skip: paginationSkip(page, pageSize),
        take: pageSize,
        select: {
          id: true,
          publicId: true,
          fullName: true,
          status: true,
          category: true,
          costCenter: true,
          client: { select: { id: true, name: true } },
          costProfile: true,
        },
      }),
    ]);

    return {
      ...paginationMeta(total, page, pageSize),
      items: items.map((row) => ({
        id: row.id,
        publicId: row.publicId,
        fullName: row.fullName,
        status: row.status,
        category: row.category,
        costCenter: row.costCenter,
        clientId: row.client?.id ?? null,
        clientName: row.client?.name ?? null,
        costProfile: this.mapCostProfile(row.costProfile),
        hasCost: Boolean(row.costProfile),
      })),
    };
  }

  async getEmployee(user: AuthUser, candidateId: string) {
    const row = await this.prisma.candidate.findFirst({
      where: {
        id: candidateId,
        organizationId: user.organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        publicId: true,
        fullName: true,
        status: true,
        category: true,
        costCenter: true,
        email: true,
        roleTitle: true,
        joinedOn: true,
        client: { select: { id: true, name: true } },
        costProfile: true,
      },
    });
    if (!row) throw new NotFoundException('Employee not found');

    return {
      id: row.id,
      publicId: row.publicId,
      fullName: row.fullName,
      status: row.status,
      category: row.category,
      costCenter: row.costCenter,
      email: row.email,
      roleTitle: row.roleTitle,
      joinedOn: row.joinedOn ? dateOnly(row.joinedOn) : null,
      clientId: row.client?.id ?? null,
      clientName: row.client?.name ?? null,
      costProfile: this.mapCostProfile(row.costProfile),
      hasCost: Boolean(row.costProfile),
    };
  }

  async upsertEmployeeCost(
    user: AuthUser,
    candidateId: string,
    dto: UpsertEmployeeCostDto,
  ) {
    const candidate = await this.prisma.candidate.findFirst({
      where: {
        id: candidateId,
        organizationId: user.organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        publicId: true,
        organizationId: true,
        costProfile: true,
      },
    });
    if (!candidate) throw new NotFoundException('Employee not found');

    const before = this.mapCostProfile(candidate.costProfile);
    const monthlySalary =
      dto.monthlySalary === undefined || dto.monthlySalary === null
        ? 0
        : dto.monthlySalary;
    const operatingCost =
      dto.operatingCost === undefined || dto.operatingCost === null
        ? 0
        : dto.operatingCost;
    const data = {
      monthlySalary,
      operatingCost,
      currency: dto.currency?.trim() || 'INR',
      effectiveFrom: new Date(dto.effectiveFrom),
      notes: dto.notes === undefined ? undefined : dto.notes,
      updatedById: user.id,
    };

    const profile = await this.prisma.employeeCostProfile.upsert({
      where: { candidateId: candidate.id },
      create: {
        organizationId: candidate.organizationId,
        candidateId: candidate.id,
        monthlySalary: data.monthlySalary,
        operatingCost: data.operatingCost,
        currency: data.currency,
        effectiveFrom: data.effectiveFrom,
        notes: data.notes ?? null,
        updatedById: user.id,
      },
      update: {
        monthlySalary: data.monthlySalary,
        operatingCost: data.operatingCost,
        currency: data.currency,
        effectiveFrom: data.effectiveFrom,
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        updatedById: user.id,
      },
    });

    const after = this.mapCostProfile(profile);
    await this.audit.record({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: before ? 'EMPLOYEE_COST_UPDATE' : 'EMPLOYEE_COST_CREATE',
      entityType: 'EmployeeCostProfile',
      entityId: profile.id,
      entityPublicId: candidate.publicId,
      before,
      after,
    });

    return this.getEmployee(user, candidateId);
  }

  async listClients(
    user: AuthUser,
    page = 1,
    pageSize = 20,
    q?: string,
    costCenter?: string,
  ) {
    const where: Prisma.ClientWhereInput = {
      organizationId: user.organizationId,
      deletedAt: null,
    };
    if (costCenter && costCenter !== 'ALL') {
      where.costCenter = costCenter;
    }
    if (q?.trim()) {
      const term = q.trim();
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { code: { contains: term, mode: 'insensitive' } },
        {
          financeProfile: {
            legalBillingName: { contains: term, mode: 'insensitive' },
          },
        },
      ];
    }

    const [total, items] = await this.prisma.$transaction([
      this.prisma.client.count({ where }),
      this.prisma.client.findMany({
        where,
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        skip: paginationSkip(page, pageSize),
        take: pageSize,
        select: {
          id: true,
          name: true,
          code: true,
          costCenter: true,
          isActive: true,
          financeProfile: true,
        },
      }),
    ]);

    return {
      ...paginationMeta(total, page, pageSize),
      items: items.map((row) => {
        const financeProfile = this.mapClientFinance(row.financeProfile);
        return {
          id: row.id,
          name: row.name,
          code: row.code,
          costCenter: row.costCenter,
          isActive: row.isActive,
          financeProfile,
          hasFinanceProfile: Boolean(row.financeProfile),
        };
      }),
    };
  }

  async getClient(user: AuthUser, clientId: string) {
    const row = await this.prisma.client.findFirst({
      where: {
        id: clientId,
        organizationId: user.organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        code: true,
        costCenter: true,
        isActive: true,
        financeProfile: true,
      },
    });
    if (!row) throw new NotFoundException('Client not found');

    const financeProfile = this.mapClientFinance(row.financeProfile);
    return {
      id: row.id,
      name: row.name,
      code: row.code,
      costCenter: row.costCenter,
      isActive: row.isActive,
      financeProfile,
      hasFinanceProfile: Boolean(row.financeProfile),
    };
  }

  async upsertClientFinance(
    user: AuthUser,
    clientId: string,
    dto: UpsertClientFinanceDto,
  ) {
    const client = await this.prisma.client.findFirst({
      where: {
        id: clientId,
        organizationId: user.organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        organizationId: true,
        financeProfile: true,
      },
    });
    if (!client) throw new NotFoundException('Client not found');

    const before = this.mapClientFinance(client.financeProfile);
    const taxes =
      dto.taxes === undefined || dto.taxes === null ? 0 : dto.taxes;
    const otherExpenses =
      dto.otherExpenses === undefined || dto.otherExpenses === null
        ? 0
        : dto.otherExpenses;
    const profile = await this.prisma.clientFinanceProfile.upsert({
      where: { clientId: client.id },
      create: {
        organizationId: client.organizationId,
        clientId: client.id,
        legalBillingName: dto.legalBillingName ?? null,
        taxes,
        otherExpenses,
        notes: dto.notes ?? null,
        updatedById: user.id,
      },
      update: {
        ...(dto.legalBillingName !== undefined
          ? { legalBillingName: dto.legalBillingName }
          : {}),
        taxes,
        otherExpenses,
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        updatedById: user.id,
      },
    });

    const after = this.mapClientFinance(profile);
    await this.audit.record({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: before ? 'CLIENT_FINANCE_UPDATE' : 'CLIENT_FINANCE_CREATE',
      entityType: 'ClientFinanceProfile',
      entityId: profile.id,
      entityPublicId: client.name,
      before,
      after,
    });

    return this.getClient(user, clientId);
  }
}

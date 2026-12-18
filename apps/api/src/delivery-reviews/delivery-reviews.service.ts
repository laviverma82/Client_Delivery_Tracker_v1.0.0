import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CandidateStatus,
  EmployeeCategory,
  EngagementHealth,
  Prisma,
} from '@prisma/client';
import { paginationMeta, paginationSkip } from '@cdt/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { IdSequenceService } from '../common/id-sequence.service';
import { AuditService } from '../audit/audit.service';
import {
  assertClientAccess,
  emptyIfNoAccess,
  resolveOwnedClientIds,
  withClientIdScope,
  withCostCenterFilter,
} from '../common/client-scope';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { toNumber } from '../common/prisma-error';
import { istToday, yearMonthFromDate } from '../common/dates';
import {
  DeliveryReviewEmployeeNoteDto,
  UpsertDeliveryReviewDto,
} from './dto/delivery-reviews.dto';

const reviewInclude = {
  client: {
    select: { id: true, name: true, costCenter: true },
  },
  reviewer: {
    select: { id: true, fullName: true, email: true },
  },
  employeeNotes: {
    include: {
      candidate: {
        select: {
          id: true,
          publicId: true,
          fullName: true,
          roleTitle: true,
          clientId: true,
        },
      },
    },
    orderBy: { createdAt: 'asc' as const },
  },
} as const;

type ReviewRow = Prisma.DeliveryReviewGetPayload<{
  include: typeof reviewInclude;
}>;

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

@Injectable()
export class DeliveryReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ids: IdSequenceService,
    private readonly audit: AuditService,
  ) {}

  private parseOptionalImage(note: DeliveryReviewEmployeeNoteDto): {
    imageMime: string | null;
    imageFileName: string | null;
    imageBytes: Buffer | null;
  } {
    const raw = note.imageBase64?.trim();
    if (!raw) {
      return { imageMime: null, imageFileName: null, imageBytes: null };
    }

    let mime = note.imageMime?.trim().toLowerCase() || null;
    let base64 = raw;
    const dataUrl = /^data:([^;]+);base64,(.+)$/is.exec(raw);
    if (dataUrl) {
      mime = dataUrl[1].trim().toLowerCase();
      base64 = dataUrl[2];
    }
    if (!mime || !ALLOWED_IMAGE_MIMES.has(mime)) {
      throw new BadRequestException(
        'Callout image must be JPEG, PNG, WebP, or GIF',
      );
    }

    let bytes: Buffer;
    try {
      bytes = Buffer.from(base64, 'base64');
    } catch {
      throw new BadRequestException('Callout image data is invalid');
    }
    if (!bytes.length) {
      throw new BadRequestException('Callout image data is empty');
    }
    if (bytes.length > MAX_IMAGE_BYTES) {
      throw new BadRequestException('Callout image must be 2MB or smaller');
    }

    return {
      imageMime: mime,
      imageFileName: note.imageFileName?.trim() || null,
      imageBytes: bytes,
    };
  }

  private serialize(row: ReviewRow | (ReviewRow & Record<string, unknown>)) {
    return {
      ...row,
      utilizationPct: toNumber(row.utilizationPct),
      employeeNotes: (row.employeeNotes ?? []).map((n) => {
        const { imageBytes, ...rest } = n as typeof n & {
          imageBytes?: Buffer | Uint8Array | null;
          imageMime?: string | null;
          imageFileName?: string | null;
        };
        const mime = rest.imageMime ?? null;
        const hasImage = Boolean(imageBytes && mime);
        return {
          ...rest,
          utilizationPct: toNumber(rest.utilizationPct),
          hasImage,
          imageDataUrl: hasImage
            ? `data:${mime};base64,${Buffer.from(imageBytes!).toString('base64')}`
            : null,
          imageBytes: undefined,
        };
      }),
      employeeNotesCount: row.employeeNotes?.length ?? 0,
    };
  }

  private assertEscalationNotes(dto: UpsertDeliveryReviewDto) {
    if (
      (dto.engagementHealth === EngagementHealth.AT_RISK ||
        dto.engagementHealth === EngagementHealth.ESCALATED) &&
      !dto.escalationNotes?.trim()
    ) {
      throw new BadRequestException(
        'escalationNotes is required when engagementHealth is AT_RISK or ESCALATED',
      );
    }
  }

  private clientWhere(
    ownedClientIds: string[] | null,
    requestedClientId?: string,
    costCenter?: string,
  ): Prisma.ClientWhereInput | undefined {
    const clientId = withClientIdScope(ownedClientIds, requestedClientId);
    const cc = withCostCenterFilter(costCenter);
    if (clientId === undefined && !cc) return undefined;
    return {
      deletedAt: null,
      ...(clientId !== undefined ? { id: clientId } : {}),
      ...(cc ? { costCenter: cc } : {}),
    };
  }

  private async loadBillableEmployees(
    organizationId: string,
    clientId: string,
  ) {
    return this.prisma.candidate.findMany({
      where: {
        organizationId,
        clientId,
        deletedAt: null,
        status: CandidateStatus.ACTIVE,
        category: EmployeeCategory.BILLABLE,
      },
      select: { id: true, publicId: true, fullName: true },
    });
  }

  private async computeClientUtilization(
    organizationId: string,
    clientId: string,
    yearMonth: string,
  ) {
    const employees = await this.loadBillableEmployees(organizationId, clientId);
    if (employees.length === 0) {
      throw new BadRequestException(
        'Delivery reviews require at least one active billable employee on the client',
      );
    }
    const timesheets = await this.prisma.timesheet.findMany({
      where: {
        organizationId,
        yearMonth,
        deletedAt: null,
        candidateId: { in: employees.map((e) => e.id) },
      },
      select: { candidateId: true, attendancePct: true },
    });
    const byCandidate = new Map(
      timesheets.map((t) => [t.candidateId, toNumber(t.attendancePct)]),
    );
    const present = employees
      .map((e) => byCandidate.get(e.id))
      .filter((v): v is number => v != null);
    const timesheetMissing = present.length < employees.length;
    const utilizationPct =
      present.length > 0
        ? Math.round(
            (present.reduce((a, b) => a + b, 0) / present.length) * 100,
          ) / 100
        : null;
    return {
      employees,
      byCandidate,
      utilizationPct,
      timesheetMissing,
    };
  }

  private async resolveEmployeeNotes(
    organizationId: string,
    clientId: string,
    yearMonth: string,
    notes: DeliveryReviewEmployeeNoteDto[] | undefined,
    utilByCandidate: Map<string, number | null | undefined>,
  ): Promise<
    Prisma.DeliveryReviewEmployeeNoteUncheckedCreateWithoutDeliveryReviewInput[]
  > {
    const list = notes ?? [];
    if (list.length === 0) return [];

    const ids = list.map((n) => n.candidateId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException(
        'employeeNotes cannot mention the same employee more than once',
      );
    }

    const candidates = await this.prisma.candidate.findMany({
      where: {
        organizationId,
        id: { in: ids },
        deletedAt: null,
      },
      select: {
        id: true,
        clientId: true,
        status: true,
        category: true,
      },
    });
    const byId = new Map(candidates.map((c) => [c.id, c]));

    return list.map((n) => {
      const c = byId.get(n.candidateId);
      if (!c) {
        throw new NotFoundException(`Employee not found: ${n.candidateId}`);
      }
      if (c.clientId !== clientId) {
        throw new BadRequestException(
          'Employee notes must reference employees on the reviewed client',
        );
      }
      if (
        c.status !== CandidateStatus.ACTIVE ||
        c.category !== EmployeeCategory.BILLABLE
      ) {
        throw new BadRequestException(
          'Employee notes can only reference active billable employees',
        );
      }
      if (!n.notes?.trim()) {
        throw new BadRequestException('Employee note text is required');
      }
      const util = utilByCandidate.get(n.candidateId);
      const image = this.parseOptionalImage(n);
      const row: Prisma.DeliveryReviewEmployeeNoteUncheckedCreateWithoutDeliveryReviewInput =
        {
          candidateId: n.candidateId,
          noteType: n.noteType,
          notes: n.notes.trim(),
          utilizationPct: util ?? null,
        };
      if (image.imageBytes) {
        row.imageMime = image.imageMime;
        row.imageFileName = image.imageFileName;
        row.imageBytes = new Uint8Array(image.imageBytes);
      }
      return row;
    });
  }

  async findAll(params: {
    user: Pick<AuthUser, 'id' | 'role' | 'organizationId'>;
    page?: number;
    pageSize?: number;
    candidateId?: string;
    yearMonth?: string;
    clientId?: string;
    health?: EngagementHealth;
    costCenter?: string;
  }) {
    const page = params.page ?? 1;
    const pageSize = params.pageSize ?? 20;
    const ownedClientIds = await resolveOwnedClientIds(this.prisma, params.user);
    if (emptyIfNoAccess(ownedClientIds)) {
      return { items: [], meta: paginationMeta(0, page, pageSize) };
    }
    const clientScope = this.clientWhere(
      ownedClientIds,
      params.clientId,
      params.costCenter,
    );
    const where: Prisma.DeliveryReviewWhereInput = {
      organizationId: params.user.organizationId,
      deletedAt: null,
      ...(params.yearMonth ? { yearMonth: params.yearMonth } : {}),
      ...(params.health ? { engagementHealth: params.health } : {}),
      ...(clientScope ? { client: clientScope } : {}),
      ...(params.candidateId
        ? { employeeNotes: { some: { candidateId: params.candidateId } } }
        : {}),
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.deliveryReview.count({ where }),
      this.prisma.deliveryReview.findMany({
        where,
        include: reviewInclude,
        orderBy: { publicId: 'asc' },
        skip: paginationSkip(page, pageSize),
        take: pageSize,
      }),
    ]);
    return {
      items: items.map((r) => this.serialize(r)),
      meta: paginationMeta(total, page, pageSize),
    };
  }

  async findOne(
    user: Pick<AuthUser, 'id' | 'role' | 'organizationId'>,
    id: string,
  ) {
    const ownedClientIds = await resolveOwnedClientIds(this.prisma, user);
    if (emptyIfNoAccess(ownedClientIds)) {
      throw new NotFoundException('Delivery review not found');
    }
    const clientScope = this.clientWhere(ownedClientIds);
    const row = await this.prisma.deliveryReview.findFirst({
      where: {
        id,
        organizationId: user.organizationId,
        deletedAt: null,
        ...(clientScope ? { client: clientScope } : {}),
      },
      include: reviewInclude,
    });
    if (!row) throw new NotFoundException('Delivery review not found');
    return this.serialize(row);
  }

  private parseDateOnly(value: string, field: string): Date {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (!match) {
      throw new BadRequestException(`${field} must be a valid date (YYYY-MM-DD)`);
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      throw new BadRequestException(`${field} must be a valid date (YYYY-MM-DD)`);
    }
    return date;
  }

  /** Always creates a new review (multiple reviews per client/month allowed). */
  async upsert(
    organizationId: string,
    dto: UpsertDeliveryReviewDto,
    actorUserId: string,
    actor?: Pick<AuthUser, 'id' | 'role' | 'organizationId'>,
  ) {
    this.assertEscalationNotes(dto);

    if (actor) {
      const owned = await resolveOwnedClientIds(this.prisma, actor);
      assertClientAccess(owned, dto.clientId);
    }

    const client = await this.prisma.client.findFirst({
      where: { id: dto.clientId, organizationId, deletedAt: null },
    });
    if (!client) throw new NotFoundException('Client not found');

    const periodStart = this.parseDateOnly(dto.periodStart, 'periodStart');
    const periodEnd = this.parseDateOnly(dto.periodEnd, 'periodEnd');
    if (periodEnd.getTime() < periodStart.getTime()) {
      throw new BadRequestException('periodEnd must be on or after periodStart');
    }
    const yearMonth = yearMonthFromDate(periodStart);
    const reviewDate = dto.reviewDate
      ? this.parseDateOnly(dto.reviewDate, 'reviewDate')
      : istToday();

    const util = await this.computeClientUtilization(
      organizationId,
      dto.clientId,
      yearMonth,
    );
    const noteRows = await this.resolveEmployeeNotes(
      organizationId,
      dto.clientId,
      yearMonth,
      dto.employeeNotes,
      util.byCandidate,
    );

    const publicId = await this.ids.allocateNext(organizationId, 'DEL');
    const row = await this.prisma.deliveryReview.create({
      data: {
        organizationId,
        publicId,
        clientId: dto.clientId,
        yearMonth,
        periodStart,
        periodEnd,
        reviewDate,
        utilizationPct: util.utilizationPct,
        timesheetMissing: util.timesheetMissing,
        clientFeedback: dto.clientFeedback,
        engagementHealth: dto.engagementHealth,
        escalationNotes: dto.escalationNotes?.trim() || null,
        newPosition: dto.newPosition?.trim() || null,
        areaToExplore: dto.areaToExplore?.trim() || null,
        rampdown: dto.rampdown?.trim() || null,
        closure: dto.closure?.trim() || null,
        reviewerId: actorUserId,
        employeeNotes: {
          create: noteRows,
        },
      },
      include: reviewInclude,
    });
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CREATE',
      entityType: 'DeliveryReview',
      entityId: row.id,
      entityPublicId: row.publicId,
      after: this.serialize(row),
    });
    return this.serialize(row);
  }
}

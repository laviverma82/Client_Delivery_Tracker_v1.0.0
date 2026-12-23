import { ForbiddenException } from '@nestjs/common';
import {
  ClientOwnershipRole,
  EmployeeCategory,
  Prisma,
  Role,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from './decorators/current-user.decorator';

/**
 * null = ADMIN / FINANCE_OWNER (unscoped / all clients in org).
 * string[] = owned client IDs for Delivery/Account Owner (may be empty).
 */
export async function resolveOwnedClientIds(
  prisma: PrismaService,
  user: Pick<AuthUser, 'id' | 'role' | 'organizationId'>,
): Promise<string[] | null> {
  if (
    user.role === Role.ADMIN ||
    user.role === 'ADMIN' ||
    user.role === Role.FINANCE_OWNER ||
    user.role === 'FINANCE_OWNER'
  ) {
    return null;
  }
  const rows = await prisma.clientOwnership.findMany({
    where: {
      organizationId: user.organizationId,
      userId: user.id,
      client: { deletedAt: null },
    },
    select: { clientId: true },
  });
  return [...new Set(rows.map((r) => r.clientId))];
}

/**
 * ADMIN dashboard owner filters.
 * null = no owner filter applied.
 * string[] = client IDs (may be empty when intersection has no overlap).
 */
export async function resolveClientIdsForOwnerFilters(
  prisma: PrismaService,
  params: {
    organizationId: string;
    deliveryOwnerUserId?: string;
    accountOwnerUserId?: string;
  },
): Promise<string[] | null> {
  const deliveryOwnerUserId = params.deliveryOwnerUserId?.trim() || undefined;
  const accountOwnerUserId = params.accountOwnerUserId?.trim() || undefined;
  if (!deliveryOwnerUserId && !accountOwnerUserId) {
    return null;
  }

  async function clientIdsFor(
    userId: string,
    ownershipRole: ClientOwnershipRole,
  ): Promise<string[]> {
    const rows = await prisma.clientOwnership.findMany({
      where: {
        organizationId: params.organizationId,
        userId,
        ownershipRole,
        client: { deletedAt: null },
      },
      select: { clientId: true },
    });
    return [...new Set(rows.map((r) => r.clientId))];
  }

  if (deliveryOwnerUserId && accountOwnerUserId) {
    const [doIds, aoIds] = await Promise.all([
      clientIdsFor(deliveryOwnerUserId, ClientOwnershipRole.DELIVERY_OWNER),
      clientIdsFor(accountOwnerUserId, ClientOwnershipRole.ACCOUNT_OWNER),
    ]);
    const aoSet = new Set(aoIds);
    return doIds.filter((id) => aoSet.has(id));
  }
  if (deliveryOwnerUserId) {
    return clientIdsFor(
      deliveryOwnerUserId,
      ClientOwnershipRole.DELIVERY_OWNER,
    );
  }
  return clientIdsFor(
    accountOwnerUserId!,
    ClientOwnershipRole.ACCOUNT_OWNER,
  );
}

export function assertClientAccess(
  ownedClientIds: string[] | null,
  clientId: string,
  message = 'You do not have access to this client',
): void {
  if (ownedClientIds === null) return;
  if (!ownedClientIds.includes(clientId)) {
    throw new ForbiddenException(message);
  }
}

/** Restrict a direct clientId filter on Candidate/Client-style where. */
export function withClientIdScope(
  ownedClientIds: string[] | null,
  requestedClientId?: string,
): Prisma.StringFilter | string | undefined {
  if (ownedClientIds === null) {
    return requestedClientId || undefined;
  }
  if (ownedClientIds.length === 0) {
    // Match nothing
    return { in: [] };
  }
  if (requestedClientId) {
    if (!ownedClientIds.includes(requestedClientId)) {
      return { in: [] };
    }
    return requestedClientId;
  }
  return { in: ownedClientIds };
}

const NON_CLIENT_CATEGORIES: EmployeeCategory[] = [
  EmployeeCategory.NON_BILLABLE,
  EmployeeCategory.BENCH,
];

/**
 * Candidate list/detail scope.
 * null means the caller has no visible candidates.
 * ADMIN is unscoped (optional client filter only).
 * DELIVERY_OWNER sees owned-client placements plus non-client employees,
 * unless a specific client was requested.
 * ACCOUNT_OWNER sees owned-client placements only.
 */
export function candidateAccessWhere(
  role: Role | string,
  ownedClientIds: string[] | null,
  requestedClientId?: string,
): Prisma.CandidateWhereInput | null {
  if (ownedClientIds === null) {
    return requestedClientId ? { clientId: requestedClientId } : {};
  }
  const seesNonClient =
    (role === Role.DELIVERY_OWNER ||
      role === 'DELIVERY_OWNER' ||
      role === Role.ACCOUNT_OWNER ||
      role === 'ACCOUNT_OWNER') &&
    !requestedClientId;
  if (ownedClientIds.length === 0) {
    if (!seesNonClient) return null;
    return { category: { in: NON_CLIENT_CATEGORIES } };
  }
  const clientFilter = withClientIdScope(ownedClientIds, requestedClientId);
  if (requestedClientId || !seesNonClient) {
    return clientFilter ? { clientId: clientFilter } : { clientId: { in: [] } };
  }
  return {
    OR: [
      { clientId: clientFilter },
      { category: { in: NON_CLIENT_CATEGORIES } },
    ],
  };
}

export function canAccessCandidate(
  role: Role | string,
  ownedClientIds: string[] | null,
  candidate: { clientId: string | null; category: EmployeeCategory },
): boolean {
  if (ownedClientIds === null) return true;
  if (candidate.clientId && ownedClientIds.includes(candidate.clientId)) {
    return true;
  }
  return (
    (role === Role.DELIVERY_OWNER ||
      role === 'DELIVERY_OWNER' ||
      role === Role.ACCOUNT_OWNER ||
      role === 'ACCOUNT_OWNER') &&
    NON_CLIENT_CATEGORIES.includes(candidate.category)
  );
}

/** Restrict via candidate.clientId nested filter. */
export function withCandidateClientScope(
  ownedClientIds: string[] | null,
  requestedClientId?: string,
): Prisma.CandidateWhereInput | undefined {
  const clientId = withClientIdScope(ownedClientIds, requestedClientId);
  if (clientId === undefined) return undefined;
  return { clientId };
}

/** Scope candidates/clients by optional cost center filter (session filter). */
export function withCostCenterFilter(
  costCenter?: string | null,
): string | undefined {
  const trimmed = costCenter?.trim();
  if (!trimmed || trimmed.toUpperCase() === 'ALL') return undefined;
  return trimmed.toUpperCase();
}

/** Scope candidates by optional team filter (EMPLOYEE_TEAM lookup code). */
export function withTeamFilter(team?: string | null): string | undefined {
  const trimmed = team?.trim();
  if (!trimmed || trimmed.toUpperCase() === 'ALL') return undefined;
  return trimmed.toUpperCase();
}

export function emptyIfNoAccess(ownedClientIds: string[] | null): boolean {
  return ownedClientIds !== null && ownedClientIds.length === 0;
}

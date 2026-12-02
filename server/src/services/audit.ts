import { prisma } from '../db/prisma';

export interface AuditInput {
  actorId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}

/**
 * Append-only audit log writer.
 * No update or delete operations are ever exposed on AuditLog.
 */
export async function writeAuditLog(input: AuditInput) {
  return prisma.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      actorEmail: input.actorEmail ?? null,
      actorRole: input.actorRole ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      detailsJson: input.details ? JSON.stringify(input.details) : null,
      ipAddress: input.ipAddress ?? null,
    },
  });
}

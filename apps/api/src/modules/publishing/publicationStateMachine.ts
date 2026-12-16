import type { PublicationStatus } from "@linkedin-mcp/shared";
import { AppError } from "../../core/errors.js";

const ALLOWED_TRANSITIONS: Record<PublicationStatus, readonly PublicationStatus[]> = {
  VALIDATED: ["AWAITING_APPROVAL", "CANCELLED"],
  AWAITING_APPROVAL: ["APPROVED", "CANCELLED"],
  APPROVED: ["PUBLISHING", "CANCELLED"],
  PUBLISHING: ["PUBLISHED", "FAILED", "OUTCOME_UNKNOWN"],
  PUBLISHED: [],
  FAILED: [],
  OUTCOME_UNKNOWN: [],
  CANCELLED: [],
};

export function canTransitionPublication(from: PublicationStatus, to: PublicationStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertValidPublicationTransition(
  from: PublicationStatus,
  to: PublicationStatus,
): void {
  if (!canTransitionPublication(from, to)) {
    throw new AppError({
      statusCode: 409,
      code: "INVALID_STATE",
      message: `Illegal publication state transition from ${from} to ${to}`,
    });
  }
}

import type { ApiErrorCode } from '@/contracts/types';

export class DomainError extends Error {
  constructor(readonly code: ApiErrorCode, message: string) {
    super(message);
  }
}

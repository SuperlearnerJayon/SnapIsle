import type { ApiError } from '@/contracts/types';

export class DomainError extends Error {
  constructor(readonly code: ApiError['code'], message: string, readonly details?: ApiError['details']) {
    super(message);
  }
}

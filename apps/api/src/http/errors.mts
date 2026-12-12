import type { DatabaseError } from 'pg';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function isUniqueViolation(error: unknown, constraint: string): boolean {
  const databaseError = error as Partial<DatabaseError> | null;
  return databaseError?.code === '23505' && databaseError.constraint === constraint;
}

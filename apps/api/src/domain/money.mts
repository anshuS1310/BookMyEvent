import { ApiError } from '../http/errors.mjs';

const maxPriceMinor = 100_000_000;
const centTolerance = 0.000001;

/** Convert a public decimal amount to integer minor units without float multiplication in business logic. */
export function parsePriceMinor(value: unknown, field = 'ticketPrice'): number {
  let minor: number;
  if (typeof value === 'string') {
    if (!/^\d+(?:\.\d{1,2})?$/.test(value)) {
      throw new ApiError(400, 'VALIDATION_ERROR', `${field} must have at most two decimal places.`);
    }
    const [whole, fraction = ''] = value.split('.');
    minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  } else if (typeof value === 'number' && Number.isFinite(value)) {
    const scaled = value * 100;
    minor = Math.round(scaled);
    if (Math.abs(scaled - minor) > centTolerance) {
      throw new ApiError(400, 'VALIDATION_ERROR', `${field} must have at most two decimal places.`);
    }
  } else {
    throw new ApiError(400, 'VALIDATION_ERROR', `${field} must be a decimal amount.`);
  }

  if (!Number.isSafeInteger(minor) || minor < 0 || minor > maxPriceMinor) {
    throw new ApiError(400, 'VALIDATION_ERROR', `${field} must be between 0 and 1000000.00.`);
  }
  return minor;
}

export function parseDatabaseMinor(value: string): number {
  const minor = Number(value);
  if (!Number.isSafeInteger(minor) || minor < 0) {
    throw new Error('Database amount is outside the safe integer range');
  }
  return minor;
}

export function decimalAmount(minor: number): number {
  if (!Number.isSafeInteger(minor) || minor < 0) {
    throw new Error('Invalid minor-unit amount');
  }
  return Number((minor / 100).toFixed(2));
}

import { ApiError } from '../http/errors.mjs';

const bareDate = /^\d{4}-\d{2}-\d{2}$/;
const dateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/i;

export function parseApiDateTime(value: string, field = 'dateTime'): string {
  if (!dateTime.test(value)) {
    throw new ApiError(400, 'VALIDATION_ERROR', `${field} must be an ISO date-time.`);
  }
  const calendarDay = value.slice(0, 10);
  const dayCheck = new Date(`${calendarDay}T00:00:00.000Z`);
  if (Number.isNaN(dayCheck.getTime()) || dayCheck.toISOString().slice(0, 10) !== calendarDay) {
    throw new ApiError(400, 'VALIDATION_ERROR', `${field} is not a real date-time.`);
  }
  const withZone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}Z`;
  const parsed = new Date(withZone);
  if (Number.isNaN(parsed.getTime())) {
    throw new ApiError(400, 'VALIDATION_ERROR', `${field} is not a real date-time.`);
  }
  return parsed.toISOString();
}

export function parseSearchBoundary(value: string, field: 'from' | 'to'): { time: string; exclusive: boolean } {
  if (bareDate.test(value)) {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      throw new ApiError(400, 'VALIDATION_ERROR', `${field} is not a real date.`);
    }
    if (field === 'to') {
      date.setUTCDate(date.getUTCDate() + 1);
      return { time: date.toISOString(), exclusive: true };
    }
    return { time: date.toISOString(), exclusive: false };
  }
  return { time: parseApiDateTime(value, field), exclusive: false };
}

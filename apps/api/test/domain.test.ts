import { describe, expect, it } from 'vitest';
import { decimalAmount, parseDatabaseMinor, parsePriceMinor } from '../src/domain/money.mjs';
import { parseApiDateTime, parseSearchBoundary } from '../src/domain/time.mjs';

describe('price parsing', () => {
  it.each([
    [19.99, 1999],
    [0.07, 7],
    ['499.99', 49999],
    [0, 0],
    [1_000_000, 100_000_000],
  ])('converts %s to exact minor units', (input, expected) => {
    expect(parsePriceMinor(input)).toBe(expected);
  });

  it.each([1.005, '1.005', -1, 'abc', 1_000_000.01, Number.POSITIVE_INFINITY])('rejects invalid price %s', (input) => {
    expect(() => parsePriceMinor(input)).toThrow();
  });

  it('rejects unsafe stored values and converts valid minor amounts', () => {
    expect(parseDatabaseMinor('1999')).toBe(1999);
    expect(decimalAmount(1999)).toBe(19.99);
    expect(() => parseDatabaseMinor('9007199254740992')).toThrow();
    expect(() => decimalAmount(-1)).toThrow();
  });
});

describe('date boundaries', () => {
  it('interprets an offsetless date-time as UTC', () => {
    expect(parseApiDateTime('2027-12-31T18:00:00')).toBe('2027-12-31T18:00:00.000Z');
  });

  it('includes the entire bare to date using an exclusive next-day bound', () => {
    expect(parseSearchBoundary('2027-12-31', 'to')).toEqual({ time: '2028-01-01T00:00:00.000Z', exclusive: true });
  });

  it('rejects an impossible calendar date', () => {
    expect(() => parseSearchBoundary('2027-02-30', 'from')).toThrow();
    expect(() => parseApiDateTime('2027-02-30T10:00:00Z')).toThrow();
    expect(() => parseApiDateTime('not-a-date')).toThrow();
    expect(() => parseApiDateTime('2027-01-01T25:00:00Z')).toThrow();
    expect(() => parseSearchBoundary('2027-02-30', 'to')).toThrow();
  });

  it('parses explicit offsets and lower date bounds', () => {
    expect(parseApiDateTime('2027-12-31T18:00:00+05:30')).toBe('2027-12-31T12:30:00.000Z');
    expect(parseSearchBoundary('2027-12-31', 'from')).toEqual({ time: '2027-12-31T00:00:00.000Z', exclusive: false });
    expect(parseSearchBoundary('2027-12-31T18:00:00Z', 'to')).toEqual({ time: '2027-12-31T18:00:00.000Z', exclusive: false });
  });
});

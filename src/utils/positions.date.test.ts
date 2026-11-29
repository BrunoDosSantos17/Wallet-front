import { describe, expect, it } from 'vitest';
import { formatPositionDateTime } from './positions';

describe('formatPositionDateTime — partes locais sem fuso', () => {
  it.each([
    ['2026-11-17T15:30:45', '17/11/2026 15:30'],
    ['2026-01-02T00:00:00', '02/01/2026 00:00'],
    ['2026-12-31T23:59:59.123456789', '31/12/2026 23:59'],
    ['2024-02-29T09:05', '29/02/2024 09:05'],
    ['2000-02-29T12:00:00', '29/02/2000 12:00'],
  ])('formata %s sem segundos nem AM/PM', (input, expected) => {
    expect(formatPositionDateTime(input)).toBe(expected);
  });

  it.each([
    null,
    undefined,
    '',
    'inválido',
    '2026-11-17',
    '2026-11-17T15:30:00Z',
    '2026-11-17T15:30:00-03:00',
    '2026-11-17 15:30:00',
    '0000-01-01T00:00',
    '2026-00-01T00:00',
    '2026-13-01T00:00',
    '2026-01-00T00:00',
    '2026-04-31T00:00',
    '2026-02-29T00:00',
    '1900-02-29T00:00',
    '2026-01-01T24:00',
    '2026-01-01T23:60',
    '2026-01-01T23:59:60',
    '2026-01-01T23:59:00.1234567890',
  ])('indisponível para %s, sem NaN', input => {
    expect(formatPositionDateTime(input)).toBe('Indisponível');
  });
});

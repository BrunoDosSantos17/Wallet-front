import { describe, expect, it } from 'vitest';
import { dateMask, decimalEdit, positiveDecimal, validDate, unitPriceDecimal, unitPriceDisplay } from './inputs';

describe('Numeric edits preserve intent', () => {
  it.each(['100.000000', '100000.009', '100.000,009'])('rejeita ambiguidade/terceira casa integralmente: %s', value => {
    expect(unitPriceDecimal(value)).toBeNull();
    expect(unitPriceDisplay(value)).toBe(value);
  });
  it.each(['1000,00', '100000,00', '100.000', '38.12', '9007199254740993,12'])('formatação repetida é idempotente: %s', value => {
    const decimal = unitPriceDecimal(value);
    const display = unitPriceDisplay(value);
    expect(unitPriceDisplay(display)).toBe(display);
    expect(unitPriceDisplay(unitPriceDisplay(display))).toBe(display);
    expect(unitPriceDecimal(display)).toBe(decimal?.includes('.') ? decimal : `${decimal}.00`);
  });
  it.each([
    ['1000,00', '1000.00', '1.000,00'],
    ['1.000,00', '1000.00', '1.000,00'],
    ['100000,00', '100000.00', '100.000,00'],
    ['100.000', '100000', '100.000,00'],
    ['38.12', '38.12', '38,12'],
    ['1000', '1000', '1.000,00'],
    ['9007199254740993,12', '9007199254740993.12', '9.007.199.254.740.993,12'],
    ['', '', ''], ['0', '0', '0'], ['1,', '1.', '1,'],
  ])('normaliza preço %s sem Number nem arredondamento', (input, decimal, display) => {
    expect(unitPriceDecimal(input)).toBe(decimal);
    expect(unitPriceDisplay(input)).toBe(display);
  });
  it.each(['-10', '+10', '1e3', 'Infinity', 'abc', '1.23,45', '1,000.00', '1000,001', '1.000,001', '1 000'])('rejeita preço inteiro inválido %s', value => {
    expect(unitPriceDecimal(value)).toBeNull();
    expect(unitPriceDisplay(value)).toBe(value);
  });
  it.each(['', '0', '0,', ',5', '.5', '12.50', '0,123456789012'])('allows fraction edit %s', value => expect(decimalEdit(value)).toBe(true));
  it.each(['-1', '+1', '1e3', 'Infinity', '12a', '1.2.3', '1,2.3', '1 000', '12/3'])('rejects entire invalid edit %s', value => expect(decimalEdit(value)).toBe(false));
  it('limits monetary edits to two places without rounding', () => {
    expect(decimalEdit('1.23',2)).toBe(true);
    expect(decimalEdit('1.234',2)).toBe(false);
    expect(decimalEdit('0,001',2)).toBe(false);
    expect(positiveDecimal('0')).toBe(false);
    expect(positiveDecimal('0.001')).toBe(true);
  });
  it('masks only date digits and preserves partial edits', () => {
    expect(dateMask('29022024')).toBe('29/02/2024');
    expect(dateMask('29/02/2024')).toBe('29/02/2024');
    expect(dateMask('290')).toBe('29/0');
    expect(dateMask('')).toBe('');
    expect(dateMask('2026-11-24')).toBeNull();
    expect(dateMask('123456789')).toBeNull();
  });
  it.each(['29/02/2023','31/04/2026','00/01/2026','01/13/2026','01/01/0000','1/1/2026'])('rejects impossible/incomplete %s', value => expect(validDate(value)).toBe(false));
  it.each(['29/02/2024','29/02/2000','28/02/1900','31/12/2026'])('accepts real calendar %s', value => expect(validDate(value)).toBe(true));
});

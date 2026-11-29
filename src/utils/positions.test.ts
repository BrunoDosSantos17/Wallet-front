import { describe, expect, it } from 'vitest';
import {
  assetClassName,
  formatPositionValue,
  formatPositionMoney,
} from './positions';

describe('apresentação de posições', () => {
  it.each(['STOCK', 'FII', 'FIXED_INCOME'])(
    'formata %s em duas casas e trata valores inválidos',
    tipo => {
      for (const value of [null, undefined, NaN, Infinity, -Infinity])
        expect(formatPositionMoney(value, tipo)).toBe('Indisponível');
      expect(formatPositionMoney(0, tipo)).toMatch(/^R\$\s0,00$/);
      expect(formatPositionMoney(-1.234, tipo)).toMatch(/^-R\$\s1,23$/);
      expect(formatPositionMoney(1234.5678, tipo)).toMatch(/^R\$\s1\.234,57$/);
    },
  );
  it.each(['STOCK_ABROAD', 'ETF', 'BDR', 'OUTROS', 'NOVO'])(
    'não assume BRL ou converte %s',
    tipo => {
      expect(formatPositionMoney(1.2345678, tipo)).toBe('1,2345678');
      expect(formatPositionMoney(null, tipo)).toBe('Indisponível');
    },
  );
  it('não confunde zero/fracionário com ausência', () => {
    expect(formatPositionValue(0)).toBe('0');
    expect(formatPositionValue(0.123456789012)).toBe('0,123456789012');
    for (const value of [null, undefined, NaN, Infinity])
      expect(formatPositionValue(value)).toBe('Indisponível');
  });
  it('traduz somente rótulos, sem reclassificar IDs abertos', () => {
    expect(assetClassName('STOCK')).toBe('Ações');
    expect(assetClassName('OUTROS')).toBe('Outros');
    expect(assetClassName('NOVO_TIPO')).toBe('NOVO_TIPO');
  });
});

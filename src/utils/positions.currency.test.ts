import { expect, it } from 'vitest';
import { formatPositionMoney } from './positions';

it('explicit cost currency overrides class defaults; unknown legacy is never labeled BRL', () => {
  expect(formatPositionMoney(10.25,'STOCK','USD')).toBe((10.25).toLocaleString('pt-BR',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}));
  expect(formatPositionMoney(10.25,'STOCK',null)).toBe('10,25');
  expect(formatPositionMoney(10.25,'STOCK','USD')).not.toContain('R$');
});

export const UNIT_PRICE_LIMIT_MESSAGE = 'Preço unitário deve ser no máximo 1.000.000,00.';

// Compare canonical decimal tokens exactly, without floating-point conversion.
export function exceedsUnitPriceLimit(decimal: string): boolean {
  const [integer, fraction = ''] = decimal.split('.');
  return integer.length > 7 || (integer.length === 7 &&
    (integer > '1000000' || (integer === '1000000' && /[1-9]/.test(fraction))));
}

import { describe, expect, it } from 'vitest';
import { exceedsUnitPriceLimit } from './transactionPrice';

describe('Original manual unit price ceiling (canonical tokens)', () => {
  it.each(['0', '0.01', '999999.99', '1000000', '1000000.00'])('accepts %s inclusively', value => {
    expect(exceedsUnitPriceLimit(value)).toBe(false);
  });
  it.each(['1000000.01', '1000001', '9999999.99', '10000000', '9007199254740993.12'])('rejects %s exactly', value => {
    expect(exceedsUnitPriceLimit(value)).toBe(true);
  });
});

// Reject the whole edit rather than silently dropping signs, digits or decimals.
// Price accepts BR grouping; a lone dot with <=2 fractional digits remains
// compatible with the previous decimal input. Three digits after a dot are BR grouping.
export function unitPriceDecimal(value: string): string | null {
  if (/^\d{1,3}(\.\d{3})+(,\d{0,2})?$/.test(value))
    return value.replaceAll('.', '').replace(',', '.');
  if (/^\d*([.,]\d{0,2})?$/.test(value)) return value.replace(',', '.');
  return null;
}

export function unitPriceDisplay(value: string): string {
  const decimal = unitPriceDecimal(value);
  if (!decimal || !positiveDecimal(decimal)) return value;
  const [integer, fraction = ''] = decimal.split('.');
  return integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + fraction.padEnd(2, '0');
}

export function decimalEdit(value: string, scale?: number) {
  return /^\d*([.,]\d*)?$/.test(value) &&
    (scale === undefined || (value.split(/[.,]/)[1]?.length ?? 0) <= scale);
}

export function positiveDecimal(value: string) {
  return /^(0|[1-9]\d*)(\.\d+)?$/.test(value) && /[1-9]/.test(value);
}

export function dateMask(value: string): string | null {
  if (!/^[\d/]*$/.test(value)) return null;
  const digits = value.replaceAll('/', '');
  if (digits.length > 8) return null;
  return digits.slice(0, 2) + (digits.length > 2 ? '/' + digits.slice(2, 4) : '') +
    (digits.length > 4 ? '/' + digits.slice(4) : '');
}

export function validDate(value: string) {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return false;
  const [day, month, year] = value.split('/').map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1];
}

export function isHistoryDate(value: string): boolean {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) return false;
  const [, year, month, day] = parts;
  const y = Number(year),
    m = Number(month),
    d = Number(day);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return y > 0 && m > 0 && m <= 12 && d > 0 && d <= days[m - 1];
}

export function formatHistoryDate(value: string | null) {
  return value && isHistoryDate(value)
    ? value.split('-').reverse().join('/')
    : 'Indisponível';
}

export function historyFilterDate(value: string) {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return null;
  const iso = value.split('/').reverse().join('-');
  return isHistoryDate(iso) ? iso : null;
}

// Formatting only: do not sum page values or convert currencies in the browser.
export function formatHistoryMoney(
  value: number | null | undefined,
  currency: string | null | undefined,
) {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !['BRL', 'USD'].includes(currency ?? '')
  )
    return 'Indisponível';
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: currency!,
    minimumFractionDigits: 2,
    maximumFractionDigits: 8,
  });
}

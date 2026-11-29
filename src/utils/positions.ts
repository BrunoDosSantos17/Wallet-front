const classNames: Record<string, string> = {
  STOCK: 'Ações',
  STOCK_ABROAD: 'Ações no exterior',
  FII: 'Fundos imobiliários',
  ETF: 'ETFs',
  BDR: 'BDRs',
  FIXED_INCOME: 'Renda fixa',
  OUTROS: 'Outros',
};

export function assetClassName(assetType: string) {
  return classNames[assetType] ?? assetType;
}

// The DTO is LocalDateTime, not an instant. Validate and display its local parts
// without applying the browser's timezone or inventing one.
export function formatPositionDateTime(value: string | null | undefined) {
  const parts =
    typeof value === 'string'
      ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?$/.exec(
          value,
        )
      : null;
  if (!parts) return 'Indisponível';
  const [, year, month, day, hour, minute, second] = parts;
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (
    y < 1 ||
    m < 1 ||
    m > 12 ||
    d < 1 ||
    d > days[m - 1] ||
    Number(hour) > 23 ||
    Number(minute) > 59 ||
    Number(second ?? 0) > 59
  )
    return 'Indisponível';
  return `${day}/${month}/${year} ${hour}:${minute}`;
}

// Display only. Canonical costs/market values always come from the API.
export function formatPositionValue(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString('pt-BR', { maximumFractionDigits: 12 })
    : 'Indisponível';
}

// Currency explicitly approved for these classes only; no FX conversion.
export function formatPositionMoney(
  value: number | null | undefined,
  assetType: string,
  currency?: string | null,
) {
  if (typeof value !== 'number' || !Number.isFinite(value))
    return 'Indisponível';
  const code = currency === undefined ? (['STOCK', 'FII', 'FIXED_INCOME'].includes(assetType) ? 'BRL' : null) : currency;
  return code === 'BRL' || code === 'USD'
    ? value.toLocaleString('pt-BR', {
        style: 'currency',
        currency: code,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    : formatPositionValue(value);
}

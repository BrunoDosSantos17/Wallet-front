import type { HistoryPage, HistoryTransaction } from '../types/history';

export const historyTransaction: HistoryTransaction = {
  id: 42,
  ticker: 'PETR4',
  type: 'BUY',
  nameWallet: 'Reserva',
  nameAsset: 'Petrobras',
  quantity: 1.123456789012,
  price: 199.3676,
  date: '2026-12-01',
  transactionDate: '2026-10-30',
  currency: 'BRL',
  originalCurrency: 'USD',
  originalPrice: 38.12,
  exchangeRate: '5.2300000000000000001',
};

export function historyPage(
  content = [historyTransaction],
  number = 0,
  size = 20,
  totalElements = content.length,
): HistoryPage {
  return {
    content,
    page: {
      number,
      size,
      totalElements,
      totalPages: Math.ceil(totalElements / size),
    },
  };
}

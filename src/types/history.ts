import type { TransactionType } from './portfolio';

// H1 / TransactionResponse. Null dates/currencies retain legacy uncertainty.
export interface HistoryTransaction {
  id: number;
  ticker: string;
  type: TransactionType;
  nameWallet: string | null;
  nameAsset: string | null;
  quantity: number | null;
  price: number | null;
  date: string | null;
  transactionDate: string | null;
  currency?: string | null;
  originalCurrency?: string | null;
  originalPrice?: number | null;
  exchangeRate?: string | null;
}

export interface HistoryQuery {
  page?: number;
  size?: number;
  ticker?: string;
  type?: TransactionType;
  from?: string;
  to?: string;
}

export interface HistoryPage {
  content: HistoryTransaction[];
  page: {
    number: number;
    size: number;
    totalElements: number;
    totalPages: number;
  };
}

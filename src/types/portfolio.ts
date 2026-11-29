export type AssetClass = string;

export type TransactionType = 'BUY' | 'SELL';

export interface CreateTransactionRequest {
  walletId: number;
  ticker: string;
  type: TransactionType;
  assetType: string;
  currency: string;
  conversion?: {
    mode: 'CURRENT' | 'MANUAL';
    rate?: string;
    positionVersion: number;
    operationKey: string;
  };
  // Decimal text is transported as a JSON number without a Number round-trip.
  quantity: string;
  price: string;
  date: string;
}

export interface CreateTransactionResponse {
  nameWallet: string;
  nameAsset: string;
  quantity: number;
  price: number;
  date: string;
  // I2 extensions are not deployed in every backend checkout.
  id?: number;
  type?: TransactionType;
  ticker?: string;
  transactionDate?: string;
  currency?: string | null;
  originalCurrency?: string | null;
  originalPrice?: number | null;
  exchangeRate?: string | null;
}

export interface TransactionOptions {
  assetTypes: Array<{ code: string; label: string }>;
  currencies: Array<{ code: string; label: string }>;
}

export interface Allocation {
  id: AssetClass;
  name: string;
  amount: number;
  percentage: number;
  assetCount: number | null;
  color: string;
}

export interface WalletDistribution {
  nomeAtivo: string;
  percentual: string;
  valor: string;
  quantidade: string;
  quantidadeAtivos: number;
}

export interface WalletAsset {
  currency?: string | null;
  quoteCurrency?: string | null;
  tipo: string;
  ticker: string;
  assetName: string;
  quantity: number;
  averagePrice: number;
  totalCost: number;
  currentPrice: number | null;
  marketValue: number | null;
  lastPriceUpdate: string | null;
}

export interface WalletBasicInfo {
  // The current backend may also return zero for missing data; zero is not proof
  // of completeness. Null/absent values must never be formatted as money.
  patrimonioTotal: number | null;
  rendaMensalEst: number | null;
  ativosCarteira: number;
  distribuicao: WalletDistribution[];
  avisos?: string[];
  ativos?: WalletAsset[];
}

export interface ImportErrorDetail {
  rowNumber: number;
  message: string;
}

export interface ImportResponse {
  totalRows: number;
  successCount: number;
  errorCount: number;
  errors: ImportErrorDetail[];
}

export interface WalletResponse {
  id: number;
  name: string;
}

export interface CurrencyQuote {
  bid: number;
  code: string;
  codein: string;
  name: string;
}

export interface Transaction {
  id: string;
  date: string;
  description: string;
  amount: number;
}

export interface SummaryMetric {
  label: string;
  value: string;
  detail: string;
  tone: 'positive' | 'warning' | 'info';
}

export interface PortfolioAsset {
  id: string;
  ticker: string;
  badgeLabel: string;
  name: string;
  category: string;
  amount: number;
  percentage: number;
  color: string;
}

export interface PortfolioOverview {
  totalAmount: number;
  annualChange: string;
  assetClassCount: number;
  assetClassHint: string;
  dollarQuote: number;
  assets: PortfolioAsset[];
}

export interface EquityPosition {
  ticker: string;
  name: string;
  unitPrice: number;
  totalAmount: number;
}

export interface EquitiesOverview {
  totalAmount: number;
  positions: EquityPosition[];
}

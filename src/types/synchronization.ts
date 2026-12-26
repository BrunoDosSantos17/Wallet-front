import type { WalletBasicInfo } from './portfolio';

export interface WalletPriceRefreshResponse {
  summary: WalletBasicInfo;
  failedTickers: string[];
}

export interface WalletPriceRefreshResult {
  status: 200 | 502 | 504;
  response: WalletPriceRefreshResponse;
}

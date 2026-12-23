import type {
  CreateTransactionRequest,
  CreateTransactionResponse,
  CurrencyQuote,
  ImportResponse,
  WalletAsset,
  WalletBasicInfo,
  WalletResponse,
  TransactionOptions,
} from '../types/portfolio';
import { AssetPriceSchedulerAction } from '../types/scheduler';
import type { AssetPriceSchedulerState } from '../types/scheduler';
import type { WalletPriceRefreshResult } from '../types/synchronization';
import { exceedsUnitPriceLimit, UNIT_PRICE_LIMIT_MESSAGE } from '../utils/transactionPrice';
import type { HistoryPage, HistoryQuery, HistoryTransaction } from '../types/history';
import { isHistoryDate } from '../utils/history';

export async function getTransactionHistory(
  walletId: number,
  query: HistoryQuery = {},
  signal?: AbortSignal,
): Promise<HistoryPage> {
  const page = query.page ?? 0, size = query.size ?? 20;
  if (!Number.isSafeInteger(walletId) || walletId < 1 ||
      !Number.isSafeInteger(page) || page < 0 || !Number.isInteger(size) || size < 1 || size > 100 ||
      page * size > 2147483647)
    throw new Error('Página inválida ou tamanho fora do intervalo de 1 a 100.');
  if ((query.type !== undefined && query.type !== 'BUY' && query.type !== 'SELL') ||
      [query.from, query.to].some(value => value !== undefined && !isHistoryDate(value)) ||
      (query.from && query.to && query.from > query.to))
    throw new Error('Confira o tipo e o intervalo de datas.');
  const params = new URLSearchParams({ page: String(page), size: String(size) });
  if (query.ticker !== undefined) {
    const ticker = query.ticker.trim().toUpperCase();
    if (!ticker) throw new Error('Ticker inválido.');
    params.set('ticker', ticker);
  }
  for (const field of ['type', 'from', 'to'] as const)
    if (query[field]) params.set(field, query[field]);
  const response = await fetch(`${API_BASE_URL}/wallet/${walletId}/transactions?${params}`, { signal }).catch(() => {
    throw new Error('Não foi possível atualizar o histórico. Tente novamente.');
  });
  if (!response.ok)
    throw new Error(response.status === 404 ? 'Carteira não encontrada. Histórico indisponível.' :
      response.status === 400 ? 'Filtros de histórico inválidos. Confira os campos.' :
      'Não foi possível atualizar o histórico. Tente novamente.');
  const data = await response.json().catch(() => { throw new Error('Resposta de histórico inválida.'); });
  const meta = data?.page;
  const integer = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
  const nullableNumber = (v: unknown) => v == null || (typeof v === 'number' && Number.isFinite(v));
  const nullableText = (v: unknown) => v == null || typeof v === 'string';
  const validItem = (item: HistoryTransaction) => item && Number.isSafeInteger(item.id) && item.id > 0 &&
    typeof item.ticker === 'string' && item.ticker.trim() &&
    (item.type === 'BUY' || item.type === 'SELL') &&
    [item.nameWallet, item.nameAsset].every(nullableText) &&
    [item.quantity, item.price, item.originalPrice].every(nullableNumber) &&
    [item.date, item.transactionDate, item.currency, item.originalCurrency, item.exchangeRate].every(nullableText);
  if (!meta || meta.number !== page || meta.size !== size ||
      !integer(meta.totalElements) || !integer(meta.totalPages) ||
      meta.totalPages !== Math.ceil(meta.totalElements / size) ||
      !Array.isArray(data.content) || data.content.length > size ||
      data.content.length > Math.max(0, meta.totalElements - page * size) || !data.content.every(validItem) ||
      new Set(data.content.map((item: HistoryTransaction) => item.id)).size !== data.content.length ||
      (page >= meta.totalPages && data.content.length !== 0))
    throw new Error('Resposta de histórico inválida.');
  return data as HistoryPage;
}

const API_BASE_URL = '/api';

export async function parseErrorResponse(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  return errorMessage(response.status, body);
}

function errorMessage(status: number, body: unknown): string {
    if (
      body &&
      typeof body === 'object' &&
      'message' in body &&
      typeof body.message === 'string' &&
      body.message.trim()
    ) {
      return body.message;
    }
  // Validation/proxy errors do not always use the custom JSON envelope.
  switch (status) {
    case 400:
      return 'Dados inválidos. Confira os campos e a data da operação.';
    case 404:
      return 'Ativo ou carteira não encontrado.';
    case 409:
      return 'Operação em conflito. Confira o saldo e recarregue a carteira.';
    default:
      return 'Não foi possível confirmar a operação. Confira a carteira antes de reenviar.';
  }
}

export async function createTransaction(
  request: CreateTransactionRequest,
): Promise<CreateTransactionResponse> {
  // Validate raw numeric tokens before inserting them into JSON. This preserves
  // the entered decimal precision; BigDecimal normalization belongs to the API.
  const decimal = /^(0|[1-9]\d*)(\.\d+)?$/;
  if (
    ![request.quantity, request.price].every(
      value => decimal.test(value) && /[1-9]/.test(value),
    )
  ) {
    throw new Error('Quantidade e preço devem ser decimais maiores que zero.');
  }
  if ((request.price.split('.')[1]?.length ?? 0) > 2)
    throw new Error('Preço manual deve ter no máximo duas casas decimais.');
  if (exceedsUnitPriceLimit(request.price))
    throw new Error(UNIT_PRICE_LIMIT_MESSAGE);
  const { quantity, price, conversion, ...fields } = request;
  let conversionJson = '';
  if (conversion) {
    const { rate, ...context } = conversion;
    if (conversion.mode === 'MANUAL' && (!rate || !decimal.test(rate) || !/[1-9]/.test(rate) || (rate.split('.')[1]?.length ?? 0) > 2))
      throw new Error('Cotação manual deve ser positiva e ter no máximo duas casas decimais.');
    conversionJson = `,"conversion":${JSON.stringify(context).slice(0, -1)}${conversion.mode === 'MANUAL' ? `,"rate":${rate}` : ''}}`;
  }
  const body = `${JSON.stringify(fields).slice(0, -1)},"quantity":${quantity},"price":${price}${conversionJson}}`;
  const response = await fetch(`${API_BASE_URL}/transactions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  }).catch(() => {
    throw new Error(
      'Não foi possível confirmar a operação. Confira a carteira antes de reenviar.',
    );
  });
  if (!response.ok) {
    const details = await response.json().catch(() => null);
    if (response.status === 409 && details?.code === 'CONVERSION_REQUIRED' &&
      Number.isSafeInteger(details.positionVersion) && typeof details.operationKey === 'string')
      throw new ConversionRequiredError(details.message, details.positionVersion, details.operationKey);
    throw new Error(errorMessage(response.status, details));
  }
  return response.json().catch(() => {
    throw new Error(
      'Resposta de confirmação inválida. Confira a carteira antes de reenviar.',
    );
  }) as Promise<CreateTransactionResponse>;
}

export class ConversionRequiredError extends Error {
  readonly positionVersion: number;
  readonly operationKey: string;
  constructor(message: string, positionVersion: number, operationKey: string) {
    super(message);
    this.positionVersion = positionVersion;
    this.operationKey = operationKey;
  }
}

export async function getTransactionOptions(signal?: AbortSignal): Promise<TransactionOptions> {
  const response = await fetch(`${API_BASE_URL}/transactions/options`, { signal });
  if (!response.ok) throw new Error('Não foi possível carregar as opções da operação.');
  const data = await response.json();
  const valid = (items: unknown): boolean => Array.isArray(items) && items.length > 0 && items.every(item =>
    item && typeof item.code === 'string' && item.code && typeof item.label === 'string' && item.label);
  if (!valid(data.assetTypes) || !valid(data.currencies)) throw new Error('Catálogo de operações inválido.');
  return data;
}

export async function getTransactionExchangeRate(signal?: AbortSignal): Promise<string> {
  const response = await fetch(`${API_BASE_URL}/transactions/exchange-rate`, { signal });
  if (!response.ok) throw new Error(await parseErrorResponse(response));
  const data = await response.json();
  if (typeof data.rate !== 'string' || !/^(0|[1-9]\d*)(\.\d+)?$/.test(data.rate) || !/[1-9]/.test(data.rate))
    throw new Error('Cotação USD/BRL inválida.');
  return data.rate;
}

export async function getCurrencyQuote(
  pair: string,
  signal?: AbortSignal,
): Promise<CurrencyQuote> {
  const response = await fetch(`${API_BASE_URL}/currencies/${pair}`, {
    signal,
  });

  if (!response.ok) {
    throw new Error('Não foi possível carregar a cotação da moeda.');
  }

  return response.json() as Promise<CurrencyQuote>;
}

export async function getWalletBasicInfo(
  walletId: number,
  signal?: AbortSignal,
): Promise<WalletBasicInfo> {
  const response = await fetch(
    `${API_BASE_URL}/wallet/infoBasica/${walletId}`,
    { signal },
  );

  if (!response.ok) {
    throw new Error('Não foi possível carregar as informações da carteira.');
  }

  return response.json() as Promise<WalletBasicInfo>;
}

export async function refreshWalletBasicInfo(
  walletId: number,
): Promise<WalletPriceRefreshResult> {
  const response = await fetch(
    `${API_BASE_URL}/wallet/${walletId}/price-refresh`,
    { method: 'POST' },
  );
  if (response.status !== 200 && response.status !== 502 && response.status !== 504) {
    throw new Error(response.status === 404 ? 'Carteira não encontrada.' :
      'Não foi possível confirmar a sincronização. Confira os dados antes de tentar novamente.');
  }
  const data = await response.json().catch(() => null);
  const summary = data?.summary;
  const nullableNumber = (value: unknown) => value === null || (typeof value === 'number' && Number.isFinite(value));
  if (!summary || !nullableNumber(summary.patrimonioTotal) || !nullableNumber(summary.rendaMensalEst) ||
      !Number.isSafeInteger(summary.ativosCarteira) || summary.ativosCarteira < 0 ||
      !Array.isArray(summary.distribuicao) || !summary.distribuicao.every((item: WalletBasicInfo['distribuicao'][number]) =>
        item && ['nomeAtivo', 'percentual', 'valor', 'quantidade'].every(key => typeof item[key as keyof typeof item] === 'string') &&
        Number.isSafeInteger(item.quantidadeAtivos) && item.quantidadeAtivos >= 0) ||
      !Array.isArray(summary.avisos) || !summary.avisos.every((item: unknown) => typeof item === 'string') ||
      !Array.isArray(data.failedTickers) || !data.failedTickers.every((item: unknown) => typeof item === 'string' && item.trim()) ||
      new Set(data.failedTickers).size !== data.failedTickers.length ||
      (response.status !== 200 && data.failedTickers.length === 0))
    throw new Error('Resposta de sincronização inválida. Confira os dados antes de tentar novamente.');
  return { status: response.status, response: data };
}

export async function getAssetPriceScheduler(signal?: AbortSignal): Promise<AssetPriceSchedulerState> {
  const response = await fetch(`${API_BASE_URL}/wallet/scheduler/asset-price`, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Não foi possível consultar a atualização automática.');
  const data = await response.json();
  if (typeof data?.enabled !== 'boolean') throw new Error('Estado da atualização automática inválido.');
  return { enabled: data.enabled };
}

export async function setAssetPriceScheduler(
  action: AssetPriceSchedulerAction,
): Promise<string> {
  const response = await fetch(
    `${API_BASE_URL}/wallet/scheduler/asset-price/${action}`,
    { method: 'POST' },
  );

  if (!response.ok) {
    throw new Error('Não foi possível alterar a sincronização automática.');
  }
  return response.text();
}

interface WalletDetailsResponse {
  assetPositions: Array<
    Omit<WalletAsset, 'tipo'> & {
      assetType: string | null;
    }
  >;
}

export async function getWalletAssets(
  walletId: number,
  signal?: AbortSignal,
): Promise<WalletAsset[]> {
  const response = await fetch(`${API_BASE_URL}/wallet/${walletId}`, {
    signal,
  });

  if (!response.ok) {
    throw new Error('Não foi possível carregar os ativos da carteira.');
  }

  const wallet = (await response.json()) as WalletDetailsResponse;

  return wallet.assetPositions.map(({ assetType, ...position }) => ({
    ...position,
    tipo: assetType ?? 'OUTROS',
  }));
}

export async function importWalletTransactions(
  walletId: number,
  file: File,
): Promise<ImportResponse> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch(`${API_BASE_URL}/wallet/${walletId}/import`, {
    body: formData,
    method: 'POST',
  });

  if (!response.ok) {
    throw new Error('Não foi possível importar o arquivo.');
  }

  return response.json() as Promise<ImportResponse>;
}

export async function createWallet(name: string): Promise<WalletResponse> {
  const response = await fetch(`${API_BASE_URL}/wallet`, {
    body: JSON.stringify({ name }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  });

  if (!response.ok) {
    throw new Error('Não foi possível criar a carteira.');
  }

  return response.json() as Promise<WalletResponse>;
}

export async function getWallets(
  signal?: AbortSignal,
): Promise<WalletResponse[]> {
  // /wallet/all returns names only; selection and imports require real IDs.
  const response = await fetch(`${API_BASE_URL}/wallet`, { signal });

  if (!response.ok) {
    throw new Error('Não foi possível carregar as carteiras.');
  }

  return response.json() as Promise<WalletResponse[]>;
}

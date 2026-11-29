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
import { exceedsUnitPriceLimit, UNIT_PRICE_LIMIT_MESSAGE } from '../utils/transactionPrice';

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
  signal?: AbortSignal,
): Promise<WalletBasicInfo> {
  const response = await fetch(
    `${API_BASE_URL}/wallet/infoBasica/${walletId}/atualizar`,
    { signal },
  );

  if (!response.ok) {
    throw new Error('Não foi possível atualizar as informações da carteira.');
  }

  return response.json() as Promise<WalletBasicInfo>;
}

export async function setAssetPriceScheduler(
  action: AssetPriceSchedulerAction,
): Promise<void> {
  const response = await fetch(
    `${API_BASE_URL}/wallet/scheduler/asset-price/${action}`,
    { method: 'POST' },
  );

  if (!response.ok) {
    throw new Error('Não foi possível alterar a sincronização automática.');
  }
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

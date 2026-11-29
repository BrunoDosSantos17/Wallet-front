import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTransaction, getTransactionOptions, getTransactionExchangeRate, ConversionRequiredError } from './wallet';

const request = {
  walletId: 7,
  ticker: 'PETR4',
  type: 'BUY' as const,
  assetType: 'stock',
  currency: 'BRL',
  quantity: '123456789012.123456789012',
  price: '38.12',
  date: '21/11/2026',
};
afterEach(() => vi.unstubAllGlobals());

describe('API POST /transactions', () => {
  it.each(['1000000.01', '1000001', '9007199254740993.12'])('bloqueia preço original %s antes do fetch', async price => {
    const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
    await expect(createTransaction({ ...request, price })).rejects.toThrow('Preço unitário deve ser no máximo 1.000.000,00.');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each(['999999.99', '1000000', '1000000.00'])('envia token limite %s sem arredondar', async price => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ price: 5000000 }) });
    vi.stubGlobal('fetch', fetchMock);
    await createTransaction({ ...request, price });
    expect(fetchMock.mock.calls[0][1].body).toContain(`"price":${price}`);
  });
  it('preserva tokens decimais numéricos, não envia lastPrice e aceita resposta legada', async () => {
    const legacy = {
      nameWallet: 'Reserva',
      nameAsset: 'Petrobras',
      quantity: 1,
      price: 38,
      date: '2026-11-21',
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => legacy });
    vi.stubGlobal('fetch', fetchMock);
    expect(await createTransaction(request)).toEqual(legacy);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/transactions');
    expect(options.method).toBe('POST');
    expect(options.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(options.body).toContain('"quantity":123456789012.123456789012');
    expect(options.body).toContain('"price":38.12');
    expect(options.body).not.toContain('lastPrice');
  });
  it.each(['0', '-1', '1e3', '1,"walletId":12', 'NaN'])(
    'bloqueia token decimal inválido %s antes do fetch',
    async quantity => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      await expect(createTransaction({ ...request, quantity })).rejects.toThrow(
        'decimais maiores que zero',
      );
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
  it.each([400, 404, 409])(
    'apresenta ErrorResponse.message em %i',
    async status => {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValue({
            ok: false,
            status,
            json: async () => ({ message: 'Mensagem do servidor' }),
          }),
      );
      await expect(createTransaction(request)).rejects.toThrow(
        'Mensagem do servidor',
      );
    },
  );
  it.each([
    [400, 'Dados inválidos'],
    [404, 'Ativo ou carteira não encontrado'],
    [409, 'Operação em conflito'],
    [503, 'Confira a carteira antes de reenviar'],
  ])('fallback português para %i sem JSON', async (status, message) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status,
        json: async () => {
          throw new Error('HTML');
        },
      }),
    );
    await expect(createTransaction(request)).rejects.toThrow(message);
  });
  it.each([null, {}, { message: 12 }, { message: ' ' }])(
    'fallback com envelope irregular %j',
    async body => {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValue({
            ok: false,
            status: 400,
            json: async () => body,
          }),
      );
      await expect(createTransaction(request)).rejects.toThrow(
        'Dados inválidos',
      );
    },
  );
  it('não repete POST na falha de rede ambígua', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(createTransaction(request)).rejects.toThrow(
      'Confira a carteira antes de reenviar',
    );
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it('não anuncia sucesso se a resposta não for JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => {
          throw new Error('HTML');
        },
      }),
    );
    await expect(createTransaction(request)).rejects.toThrow(
      'Resposta de confirmação inválida',
    );
  });

  it('returns a typed challenge and encodes manual rate as a validated numeric token',async()=>{
    const fetchMock=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({code:'CONVERSION_REQUIRED',message:'Risco',positionVersion:2,operationKey:'key'}),{status:409}))
      .mockResolvedValueOnce(new Response('{}'));
    vi.stubGlobal('fetch',fetchMock);
    await expect(createTransaction({...request,currency:'USD'})).rejects.toBeInstanceOf(ConversionRequiredError);
    await createTransaction({...request,currency:'USD',conversion:{mode:'MANUAL',rate:'5.12',positionVersion:2,operationKey:'key'}});
    expect(fetchMock.mock.calls[1][1].body).toContain('"rate":5.12');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).conversion.mode).toBe('MANUAL');
  });
  it.each(['-1','1e3','1.234','1,"walletId":12','0'])('rejects manual rate %s without fetch',async rate=>{
    const mock=vi.fn();vi.stubGlobal('fetch',mock);
    await expect(createTransaction({...request,conversion:{mode:'MANUAL',rate,positionVersion:2,operationKey:'key'}})).rejects.toThrow('Cotação manual');
    expect(mock).not.toHaveBeenCalled();
  });
  it('rejects manual price beyond two decimals without losing quantity precision',async()=>{
    const mock=vi.fn();vi.stubGlobal('fetch',mock);
    await expect(createTransaction({...request,price:'1.234'})).rejects.toThrow('duas casas');
    expect(mock).not.toHaveBeenCalled();
  });
  it('uses backend catalogs and rejects absent/invalid metadata without a static fallback',async()=>{
    const mock=vi.fn().mockResolvedValueOnce(new Response('{"assetTypes":[],"currencies":[]}'))
      .mockResolvedValueOnce(new Response('{}',{status:503}));vi.stubGlobal('fetch',mock);
    await expect(getTransactionOptions()).rejects.toThrow('Catálogo');
    await expect(getTransactionOptions()).rejects.toThrow('carregar');
  });
  it.each([null,5,'0','-5','1e3'])('rejects invalid quote %j',async rate=>{
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({rate}))));
    await expect(getTransactionExchangeRate()).rejects.toThrow('Cotação USD/BRL inválida');
  });
});

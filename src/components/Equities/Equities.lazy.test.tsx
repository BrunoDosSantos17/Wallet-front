import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const imported = vi.fn();
let resolveModule: () => void;

beforeEach(() => {
  vi.resetModules();
  imported.mockClear();
  const pending = new Promise<{ default: () => React.JSX.Element }>(resolve => {
    resolveModule = () =>
      resolve({
        default: () => (
          <dl>
            <dt>Ticker</dt>
            <dd>REAL3</dd>
          </dl>
        ),
      });
  });
  vi.doMock('./AssetDetails', () => {
    imported();
    return pending;
  });
});

async function mount() {
  const { Equities } = await import('./Equities');
  const props = {
    onBack: () => {},
    assetType: 'STOCK',
    walletName: 'Reserva',
    isLoading: false,
    error: null,
    positions: [
      {
        tipo: 'STOCK',
        ticker: 'REAL3',
        assetName: 'Real',
        quantity: 1,
        averagePrice: 1,
        totalCost: 1,
        currentPrice: 1,
        marketValue: 1,
        lastPriceUpdate: null,
      },
    ],
  };
  const view = render(<Equities {...props} />);
  return {
    ...view,
    update: (overrides: Partial<typeof props>) =>
      view.rerender(<Equities {...props} {...overrides} />),
  };
}

function chooseInformation() {
  fireEvent.click(screen.getByRole('button', { name: 'Ações do ativo REAL3' }));
  fireEvent.click(screen.getByRole('button', { name: 'Informação' }));
}

it.each(['pending', 'ready'])(
  'QA: Tab/Shift+Tab contêm foco no dialog em %s',
  async state => {
    await mount();
    chooseInformation();
    await screen.findByRole('status', {
      name: 'Carregando informações do ativo',
    });
    const panel = screen.getByRole('dialog', { name: 'Informações do ativo' });
    const heading = within(panel).getByRole('heading');
    if (state === 'ready') {
      await act(async () => resolveModule());
      await within(panel).findByText('Ticker');
      expect(screen.queryByRole('status')).toBeNull();
    } else {
      expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
    }
    expect(document.activeElement).toBe(heading);
    const first = within(panel).getByRole('button', {
      name: 'Fechar informações do ativo',
    });
    const last = within(panel).getByRole('button', { name: 'Fechar' });
    // jsdom does not implement the browser's default Tab navigation. Assert
    // actual focus changes and cancellation at each boundary instead.
    expect(fireEvent.keyDown(heading, { key: 'Tab', shiftKey: true })).toBe(
      false,
    );
    expect(document.activeElement).toBe(last);
    expect(fireEvent.keyDown(last, { key: 'Tab' })).toBe(false);
    expect(document.activeElement).toBe(first);
    expect(fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })).toBe(
      false,
    );
    expect(document.activeElement).toBe(last);
    expect(panel.contains(document.activeElement)).toBe(true);
    expect(fireEvent.keyDown(last, { key: 'Tab', shiftKey: true })).toBe(true);
    first.focus();
    expect(fireEvent.keyDown(first, { key: 'Tab' })).toBe(true);
    expect(panel.contains(document.activeElement)).toBe(true);
    expect(screen.getByRole('dialog')).toBe(panel);
  },
);

it.each(['wallet', 'class', 'ticker'])(
  'QA: reset %s durante import pendente não reabre após resolução/retorno',
  async reset => {
    const view = await mount();
    chooseInformation();
    await screen.findByRole('status', {
      name: 'Carregando informações do ativo',
    });
    expect(imported).toHaveBeenCalledTimes(1);
    if (reset === 'wallet') view.update({ walletName: 'Viagem' });
    else if (reset === 'class') view.update({ assetType: 'FII' });
    else view.update({ positions: [] });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.queryByRole('status', { name: 'Carregando informações do ativo' }),
    ).toBeNull();
    await act(async () => resolveModule());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.queryByRole('status', { name: 'Carregando informações do ativo' }),
    ).toBeNull();
    // Return to the original wallet/class or reintroduce the exact same ticker.
    view.update({});
    expect(screen.getByRole('article', { name: 'REAL3' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.queryByRole('status', { name: 'Carregando informações do ativo' }),
    ).toBeNull();
    expect(
      screen
        .getByRole('button', { name: 'Ações do ativo REAL3' })
        .getAttribute('aria-expanded'),
    ).toBe('false');
    chooseInformation();
    expect(
      await within(screen.getByRole('dialog')).findByText('Ticker'),
    ).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    expect(imported).toHaveBeenCalledTimes(1);
  },
);

it('não importa inicialmente/menu; skeleton somente durante promise real pendente e ready substitui sem remontar dialog', async () => {
  await mount();
  expect(imported).not.toHaveBeenCalled();
  expect(screen.queryByRole('status')).toBeNull();
  const trigger = screen.getByRole('button', { name: 'Ações do ativo REAL3' });
  fireEvent.click(trigger);
  expect(imported).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Informação' }));
  const loading = await screen.findByRole('status', {
    name: 'Carregando informações do ativo',
  });
  expect(imported).toHaveBeenCalledTimes(1);
  expect(loading.getAttribute('aria-busy')).toBe('true');
  expect(loading.querySelectorAll('dl > div')).toHaveLength(9);
  expect(loading.querySelector('[aria-hidden="true"]')).toBeTruthy();
  expect(loading.querySelectorAll('.skeleton-line')).toHaveLength(19);
  const panel = screen.getByRole('dialog', { name: 'Informações do ativo' });
  const heading = within(panel).getByRole('heading');
  expect(document.activeElement).toBe(heading);
  await act(async () => resolveModule());
  expect(await within(panel).findByText('REAL3')).toBeTruthy();
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByRole('dialog')).toBe(panel);
  expect(document.activeElement).toBe(heading);
});

it.each(['Escape', 'backdrop', 'Fechar informações do ativo', 'Fechar'])(
  'fecha pending por %s, restaura foco e resolução não reabre',
  async method => {
    await mount();
    chooseInformation();
    await screen.findByRole('status', {
      name: 'Carregando informações do ativo',
    });
    const panel = screen.getByRole('dialog');
    if (method === 'Escape')
      fireEvent.keyDown(within(panel).getByRole('heading'), { key: 'Escape' });
    else if (method === 'backdrop') fireEvent.click(panel.parentElement!);
    else fireEvent.click(within(panel).getByRole('button', { name: method }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Ações do ativo REAL3' }),
    );
    await act(async () => resolveModule());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    chooseInformation();
    expect(await screen.findByText('Ticker')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  },
);

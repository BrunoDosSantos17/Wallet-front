import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { historyPage } from '../../test/historyFixtures';

const imported = vi.fn();
let resolveModule: () => void;
beforeEach(() => {
  vi.resetModules();
  imported.mockReset();
  vi.doMock('../../api/wallet', () => ({
    getTransactionHistory: vi.fn().mockResolvedValue(historyPage()),
  }));
  const pending = new Promise<{ default: () => React.JSX.Element }>(resolve => {
    resolveModule = () => resolve({ default: () => <p>Conteúdo lazy real</p> });
  });
  vi.doMock('./OperationDetails', () => {
    imported();
    return pending;
  });
});
afterEach(() => {
  vi.doUnmock('./OperationDetails');
  vi.doUnmock('../../api/wallet');
});

it.each(['Escape', 'wallet'])(
  'não importa no início/menu; pendência fechada por %s não reaparece',
  async close => {
    const { Transactions } = await import('./Transactions');
    const { rerender } = render(
      <Transactions walletId={7} onBack={() => {}} />,
    );
    await screen.findByText('PETR4');
    expect(imported).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', { name: 'Ações da operação PETR4 42' }),
    );
    expect(imported).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', { name: 'Visualizar operação' }),
    );
    const fallback = await screen.findByRole('status', {
      name: 'Carregando visualização da operação...',
    });
    expect(imported).toHaveBeenCalledOnce();
    if (close === 'Escape') {
      fireEvent.keyDown(fallback, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    } else rerender(<Transactions walletId={12} onBack={() => {}} />);
    await act(async () => resolveModule());
    expect(screen.queryByText('Conteúdo lazy real')).toBeNull();
  },
);

import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getTransactionHistory } from '../../api/wallet';
import { historyPage } from '../../test/historyFixtures';
import { RecentActivity } from './RecentActivity';

vi.mock('../../api/wallet', () => ({ getTransactionHistory: vi.fn() }));
beforeEach(() => vi.mocked(getTransactionHistory).mockReset());
describe('I3 atividade recente', () => {
  it('consulta primeira página limitada real, sem totais/dividendos/aportes fictícios', async () => {
    vi.mocked(getTransactionHistory).mockResolvedValue(
      historyPage(undefined, 0, 5),
    );
    render(<RecentActivity walletId={7} />);
    expect(await screen.findByText('Compra · PETR4')).toBeTruthy();
    expect(getTransactionHistory).toHaveBeenCalledWith(
      7,
      { page: 0, size: 5 },
      expect.any(AbortSignal),
    );
    expect(screen.queryByText(/Dividendo|Aporte|HGLG11|IVVB11/)).toBeNull();
  });
  it('vazio e erro têm estados próprios com retry', async () => {
    vi.mocked(getTransactionHistory)
      .mockRejectedValueOnce(new Error('Falha recente'))
      .mockResolvedValueOnce(historyPage([], 0, 5));
    render(<RecentActivity walletId={7} />);
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(
      await screen.findByText('Nenhuma movimentação recente.'),
    ).toBeTruthy();
  });
});

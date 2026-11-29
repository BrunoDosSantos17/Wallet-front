import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HoldingsPreview } from './HoldingsPreview';

describe('I1 — navegação por classe', () => {
  it('abre carteira e encaminha ID estável mesmo quando nome é traduzido', () => {
    const onSelect = vi.fn();
    const onOpenPortfolio = vi.fn();
    render(
      <HoldingsPreview
        allocations={[
          {
            id: 'STOCK',
            name: 'Ações',
            amount: 100,
            percentage: 100,
            assetCount: 1,
            color: '#000',
          },
        ]}
        selectedClass={null}
        onSelect={onSelect}
        onOpenPortfolio={onOpenPortfolio}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Ações.*1 ativos/ }));
    expect(onSelect).toHaveBeenCalledWith('STOCK');
    fireEvent.click(
      screen.getByRole('button', { name: /Ver análise completa/ }),
    );
    expect(onOpenPortfolio).toHaveBeenCalledOnce();
  });
});

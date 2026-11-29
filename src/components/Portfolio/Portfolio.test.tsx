import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCurrencyQuote } from '../../api/wallet';
import { Portfolio } from './Portfolio';

vi.mock('../../api/wallet', () => ({ getCurrencyQuote: vi.fn() }));
const props = {
  onBack: vi.fn(),
  onOpenAsset: vi.fn(),
  walletName: 'Reserva',
  positions: [],
  allocations: [],
  totalAmount: 123,
  isLoading: false,
  error: null,
};

describe('I1/C8 — carteira real sem fallback demonstrativo', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getCurrencyQuote).mockResolvedValue({
      bid: 5.1,
      code: 'USD',
      codein: 'BRL',
      name: 'Dólar',
    });
  });

  it('identifica carteira real e não apresenta rentabilidade fictícia como resultado', async () => {
    render(<Portfolio {...props} />);
    expect(screen.getByText(/Reserva · 0 classes/)).toBeTruthy();
    expect(screen.queryByText(/fictícios|demonstração/i)).toBeNull();
    expect(screen.getAllByText(/123,00/)).toHaveLength(2);
    expect(screen.getByText('Nenhuma posição nesta carteira.')).toBeTruthy();
    expect(screen.getByText('Rentabilidade indisponível')).toBeTruthy();
    expect(screen.queryByText(/12,6%/)).toBeNull();
    expect(await screen.findByText(/R\$\s*5,10/)).toBeTruthy();
    expect(
      screen.getByText(/Cotação consultada na API; sem conversão das posições/),
    ).toBeTruthy();
  });

  it('falha de cotação não deixa carregamento infinito nem usa preço mockado', async () => {
    vi.mocked(getCurrencyQuote).mockRejectedValue(new Error('rede'));
    render(<Portfolio {...props} />);
    expect(await screen.findByText('Indisponível')).toBeTruthy();
    expect(screen.queryByText('Carregando...')).toBeNull();
    expect(screen.queryByText(/R\$\s*5,42/)).toBeNull();
  });

  it('cotação inválida não é apresentada como preço confiável', async () => {
    vi.mocked(getCurrencyQuote).mockResolvedValue({
      bid: NaN,
      code: 'USD',
      codein: 'BRL',
      name: 'Dólar',
    });
    render(<Portfolio {...props} />);
    await waitFor(() => expect(screen.getByText('Indisponível')).toBeTruthy());
  });

  it('envia identificador estável, não título traduzido, e usa somente os totais do resumo', async () => {
    render(
      <Portfolio
        {...props}
        allocations={[
          {
            id: 'STOCK',
            name: 'STOCK',
            amount: 800,
            percentage: 100,
            assetCount: 1,
            color: '#000',
          },
        ]}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Abrir detalhes de Ações' }),
    );
    expect(props.onOpenAsset).toHaveBeenCalledWith('STOCK');
    expect(screen.getByText(/800,00/)).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: /Voltar para visão geral/ }),
    );
    expect(props.onBack).toHaveBeenCalled();
    await screen.findByText(/R\$\s*5,10/);
  });

  it('não trata carga/falha como carteira vazia nem total ausente como zero', async () => {
    render(
      <Portfolio
        {...props}
        totalAmount={null}
        positions={null}
        isLoading
        error="rede"
      />,
    );
    expect(screen.getByText('Posições indisponíveis.')).toBeTruthy();
    expect(screen.getByText('Carregando posições...')).toBeTruthy();
    expect(screen.queryByText('Nenhuma posição nesta carteira.')).toBeNull();
    expect(screen.getAllByText('Indisponível')).toHaveLength(2);
    await screen.findByText(/R\$\s*5,10/);
  });

  it('classe só presente nas posições não recebe total inventado e sinaliza dados antigos', async () => {
    render(
      <Portfolio
        {...props}
        error="rede"
        positions={[
          {
            tipo: 'OUTROS',
            ticker: 'OUTRO',
            assetName: 'Outro',
            quantity: 0,
            averagePrice: 0,
            totalCost: 0,
            currentPrice: null,
            marketValue: null,
            lastPriceUpdate: null,
          },
        ]}
      />,
    );
    expect(screen.getByText(/Posições da última consulta/)).toBeTruthy();
    const button = screen.getByRole('button', {
      name: 'Abrir detalhes de Outros',
    });
    expect(button.textContent).toContain('Indisponível');
    expect(screen.queryByText('Nenhuma posição nesta carteira.')).toBeNull();
    fireEvent.click(button);
    expect(props.onOpenAsset).toHaveBeenCalledWith('OUTROS');
    await screen.findByText(/R\$\s*5,10/);
  });
});

import { useEffect, useState } from 'react';
import { getCurrencyQuote } from '../../api/wallet';
import type {
  Allocation,
  CurrencyQuote,
  WalletAsset,
} from '../../types/portfolio';
import { formatCurrency } from '../../utils/formatters';
import { assetClassName } from '../../utils/positions';
import './Portfolio.css';

interface PortfolioProps {
  onBack: () => void;
  onOpenAsset: (assetType: string) => void;
  walletName: string;
  positions: WalletAsset[] | null;
  allocations: Allocation[];
  totalAmount: number | null;
  isLoading: boolean;
  error: string | null;
}

interface AssetRowProps {
  asset: {
    id: string;
    name: string;
    amount: number | null;
    percentage: number | null;
    color: string;
  };
  largestPercentage: number;
  onOpenAsset: (assetType: string) => void;
}

function AssetRow({ asset, largestPercentage, onOpenAsset }: AssetRowProps) {
  const content = (
    <>
      <span className="portfolio__badge">{asset.id.slice(0, 3)}</span>
      <div className="portfolio__asset-meta">
        <strong>{asset.name}</strong>
        <small>{asset.id}</small>
      </div>
      <div
        aria-label={
          asset.percentage === null
            ? 'Participação indisponível'
            : `${asset.percentage}% de participação`
        }
        className="portfolio__progress"
        role="progressbar"
        aria-valuemax={largestPercentage}
        aria-valuemin={0}
        aria-valuenow={asset.percentage ?? undefined}
      >
        <i
          style={{
            backgroundColor: asset.color,
            width: `${((asset.percentage ?? 0) / largestPercentage) * 100}%`,
          }}
        />
      </div>
      <strong className="portfolio__amount">
        {asset.amount !== null && Number.isFinite(asset.amount)
          ? formatCurrency(asset.amount)
          : 'Indisponível'}
      </strong>
      <span className="portfolio__percentage">
        {asset.percentage?.toLocaleString('pt-BR', {
          minimumFractionDigits: 1,
        }) ?? '—'}
        {asset.percentage !== null && '%'}
      </span>
    </>
  );

  return (
    <button
      aria-label={`Abrir detalhes de ${asset.name}`}
      className="portfolio__asset portfolio__asset--interactive"
      onClick={() => onOpenAsset(asset.id)}
      type="button"
    >
      {content}
    </button>
  );
}

export function Portfolio({
  onBack,
  onOpenAsset,
  walletName,
  positions,
  allocations,
  totalAmount,
  isLoading,
  error,
}: PortfolioProps) {
  const [dollarQuote, setDollarQuote] = useState<CurrencyQuote | null>(null);
  const [dollarQuoteError, setDollarQuoteError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    getCurrencyQuote('USD-BRL', controller.signal)
      .then(quote => {
        if (controller.signal.aborted) return;
        if (!Number.isFinite(quote.bid) || quote.bid <= 0)
          throw new Error('Cotação inválida');
        setDollarQuote(quote);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setDollarQuoteError(true);
        }
      });

    return () => controller.abort();
  }, []);

  const classIds = [
    ...new Set([
      ...allocations.map(item => item.id),
      ...(positions?.map(position => position.tipo) ?? []),
    ]),
  ];
  const assets = classIds.map(id => {
    const allocation = allocations.find(item => item.id === id);
    return {
      id,
      name: assetClassName(id),
      amount: allocation?.amount ?? null,
      percentage: allocation?.percentage ?? null,
      color: allocation?.color ?? '#4b8f6a',
    };
  });
  const largestPercentage = Math.max(
    1,
    ...assets.map(asset => asset.percentage ?? 0),
  );
  const total =
    typeof totalAmount === 'number' && Number.isFinite(totalAmount)
      ? formatCurrency(totalAmount)
      : 'Indisponível';

  return (
    <section className="portfolio" aria-labelledby="portfolio-title">
      <button className="portfolio__back" onClick={onBack} type="button">
        <span aria-hidden="true">←</span> Voltar para visão geral
      </button>

      <header className="portfolio__heading">
        <h1 id="portfolio-title">Carteira</h1>
        <p>
          {walletName} · {assets.length} classes de ativos
        </p>
      </header>
      {error && (
        <p role="status">
          {positions === null
            ? 'Posições indisponíveis.'
            : 'Posições da última consulta; atualização indisponível.'}
        </p>
      )}
      {isLoading && <p role="status">Carregando posições...</p>}

      <section className="portfolio__summary" aria-label="Resumo da carteira">
        <article>
          <span>VALOR INFORMADO NO RESUMO</span>
          <strong>{total}</strong>
          <small>Rentabilidade indisponível</small>
        </article>
        <article>
          <span>CLASSES DE ATIVOS</span>
          <strong>{assets.length}</strong>
          <small>Classes informadas pela API</small>
        </article>
        <article>
          <span>DÓLAR · USD → BRL</span>
          <strong>
            {dollarQuoteError
              ? 'Indisponível'
              : dollarQuote
                ? formatCurrency(dollarQuote.bid)
                : 'Carregando...'}
          </strong>
          <small>
            {dollarQuoteError
              ? 'Cotação indisponível; sem valor de demonstração como fallback'
              : 'Cotação consultada na API; sem conversão das posições'}
          </small>
        </article>
      </section>

      <section
        className="portfolio__assets card"
        aria-labelledby="assets-title"
      >
        <header>
          <h2 id="assets-title">Ativos da carteira</h2>
        </header>
        <p>Classificação dos ativos por categoria</p>
        <div className="portfolio__asset-list">
          {assets.map(asset => (
            <AssetRow
              asset={asset}
              key={asset.id}
              largestPercentage={largestPercentage}
              onOpenAsset={onOpenAsset}
            />
          ))}
          <article className="portfolio__asset portfolio__asset--total">
            <span className="portfolio__badge">TOTAL</span>
            <div className="portfolio__asset-meta">
              <strong>Valor total da carteira</strong>
              <small>Valor informado pela API</small>
            </div>
            <div
              aria-label="Total informado"
              className="portfolio__progress"
            />
            <strong className="portfolio__amount">{total}</strong>
            <span className="portfolio__percentage">—</span>
          </article>
        </div>
        {positions?.length === 0 && assets.length === 0 && (
          <p role="status">Nenhuma posição nesta carteira.</p>
        )}
      </section>
    </section>
  );
}

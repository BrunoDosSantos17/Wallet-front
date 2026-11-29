import { lazy, Suspense, useEffect, useState } from 'react';
import type { Allocation, WalletAsset } from '../../types/portfolio';
import { assetClassName, formatPositionMoney } from '../../utils/positions';
import { AssetDetailsPanel, AssetDetailsSkeleton } from './AssetDetailsPanel';
import './Equities.css';

const AssetDetails = lazy(() => import('./AssetDetails'));
const PAGE_SIZE = 10;

interface EquitiesProps {
  onBack: () => void;
  assetType: string;
  walletName: string;
  positions: WalletAsset[] | null;
  allocation?: Allocation;
  isLoading: boolean;
  error: string | null;
}

export function Equities(props: EquitiesProps) {
  return (
    <EquitiesContent
      key={`${props.walletName}:${props.assetType}`}
      {...props}
    />
  );
}

function EquitiesContent({
  onBack,
  assetType,
  walletName,
  positions,
  isLoading,
  error,
}: EquitiesProps) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [menuTicker, setMenuTicker] = useState<string | null>(null);
  const [selectedTicker, setSelectedTicker] = useState<string | null>(null);
  const filteredPositions = positions?.filter(
    position => position.tipo === assetType,
  );
  const selected = filteredPositions?.find(
    position => position.ticker === selectedTicker,
  );
  const query = search.trim().toLocaleLowerCase('pt-BR');
  const matchingPositions = filteredPositions?.filter(position =>
    `${position.ticker} ${position.assetName ?? ''}`
      .toLocaleLowerCase('pt-BR')
      .includes(query),
  );
  const resultCount = matchingPositions?.length ?? 0;
  const pageCount = Math.max(1, Math.ceil(resultCount / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const firstIndex = (currentPage - 1) * PAGE_SIZE;
  const visiblePositions = matchingPositions?.slice(
    firstIndex,
    firstIndex + PAGE_SIZE,
  );
  // Normalize this component's own state before committing a refreshed list.
  // Persist the reset so later growth never restores an obsolete page.
  if (page > pageCount) setPage(pageCount);
  function resetSelection() {
    setMenuTicker(null);
    setSelectedTicker(null);
  }
  function changePage(nextPage: number) {
    setPage(nextPage);
    resetSelection();
  }
  useEffect(() => {
    // Refreshes may replace the list without changing the wallet/class key.
    // Keep valid selections, but discard removed tickers permanently so that
    // reintroducing a position never reopens its menu or panel automatically.
    if (
      menuTicker !== null &&
      !positions?.some(
        position =>
          position.tipo === assetType && position.ticker === menuTicker,
      )
    )
      setMenuTicker(null);
    if (
      selectedTicker !== null &&
      !positions?.some(
        position =>
          position.tipo === assetType && position.ticker === selectedTicker,
      )
    )
      setSelectedTicker(null);
  }, [positions, assetType, menuTicker, selectedTicker]);
  useEffect(() => {
    function closeMenu(event: PointerEvent) {
      if (
        event.target instanceof Element &&
        !event.target.closest('.equities__actions')
      )
        setMenuTicker(null);
    }
    document.addEventListener('pointerdown', closeMenu);
    return () => document.removeEventListener('pointerdown', closeMenu);
  }, []);
  function restoreFocus(ticker: string | null) {
    document.getElementById(`asset-actions-${ticker}`)?.focus();
  }
  function closeDetails() {
    setSelectedTicker(null);
    restoreFocus(selectedTicker);
  }
  return (
    <section
      className="equities"
      aria-labelledby="equities-title"
      onKeyDown={event => {
        if (event.key !== 'Escape') return;
        if (menuTicker) {
          restoreFocus(menuTicker);
          setMenuTicker(null);
        } else if (selectedTicker) closeDetails();
      }}
    >
      <button className="equities__back" onClick={onBack} type="button">
        <span aria-hidden="true">←</span> Voltar para carteira
      </button>
      <header
        className="equities__heading"
        title={`${walletName} · ${assetType}`}
      >
        <h1 id="equities-title">{assetClassName(assetType)}</h1>
        <p>
          {assetType === 'STOCK'
            ? 'Acompanhe os ativos de renda variável da sua carteira.'
            : 'Acompanhe os ativos da sua carteira.'}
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
      <div className="equities__layout">
        <section
          className="equities__table"
          aria-labelledby="equities-table-title"
        >
          <div className="equities__table-heading">
            <h2 id="equities-table-title">Ativos da carteira</h2>
            <span>
              {filteredPositions === undefined
                ? 'Contagem indisponível'
                : `${filteredPositions.length} ${filteredPositions.length === 1 ? 'ativo cadastrado' : 'ativos cadastrados'}`}
            </span>
          </div>
          <label className="equities__search">
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 5 5" />
            </svg>
            <input
              type="search"
              aria-label="Buscar por nome ou ticker"
              placeholder="Buscar por nome ou ticker"
              value={search}
              onChange={event => {
                setSearch(event.target.value);
                setPage(1);
                resetSelection();
              }}
            />
          </label>
          <div className="equities__table-header" aria-hidden="true">
            <span>TICKER</span>
            <span>
              {assetType === 'STOCK' ? 'NOME DA AÇÃO' : 'NOME DO ATIVO'}
            </span>
            <span>VALOR</span>
            <span>VALOR TOTAL</span>
            <span />
          </div>
          <div
            className="equities__rows"
            role="region"
            aria-label="Lista de ativos"
          >
            {visiblePositions?.map(position => (
              <article
                className="equities__row"
                aria-label={position.ticker}
                key={position.ticker}
              >
                <div className="equities__row-main">
                  <strong className="equities__ticker">
                    {position.ticker}
                  </strong>
                  <span className="equities__name">
                    {position.assetName || '—'}
                    {position.quantity === 0 && (
                      <small> · Posição zerada</small>
                    )}
                  </span>
                  <span className="equities__price" title="Preço atual">
                    {formatPositionMoney(position.currentPrice, position.tipo, position.quoteCurrency)}
                  </span>
                  <b className="equities__value" title="Valor de mercado">
                    {formatPositionMoney(position.marketValue, position.tipo, position.quoteCurrency)}
                  </b>
                  <div className="equities__actions">
                    <button
                      id={`asset-actions-${position.ticker}`}
                      className="equities__icon"
                      type="button"
                      aria-label={`Ações do ativo ${position.ticker}`}
                      aria-expanded={menuTicker === position.ticker}
                      aria-controls={
                        menuTicker === position.ticker
                          ? `asset-menu-${position.ticker}`
                          : undefined
                      }
                      onClick={() =>
                        setMenuTicker(current =>
                          current === position.ticker ? null : position.ticker,
                        )
                      }
                    >
                      ⋮
                    </button>
                    {menuTicker === position.ticker && (
                      <div
                        className="equities__menu"
                        role="group"
                        id={`asset-menu-${position.ticker}`}
                        aria-label={`Ações de ${position.ticker}`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTicker(position.ticker);
                            setMenuTicker(null);
                          }}
                        >
                          Informação
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
          {filteredPositions?.length === 0 && (
            <p role="status">Nenhuma posição nesta classe.</p>
          )}
          {filteredPositions &&
            filteredPositions.length > 0 &&
            resultCount === 0 && (
              <p role="status">Nenhum ativo encontrado para esta busca.</p>
            )}
          {matchingPositions && (
            <footer className="equities__footer">
              <div className="equities__pagination">
                <span aria-live="polite">
                  Exibindo {resultCount === 0 ? 0 : firstIndex + 1}–
                  {firstIndex + (visiblePositions?.length ?? 0)} de{' '}
                  {resultCount} ativos
                </span>
                <nav aria-label="Paginação de ativos">
                  <button
                    type="button"
                    aria-label="Página anterior"
                    disabled={currentPage === 1}
                    onClick={() => changePage(currentPage - 1)}
                  >
                    ‹
                  </button>
                  {Array.from(
                    { length: pageCount },
                    (_, index) => index + 1,
                  ).map(number => (
                    <button
                      key={number}
                      type="button"
                      aria-label={`Página ${number}`}
                      aria-current={number === currentPage ? 'page' : undefined}
                      onClick={() => changePage(number)}
                    >
                      {number}
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-label="Próxima página"
                    disabled={currentPage === pageCount}
                    onClick={() => changePage(currentPage + 1)}
                  >
                    ›
                  </button>
                </nav>
              </div>
            </footer>
          )}
        </section>
        {selected && (
          <AssetDetailsPanel key={selected.ticker} onClose={closeDetails}>
            <Suspense fallback={<AssetDetailsSkeleton />}>
              <AssetDetails position={selected} />
            </Suspense>
          </AssetDetailsPanel>
        )}
      </div>
    </section>
  );
}

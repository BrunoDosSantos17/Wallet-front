import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  HistoryPage,
  HistoryQuery,
  HistoryTransaction,
} from '../../types/history';
import type { TransactionType } from '../../types/portfolio';
import { useTransactionHistory } from '../../hooks/useTransactionHistory';
import {
  formatHistoryDate,
  formatHistoryMoney,
  historyFilterDate,
} from '../../utils/history';
import { formatPositionValue } from '../../utils/positions';
import './Transactions.css';
import {
  TransactionDrawer,
  TransactionDetailsSkeleton,
} from './TransactionDrawer';

const OperationDetails = lazy(() => import('./OperationDetails'));
const firstPage = { page: 0, size: 6 };

interface TransactionsProps {
  walletId: number;
  refreshVersion?: number;
  onBack: () => void;
  onAdd?: () => void;
  children?: ReactNode;
  registrationOpen?: boolean;
}

export function Transactions({
  walletId,
  refreshVersion = 0,
  onBack,
  onAdd,
  children,
  registrationOpen = false,
}: TransactionsProps) {
  return (
    <WalletTransactions
      key={walletId}
      walletId={walletId}
      refreshVersion={refreshVersion}
      onBack={onBack}
      onAdd={onAdd}
      registrationOpen={registrationOpen}
    >
      {children}
    </WalletTransactions>
  );
}

function WalletTransactions({
  walletId,
  refreshVersion = 0,
  onBack,
  onAdd,
  children,
  registrationOpen = false,
}: TransactionsProps) {
  const [query, setQuery] = useState<HistoryQuery>(firstPage);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const wasRegistering = useRef(registrationOpen);
  useEffect(() => {
    // Native inert can blur + before TransactionForm captures its trigger.
    // Restore after the closing commit has removed inert and the modal trap.
    if (wasRegistering.current && !registrationOpen)
      document.getElementById('transaction-add')?.focus();
    wasRegistering.current = registrationOpen;
  }, [registrationOpen]);
  const [draft, setDraft] = useState({
    ticker: '',
    type: '',
    from: '',
    to: '',
  });
  function closeFilters() {
    setFiltersOpen(false);
  }
  const history = useTransactionHistory(walletId, query, refreshVersion);
  const meta = history.data?.page;
  const [selected, setSelected] = useState<{
    scope: string;
    id: number;
  } | null>(null);
  const operation =
    selected?.scope === history.scope
      ? history.data?.content.find(item => item.id === selected.id)
      : undefined;
  if (selected && !operation) setSelected(null);
  if (registrationOpen && (filtersOpen || selected)) {
    if (filtersOpen) setFiltersOpen(false);
    if (selected) setSelected(null);
  }
  function closeDetails() {
    setSelected(null);
  }
  const backgroundInert = registrationOpen || filtersOpen || !!operation;
  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const ticker = String(form.get('ticker') ?? '')
      .trim()
      .toUpperCase();
    const type = String(form.get('type') ?? '') as TransactionType | '';
    const rawFrom = String(form.get('from') ?? '').trim();
    const rawTo = String(form.get('to') ?? '').trim();
    const from = rawFrom ? historyFilterDate(rawFrom) : '';
    const to = rawTo ? historyFilterDate(rawTo) : '';
    if (from === null || to === null || (from && to && from > to)) {
      setFilterError('Confira as datas e informe um intervalo válido.');
      return;
    }
    setFilterError(null);
    setQuery({
      ...firstPage,
      ...(ticker && { ticker }),
      ...(type && { type }),
      ...(from && { from }),
      ...(to && { to }),
    });
  }
  return (
    <section className="transactions" aria-labelledby="transactions-title">
      <button
        type="button"
        className="transactions__back"
        onClick={onBack}
        data-drawer-background
        inert={backgroundInert}
      >
        ← Voltar para carteira
      </button>
      <header
        className="transactions__heading"
        data-drawer-background
        inert={backgroundInert}
      >
        <h1 id="transactions-title">Movimentações</h1>
        <p>Histórico de compras e vendas da sua carteira.</p>
      </header>
      {children}
      <div
        className="transactions__layout"
        data-drawer-background
        inert={backgroundInert}
      >
        <div className="transactions__main">
          <div
            className="transactions__summary"
            role="group"
            aria-label="Resumo do histórico"
          >
            <article>
              <span>OPERAÇÕES ENCONTRADAS</span>
              <strong>{meta ? meta.totalElements : '—'}</strong>
            </article>
            <article>
              <span>TOTAIS MONETÁRIOS</span>
              <strong className="transactions__unavailable">
                Indisponíveis
              </strong>
            </article>
          </div>
          <section
            className="transactions__table card"
            aria-labelledby="operations-title"
            aria-busy={history.loading}
          >
            <header className="transactions__table-heading">
              <h2 id="operations-title">Operações recentes</h2>
              <button
                id="transaction-filters-toggle"
                type="button"
                className="transactions__filter-toggle"
                aria-label="Abrir filtros"
                aria-expanded={filtersOpen}
                aria-controls="transaction-filters"
                onClick={() => {
                  if (filtersOpen) closeFilters();
                  else {
                    setSelected(null);
                    setFiltersOpen(true);
                  }
                }}
              >
                <svg
                  aria-hidden="true"
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M4 6h16M7 12h10M10 18h4" />
                </svg>
              </button>
            </header>
            {history.loading && <p role="status">Carregando histórico...</p>}
            {history.error && (
              <div role="alert">
                {history.error}{' '}
                {history.data &&
                  'Dados anteriores desta consulta; podem estar desatualizados.'}{' '}
                <button onClick={history.retry}>Tentar novamente</button>
              </div>
            )}
            {history.data && (
              <HistoryRows
                key={`${history.scope}:${filtersOpen}`}
                records={history.data.content}
                onSelect={id => {
                  setFiltersOpen(false);
                  setSelected({ scope: history.scope, id });
                }}
              />
            )}
            {!history.loading && history.data?.content.length === 0 && (
              <p role="status">Nenhuma operação nesta página.</p>
            )}
            <HistoryPagination
              data={history.data}
              loading={history.loading}
              onPage={page => setQuery(q => ({ ...q, page }))}
            />
          </section>
          <button
            id="transaction-add"
            className="transactions__add"
            type="button"
            disabled={!onAdd}
            onClick={onAdd}
            aria-label={
              onAdd ? 'Registrar operação' : 'Adicionar movimentação — em breve'
            }
            title={
              onAdd
                ? 'Registrar operação'
                : 'Cadastro manual ainda não disponível'
            }
          >
            +
          </button>
        </div>
      </div>
      {filtersOpen && !registrationOpen && (
        <TransactionDrawer
          id="transaction-filters"
          title="Filtrar operações"
          closeLabel="Fechar filtros"
          returnFocusId="transaction-filters-toggle"
          onClose={closeFilters}
        >
          {() => (
            <div className="transactions__filter-panel">
              <p>Refine o histórico por ativo, tipo ou período.</p>
              <form
                className="transactions__filters"
                aria-label="Filtros de operações"
                onSubmit={applyFilters}
              >
                <label>
                  Ativo (ticker exato)
                  <input
                    name="ticker"
                    placeholder="Todos os ativos"
                    value={draft.ticker}
                    onChange={event =>
                      setDraft(d => ({ ...d, ticker: event.target.value }))
                    }
                  />
                </label>
                <small>
                  Vazio inclui todos os ativos. Informe o ticker exato,
                  inclusive de ativos já vendidos.
                </small>
                <label>
                  Tipo
                  <select
                    name="type"
                    value={draft.type}
                    onChange={event =>
                      setDraft(d => ({ ...d, type: event.target.value }))
                    }
                  >
                    <option value="">Compra e venda</option>
                    <option value="BUY">Compra</option>
                    <option value="SELL">Venda</option>
                  </select>
                </label>
                <label>
                  De
                  <input
                    name="from"
                    placeholder="dd/mm/aaaa"
                    aria-label="Data inicial"
                    value={draft.from}
                    onChange={event =>
                      setDraft(d => ({ ...d, from: event.target.value }))
                    }
                  />
                </label>
                <label>
                  Até
                  <input
                    name="to"
                    placeholder="dd/mm/aaaa"
                    aria-label="Data final"
                    value={draft.to}
                    onChange={event =>
                      setDraft(d => ({ ...d, to: event.target.value }))
                    }
                  />
                </label>
                {filterError && <p role="alert">{filterError}</p>}
                <footer>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft({ ticker: '', type: '', from: '', to: '' });
                      setFilterError(null);
                      setQuery(firstPage);
                    }}
                  >
                    Limpar filtros
                  </button>
                  <button type="submit">Aplicar filtros</button>
                </footer>
              </form>
            </div>
          )}
        </TransactionDrawer>
      )}
      {operation && !registrationOpen && (
        <TransactionDrawer
          id="operation-details"
          title="Visualizar operação"
          closeLabel="Fechar detalhes da operação"
          returnFocusId={`transaction-actions-${operation.id}`}
          onClose={closeDetails}
        >
          {close => (
            <Suspense fallback={<TransactionDetailsSkeleton />}>
              <OperationDetails
                key={operation.id}
                operation={operation}
                onClose={close}
              />
            </Suspense>
          )}
        </TransactionDrawer>
      )}
    </section>
  );
}

function HistoryPagination({
  data,
  loading,
  onPage,
}: {
  data: HistoryPage | null;
  loading: boolean;
  onPage: (page: number) => void;
}) {
  const current = data?.page.number ?? 0;
  const pages = data?.page.totalPages ?? 0;
  const start = Math.max(0, Math.min(current - 1, pages - 3));
  const offset = current * (data?.page.size ?? 0);
  const count = data?.content.length ?? 0;
  const nav = useRef<HTMLElement>(null);
  function navigate(page: number) {
    // The numbered controls disappear while the next response is pending.
    nav.current?.focus({ preventScroll: true });
    onPage(page);
  }
  return (
    <nav
      ref={nav}
      tabIndex={-1}
      className="transactions__pagination"
      aria-label="Paginação de operações"
    >
      <span aria-live="polite">
        {data &&
          `Exibindo ${count ? `${offset + 1}–${offset + count}` : '0'} de ${data.page.totalElements} operações`}
      </span>
      <div>
        <button
          type="button"
          aria-label="Anterior"
          disabled={loading || current === 0}
          onClick={() => navigate(current - 1)}
        >
          <svg
            aria-hidden="true"
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="m15 6-6 6 6 6" />
          </svg>
        </button>
        {Array.from({ length: Math.min(3, pages) }, (_, i) => {
          const page = start + i;
          return (
            <button
              key={page}
              type="button"
              aria-label={`Página ${page + 1}`}
              aria-current={page === current ? 'page' : undefined}
              disabled={loading || page === current}
              onClick={() => navigate(page)}
            >
              {page + 1}
            </button>
          );
        })}
        <button
          type="button"
          aria-label="Próxima"
          disabled={loading || current + 1 >= pages}
          onClick={() => navigate(current + 1)}
        >
          <svg
            aria-hidden="true"
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="m9 6 6 6-6 6" />
          </svg>
        </button>
      </div>
      {current > 0 && current >= pages && (
        <button type="button" disabled={loading} onClick={() => navigate(0)}>
          Voltar à primeira página
        </button>
      )}
    </nav>
  );
}

function HistoryRows({
  records,
  onSelect,
}: {
  records: HistoryTransaction[];
  onSelect: (id: number) => void;
}) {
  const [menuId, setMenuId] = useState<number | null>(null);
  if (menuId !== null && !records.some(item => item.id === menuId))
    setMenuId(null);
  useEffect(() => {
    function closeMenu(event: PointerEvent) {
      if (
        event.target instanceof Element &&
        !event.target.closest('.transactions__actions')
      )
        setMenuId(null);
    }
    document.addEventListener('pointerdown', closeMenu);
    return () => document.removeEventListener('pointerdown', closeMenu);
  }, []);
  return (
    <div
      className="transactions__results"
      onKeyDown={event => {
        if (event.key !== 'Escape') return;
        if (menuId !== null) {
          document.getElementById(`transaction-actions-${menuId}`)?.focus();
          setMenuId(null);
          event.stopPropagation();
        }
      }}
    >
      <table role="table">
        <thead>
          <tr>
            <th>Tipo</th>
            <th>Ticker</th>
            <th>Data da operação</th>
            <th>Quantidade</th>
            <th>Preço unitário</th>
            <th>
              <span className="transactions__sr-only">Ações</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {records.map(item => (
            <tr
              key={item.id}
              className={`transactions__row--${item.type.toLowerCase()}`}
            >
              <td data-label="Tipo">
                <span
                  className={`transactions__badge transactions__badge--${item.type.toLowerCase()}`}
                >
                  {item.type === 'BUY' ? 'Compra' : 'Venda'}
                </span>
              </td>
              <th scope="row" data-label="Ticker">
                {item.ticker}
              </th>
              <td data-label="Data da operação">
                {formatHistoryDate(item.transactionDate)}
              </td>
              <td data-label="Quantidade">
                {formatPositionValue(item.quantity)}
              </td>
              <td className="transactions__price" data-label="Preço unitário">
                {formatHistoryMoney(item.price, item.currency)}
              </td>
              <td className="transactions__actions" data-label="Ações">
                <button
                  id={`transaction-actions-${item.id}`}
                  type="button"
                  className="transactions__icon"
                  aria-label={`Ações da operação ${item.ticker} ${item.id}`}
                  aria-expanded={menuId === item.id}
                  onClick={() =>
                    setMenuId(id => (id === item.id ? null : item.id))
                  }
                >
                  ⋮
                </button>
                {menuId === item.id && (
                  <div
                    className="transactions__menu"
                    role="group"
                    aria-label={`Ações de ${item.ticker}`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(item.id);
                        setMenuId(null);
                      }}
                    >
                      <svg
                        aria-hidden="true"
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                      >
                        <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                      Visualizar operação
                    </button>
                    <button
                      type="button"
                      className="transactions__delete"
                      disabled
                      title="Exclusão de operações ainda não disponível"
                    >
                      <svg
                        aria-hidden="true"
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                      >
                        <path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7" />
                      </svg>
                      Excluir operação
                    </button>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

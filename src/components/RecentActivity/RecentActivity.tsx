import './RecentActivity.css';
import { useTransactionHistory } from '../../hooks/useTransactionHistory';
import { formatHistoryDate, formatHistoryMoney } from '../../utils/history';

export function RecentActivity({
  walletId,
  refreshVersion = 0,
}: {
  walletId: number;
  refreshVersion?: number;
}) {
  const history = useTransactionHistory(
    walletId,
    { page: 0, size: 5 },
    refreshVersion,
  );
  return (
    <section
      className="recent-activity card"
      aria-label="Movimentações recentes"
      aria-busy={history.loading}
    >
      <h2>Movimentações recentes</h2>
      {history.loading && (
        <p role="status">Carregando movimentações recentes...</p>
      )}
      {history.error && (
        <p role="alert">
          {history.error}{' '}
          {history.data && 'Dados anteriores; podem estar desatualizados.'}{' '}
          <button onClick={history.retry}>Tentar novamente</button>
        </p>
      )}
      {history.data?.content.length === 0 && (
        <p role="status">Nenhuma movimentação recente.</p>
      )}
      {history.data && (
        <ul className="recent-activity__list">
          {history.data.content.map(item => (
            <li className="transaction" key={item.id}>
              <div>
                <strong>
                  {item.type === 'BUY' ? 'Compra' : 'Venda'} · {item.ticker}
                </strong>
                <time>{formatHistoryDate(item.transactionDate)}</time>
              </div>
              <span>
                Preço unitário {formatHistoryMoney(item.price, item.currency)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

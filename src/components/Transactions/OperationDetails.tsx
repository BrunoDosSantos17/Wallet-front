import type { HistoryTransaction } from '../../types/history';
import { formatHistoryDate, formatHistoryMoney } from '../../utils/history';
import { formatPositionValue } from '../../utils/positions';

export default function OperationDetails({
  operation,
  onClose,
}: {
  operation: HistoryTransaction;
  onClose: () => void;
}) {
  const fields = [
    ['Ticker', operation.ticker],
    ['Ativo', operation.nameAsset ?? 'Indisponível'],
    ['Quantidade', formatPositionValue(operation.quantity)],
    [
      'Preço unitário aplicado',
      formatHistoryMoney(operation.price, operation.currency),
    ],
    ['Moeda aplicada', operation.currency ?? 'Indisponível'],
    [
      'Preço unitário original',
      formatHistoryMoney(operation.originalPrice, operation.originalCurrency),
    ],
    ['Moeda original', operation.originalCurrency ?? 'Indisponível'],
    [
      'Taxa de câmbio aplicada',
      operation.exchangeRate && /^\d+(\.\d+)?$/.test(operation.exchangeRate)
        ? operation.exchangeRate.replace('.', ',')
        : 'Indisponível',
    ],
    ['Data da operação', formatHistoryDate(operation.transactionDate)],
    ['Data de registro', formatHistoryDate(operation.date)],
  ];
  return (
    <section
      className="transactions__details card"
      aria-labelledby="operation-details-title"
    >
      <span
        className={`transactions__badge transactions__badge--${operation.type.toLowerCase()}`}
      >
        {operation.type === 'BUY' ? 'Compra' : 'Venda'}
      </span>
      <p>Dados da operação selecionada · sem consulta adicional</p>
      <dl>
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <footer>
        <button type="button" onClick={onClose}>
          Fechar
        </button>
        <button
          type="button"
          className="transactions__delete"
          disabled
          title="Exclusão de operações ainda não disponível"
        >
          Excluir operação
        </button>
      </footer>
    </section>
  );
}

import type { WalletAsset } from '../../types/portfolio';
import {
  assetClassName,
  formatPositionDateTime,
  formatPositionMoney,
  formatPositionValue,
} from '../../utils/positions';

// Loaded only after choosing the menu option. All fields are the real wallet DTO;
// no detail endpoint exists and no additional network request is needed.
export default function AssetDetails({ position }: { position: WalletAsset }) {
  const fields = [
    ['Ticker', position.ticker],
    ['Nome do ativo', position.assetName || '—'],
    ['Classe', assetClassName(position.tipo)],
    ['Quantidade', formatPositionValue(position.quantity)],
    ['Moeda do custo', position.currency ?? 'Desconhecida (legado)'],
    ['Preço médio', formatPositionMoney(position.averagePrice, position.tipo, position.currency)],
    ['Custo total', formatPositionMoney(position.totalCost, position.tipo, position.currency)],
    ['Moeda da cotação', position.quoteCurrency ?? 'Não comprovada'],
    ['Preço atual', formatPositionMoney(position.currentPrice, position.tipo, position.quoteCurrency)],
    [
      'Valor de mercado',
      formatPositionMoney(position.marketValue, position.tipo, position.quoteCurrency),
    ],
    [
      'Atualização da cotação',
      formatPositionDateTime(position.lastPriceUpdate),
    ],
  ];
  return (
    <dl>
      {fields.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

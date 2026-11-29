import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import AssetDetails from './AssetDetails';

it('keeps native USD cost separate from the explicitly BRL market quote', () => {
  render(<AssetDetails position={{ticker:'TEST',assetName:'Synthetic',tipo:'STOCK',quantity:2,
    currency:'USD',averagePrice:10,totalCost:20,quoteCurrency:'BRL',currentPrice:100,marketValue:200,lastPriceUpdate:null}} />);
  const value=(label:string)=>screen.getByText(label).parentElement!.querySelector('dd')!.textContent;
  expect(value('Moeda do custo')).toBe('USD');
  expect(value('Moeda da cotação')).toBe('BRL');
  expect(value('Custo total')).toMatch(/US\$\s*20,00/);
  expect(value('Valor de mercado')).toMatch(/R\$\s*200,00/);
});

it('an explicit unknown quote has no implied BRL value or currency', () => {
  render(<AssetDetails position={{ticker:'TEST',assetName:'Synthetic',tipo:'STOCK',quantity:2,
    currency:'USD',averagePrice:10,totalCost:20,quoteCurrency:null,currentPrice:null,marketValue:null,lastPriceUpdate:null}} />);
  expect(screen.getByText('Preço atual').parentElement!.querySelector('dd')!.textContent).toBe('Indisponível');
  expect(screen.getByText('Valor de mercado').parentElement!.querySelector('dd')!.textContent).toBe('Indisponível');
});

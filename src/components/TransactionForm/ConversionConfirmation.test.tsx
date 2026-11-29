import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ConversionRequiredError, createTransaction, getTransactionExchangeRate, getTransactionOptions } from '../../api/wallet';
import { TransactionForm } from './TransactionForm';

vi.mock('../../api/wallet', async original => ({ ...await original<typeof import('../../api/wallet')>(),
  createTransaction: vi.fn(), getTransactionOptions: vi.fn(), getTransactionExchangeRate: vi.fn() }));
const post=vi.mocked(createTransaction), quote=vi.mocked(getTransactionExchangeRate), options=vi.mocked(getTransactionOptions);
const complete=vi.fn();
beforeEach(()=>{
  vi.resetAllMocks();
  options.mockResolvedValue({assetTypes:[{code:'stock',label:'Ações backend'}],currencies:[{code:'USD',label:'Dólar backend'}]});
  quote.mockResolvedValue('5.123456789');
  post.mockRejectedValueOnce(new ConversionRequiredError('Risco',3,'context-key'));
  post.mockResolvedValue({nameWallet:'A',nameAsset:'A',quantity:0.5,price:52.48,date:'2026-11-24',exchangeRate:'5.12',currency:'BRL'});
});
async function open(){
  const view=render(<TransactionForm walletId={7} onClose={vi.fn()} onComplete={complete}/>);
  await screen.findByRole('option',{name:'Dólar backend'});
  for(const [label,value] of [['Ticker','PETR4'],['Quantidade','0,5'],['Preço unitário','10.25'],['Data da operação','24112026'],['Tipo de ativo','stock'],['Moeda','USD']])
    fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)),{target:{value}});
  fireEvent.click(screen.getByRole('button',{name:'Registrar'}));
  await screen.findByRole('dialog',{name:'Confirmar conversão para BRL'});
  return view;
}

it('CURRENT displays exact preview readonly, confirmation sends consent but never trusts preview',async()=>{
  await open();
  await waitFor(()=>expect((screen.getByLabelText('Cotação USD/BRL') as HTMLInputElement).value).toBe('5.123456789'));
  expect((screen.getByLabelText('Cotação USD/BRL') as HTMLInputElement).readOnly).toBe(true);
  const dialog=screen.getByRole('dialog',{name:'Confirmar conversão para BRL'});
  const back=screen.getByRole('button',{name:'Voltar sem registrar'});
  fireEvent.keyDown(screen.getByRole('heading',{name:'Confirmar conversão para BRL'}),{key:'Tab',shiftKey:true});
  expect(document.activeElement).toBe(back);
  fireEvent.keyDown(back,{key:'Tab'});
  expect(document.activeElement).toBe(screen.getByLabelText('Cotação atual'));
  screen.getByLabelText('Ticker').focus();
  expect(document.activeElement).toBe(screen.getByRole('heading',{name:'Confirmar conversão para BRL'}));
  fireEvent.keyDown(dialog,{key:'Enter'});
  fireEvent.click(screen.getByRole('button',{name:'Confirmar conversão'}));
  await waitFor(()=>expect(complete).toHaveBeenCalledOnce());
  expect(post.mock.calls[1][0]).toMatchObject({currency:'USD',price:'10.25',quantity:'0.5',conversion:{mode:'CURRENT',positionVersion:3,operationKey:'context-key'}});
  expect(post.mock.calls[1][0].conversion?.rate).toBeUndefined();
  expect(screen.getByRole('alert').textContent).toContain('Taxa USD/BRL aplicada: 5.12');
  expect(screen.queryByRole('dialog',{name:'Confirmar conversão para BRL'})).toBeNull();
});

it('manual switches clear current preview, rejects extra places/signs and submits exact manual rate',async()=>{
  await open();
  fireEvent.click(screen.getByLabelText('Cotação atual'));
  const field=screen.getByLabelText('Cotação USD/BRL') as HTMLInputElement;
  expect(field.value).toBe(''); expect(field.readOnly).toBe(false);
  fireEvent.change(field,{target:{value:'-5'}}); expect(field.value).toBe('');
  fireEvent.change(field,{target:{value:'5,123'}}); expect(field.value).toBe('');
  fireEvent.change(field,{target:{value:'5,12'}});
  fireEvent.click(screen.getByRole('button',{name:'Confirmar conversão'}));
  await waitFor(()=>expect(complete).toHaveBeenCalledOnce());
  expect(post.mock.calls[1][0].conversion).toEqual({mode:'MANUAL',rate:'5.12',positionVersion:3,operationKey:'context-key'});
});

it.each(['Escape','backdrop','Voltar sem registrar'])('cancel %s does not submit; restores main focus and retains values',async method=>{
  await open();
  const dialog=screen.getByRole('dialog',{name:'Confirmar conversão para BRL'});
  if(method==='Escape') fireEvent.keyDown(dialog,{key:'Escape'});
  else if(method==='backdrop') fireEvent.click(dialog.parentElement!);
  else fireEvent.click(screen.getByRole('button',{name:method}));
  await act(async()=>{});
  expect(post).toHaveBeenCalledOnce(); expect(complete).not.toHaveBeenCalled();
  expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe('PETR4');
  expect(document.activeElement).toBe(screen.getByRole('heading',{name:'Registrar compra ou venda'}));
  expect(document.body.style.overflow).toBe('hidden');
});

it('quote failure retries and current→manual discards an old quote delivered after switch',async()=>{
  quote.mockRejectedValueOnce(new Error('unavailable'));
  await open();
  await screen.findByRole('button',{name:'Tentar cotação novamente'});
  let release!:(rate:string)=>void;
  quote.mockImplementationOnce(()=>new Promise(done=>{release=done;}));
  fireEvent.click(screen.getByRole('button',{name:'Tentar cotação novamente'}));
  fireEvent.click(screen.getByLabelText('Cotação atual'));
  fireEvent.change(screen.getByLabelText('Cotação USD/BRL'),{target:{value:'4.99'}});
  await act(async()=>release('9.999999'));
  expect((screen.getByLabelText('Cotação USD/BRL') as HTMLInputElement).value).toBe('4.99');
});

it('pending confirmation blocks cancel and duplicated confirms; failure retains popup and inputs',async()=>{
  let reject!:(e:Error)=>void;
  post.mockImplementationOnce(()=>Promise.reject(new ConversionRequiredError('Risco',3,'context-key')));
  // reset the queued once error above to avoid two challenges
  post.mockReset().mockRejectedValueOnce(new ConversionRequiredError('Risco',3,'context-key'))
    .mockImplementationOnce(()=>new Promise((_,fail)=>{reject=fail;}));
  await open();
  await waitFor(()=>expect((screen.getByRole('button',{name:'Confirmar conversão'}) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button',{name:'Confirmar conversão'}));
  fireEvent.click(screen.getByRole('button',{name:'Confirmando…'}));
  const dialog=screen.getByRole('dialog',{name:'Confirmar conversão para BRL'});
  fireEvent.keyDown(dialog,{key:'Escape'}); fireEvent.click(dialog.parentElement!);
  expect(post).toHaveBeenCalledTimes(2);
  await act(async()=>reject(new Error('Cotação indisponível')));
  expect(screen.getByRole('alert').textContent).toContain('Cotação indisponível');
  expect(complete).not.toHaveBeenCalled();
});

it('catalog failure has no fallback, retry uses backend options, numeric bad edits are rejected',async()=>{
  options.mockRejectedValueOnce(new Error('offline'));
  render(<TransactionForm walletId={7} onClose={vi.fn()} onComplete={complete}/>);
  await screen.findByRole('button',{name:'Tentar opções novamente'});
  expect(screen.queryByRole('option',{name:'Dólar backend'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Tentar opções novamente'}));
  await screen.findByRole('option',{name:'Dólar backend'});
  for(const [label,valid,invalid] of [['Quantidade','0,123456789012','-1'],['Quantidade','0,123456789012','1e3'],['Preço unitário','10.25','10,251'],['Preço unitário','10.25','1,2.3']]){
    const field=screen.getByLabelText(label) as HTMLInputElement;
    fireEvent.change(field,{target:{value:valid}});fireEvent.change(field,{target:{value:invalid}});expect(field.value).toBe(valid);
  }
  expect(screen.getByLabelText('Tipo de operação').textContent).toBe('CompraVenda');
});

it('late quote after wallet-key unmount cannot change or reopen the next form',async()=>{
  let release!:(value:string)=>void;
  quote.mockImplementationOnce(()=>new Promise(done=>{release=done;}));
  const view=await open();
  view.rerender(<TransactionForm key={12} walletId={12} onClose={vi.fn()} onComplete={complete}/>);
  await screen.findByRole('option',{name:'Dólar backend'});
  await act(async()=>release('9.999999'));
  expect(screen.queryByRole('dialog',{name:'Confirmar conversão para BRL'})).toBeNull();
  expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe('');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(post).toHaveBeenCalledOnce();
  expect(complete).not.toHaveBeenCalled();
});

it('paste/composition edits reject invalid text without stripping signs, while fractional digits and date masking survive',async()=>{
  render(<TransactionForm walletId={7} onClose={vi.fn()} onComplete={complete}/>);
  await screen.findByRole('option',{name:'Dólar backend'});
  const quantity=screen.getByLabelText('Quantidade') as HTMLInputElement;
  fireEvent.paste(quantity,{clipboardData:{getData:()=>'-12'}});
  // jsdom does not perform native paste editing. Deliver the resulting input
  // value explicitly; this tests the controlled-input gate, not a browser IME.
  fireEvent.change(quantity,{target:{value:'-12'}});
  expect(quantity.value).toBe('');
  fireEvent.compositionStart(quantity);
  fireEvent.change(quantity,{target:{value:'12字'}});
  fireEvent.compositionEnd(quantity);
  expect(quantity.value).toBe('');
  fireEvent.input(quantity,{target:{value:'0,125'}});
  fireEvent.keyUp(quantity,{key:'5'});
  expect(quantity.value).toBe('0,125');
  const date=screen.getByLabelText(/^Data da operação/) as HTMLInputElement;
  fireEvent.input(date,{target:{value:'29022024'}});
  expect(date.value).toBe('29/02/2024');
  fireEvent.change(date,{target:{value:'29/02/202'}});
  expect(date.value).toBe('29/02/202');
  expect(post).not.toHaveBeenCalled();
});

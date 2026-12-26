import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getWalletAssets,
  getWalletBasicInfo,
  refreshWalletBasicInfo,
} from '../api/wallet';
import type { WalletAsset, WalletBasicInfo, WalletResponse } from '../types/portfolio';

export function useWalletInfo() {
  const [selectedWallet, setSelectedWallet] = useState<WalletResponse | null>(null);
  const walletId = selectedWallet?.id ?? null;
  const [walletInfo, setWalletInfo] = useState<WalletBasicInfo | null>(null);
  const [walletAssets, setWalletAssets] = useState<WalletAsset[] | null>(null);
  const [walletInfoError, setWalletInfoError] = useState<string | null>(null);
  const [walletAssetsError, setWalletAssetsError] = useState<string | null>(null);
  const [isWalletRefreshing, setIsWalletRefreshing] = useState(true);
  const [synchronization, setSynchronization] = useState<{ walletId: number; message: string } | null>(null);
  const [synchronizingWallets, setSynchronizingWallets] = useState<number[]>([]);
  const pendingSynchronizations = useRef(new Set<number>());
  const mounted = useRef(false);
  const activeWalletId = useRef<number | null>(null);
  const selectionVersion = useRef(0);
  const request = useRef({
    version: 0,
    controller: null as AbortController | null,
  });
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const activateWallet = useCallback((wallet: WalletResponse) => {
    if (wallet.id === activeWalletId.current) return;
    activeWalletId.current = wallet.id;
    selectionVersion.current += 1;
    request.current.version += 1;
    request.current.controller?.abort();
    setSelectedWallet(wallet);
    setWalletInfo(null);
    setWalletAssets(null);
    setWalletInfoError(null);
    setWalletAssetsError(null);
    setIsWalletRefreshing(true);
    setSynchronization(null);
  }, []);

  // A completed write can call back between selection and the next render.
  function isCurrentWallet() {
    return walletId !== null && walletId === activeWalletId.current;
  }

  const refreshWalletInfo = useCallback(
    async () => {
      if (walletId === null || walletId !== activeWalletId.current) return;
      request.current.controller?.abort();
      const controller = new AbortController();
      const version = ++request.current.version;
      request.current.controller = controller;
      setIsWalletRefreshing(true);

      const [basicInfo, assets] = await Promise.allSettled([
        getWalletBasicInfo(walletId, controller.signal),
        getWalletAssets(walletId, controller.signal),
      ]);
      // Abort alone is not enough: a response may already have completed.
      if (version !== request.current.version || controller.signal.aborted)
        return;

      if (basicInfo.status === 'fulfilled') {
        setWalletInfo(basicInfo.value);
        setWalletInfoError(null);
      } else {
        setWalletInfoError('Não foi possível carregar os dados da carteira.');
      }
      if (assets.status === 'fulfilled') {
        setWalletAssets(assets.value);
        setWalletAssetsError(null);
      } else {
        setWalletAssetsError(
          'Não foi possível atualizar os ativos. Posições e contagem por classe podem estar desatualizadas ou indisponíveis.',
        );
      }
      setIsWalletRefreshing(false);
    },
    [walletId],
  );

  async function synchronizePrices() {
    if (walletId === null || walletId !== activeWalletId.current || pendingSynchronizations.current.has(walletId)) return;
    const capturedId = walletId;
    const capturedSelection = selectionVersion.current;
    pendingSynchronizations.current.add(capturedId);
    setSynchronizingWallets([...pendingSynchronizations.current]);
    setSynchronization(null);
    // Invalidate old polling before the write. A final canonical read below
    // invalidates any polling that completes during the mutation as well.
    request.current.version += 1;
    request.current.controller?.abort();
    let message: string;
    try {
      const result = await refreshWalletBasicInfo(capturedId);
      const failures = result.response.failedTickers.join(', ');
      message = result.status === 200
        ? (failures ? `Sincronização parcial. Falha em: ${failures}. Cotações anteriores preservadas.` :
          'Consulta concluída sem falhas. Ativos sem atualização elegível podem manter cotações anteriores.')
        : `Não foi possível atualizar as cotações${result.status === 504 ? ' no tempo limite' : ''}. Falha em: ${failures}. Cotações anteriores preservadas.`;
    } catch {
      message = 'Não foi possível confirmar a sincronização. Confira os dados antes de tentar novamente.';
    } finally {
      pendingSynchronizations.current.delete(capturedId);
      if (mounted.current) setSynchronizingWallets([...pendingSynchronizations.current]);
    }
    if (!mounted.current || capturedId !== activeWalletId.current || capturedSelection !== selectionVersion.current) return;
    setSynchronization({ walletId: capturedId, message });
    await refreshWalletInfo();
  }

  useEffect(() => {
    const currentRequest = request.current;
    const refresh = () => void refreshWalletInfo();
    const initialRefreshId = window.setTimeout(refresh, 0);
    const intervalId = window.setInterval(refresh, 5 * 60 * 1000);
    return () => {
      window.clearTimeout(initialRefreshId);
      window.clearInterval(intervalId);
      currentRequest.version += 1;
      currentRequest.controller?.abort();
    };
  }, [refreshWalletInfo]);

  return {
    selectedWallet,
    activateWallet,
    isCurrentWallet,
    walletInfo,
    walletAssets,
    walletInfoError,
    walletAssetsError,
    isWalletRefreshing,
    refreshWalletInfo,
    synchronizePrices,
    isSynchronizing: walletId !== null && synchronizingWallets.includes(walletId),
    synchronizationMessage: synchronization?.walletId === walletId ? synchronization.message : null,
  };
}

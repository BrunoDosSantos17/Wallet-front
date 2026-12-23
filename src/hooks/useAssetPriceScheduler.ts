import { useCallback, useEffect, useRef, useState } from 'react';
import { getAssetPriceScheduler, setAssetPriceScheduler } from '../api/wallet';
import { AssetPriceSchedulerAction } from '../types/scheduler';

// Global to this backend instance, never reset by a wallet selection.
export function useAssetPriceScheduler() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const busy = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    getAssetPriceScheduler(controller.signal).then(state => {
      if (!controller.signal.aborted) setEnabled(state.enabled);
    }).catch(() => {
      if (!controller.signal.aborted) setError('Não foi possível consultar a atualização automática.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => { mounted.current = false; controller.abort(); };
  }, [attempt]);

  const retry = useCallback(() => {
    if (busy.current) return;
    setLoading(true);
    setError(null);
    setAttempt(value => value + 1);
  }, []);

  async function toggle() {
    if (busy.current || loading || error || enabled === null) return;
    busy.current = true;
    setUpdating(true);
    setError(null);
    let commandFailed = false;
    try {
      // Text is an acknowledgment, not a canonical boolean state.
      await setAssetPriceScheduler(enabled ? AssetPriceSchedulerAction.Deactivate : AssetPriceSchedulerAction.Activate);
    } catch {
      commandFailed = true;
    }
    try {
      const state = await getAssetPriceScheduler();
      if (mounted.current) {
        setEnabled(state.enabled);
        if (commandFailed) setError('Não foi possível confirmar o comando. Estado remoto consultado novamente.');
      }
    } catch {
      if (mounted.current) setError('Estado atual não confirmado. Consulte novamente antes de alterar.');
    } finally {
      busy.current = false;
      if (mounted.current) setUpdating(false);
    }
  }

  return { enabled, loading, updating, error, retry, toggle };
}

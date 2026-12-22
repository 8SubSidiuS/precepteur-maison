'use client';

import { useCallback, useLayoutEffect, useRef } from 'react';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { captureParentActivity } from '@/ui/lib/parentLock';

/** Une lecture commencée dans une page ne peut agir après sa fermeture ou un changement de profil. */
export function useBackupOperationGuard(onInvalidate?: () => void) {
  const onInvalidateRef = useRef(onInvalidate);
  onInvalidateRef.current = onInvalidate;
  const mounted = useRef(false);
  const pageActive = useRef(false);
  const profileEpoch = useRef(0);
  const lifecycleEpoch = useRef(0);
  useLayoutEffect(() => {
    mounted.current = true;
    pageActive.current = true;
    // A new committed engagement never adopts a pre-layout or retired capture.
    lifecycleEpoch.current += 1;
    let hidden = false;
    const onHide = () => {
      if (!mounted.current || !pageActive.current) return;
      hidden = true; pageActive.current = false; lifecycleEpoch.current += 1;
      onInvalidateRef.current?.();
    };
    const onShow = () => {
      if (!mounted.current || !hidden) return;
      // Reopen for new explicit captures only, never resume the old operation.
      hidden = false; lifecycleEpoch.current += 1; pageActive.current = true;
    };
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    const unsubscribe = useFamilyStore.subscribe((next, previous) => {
      if (next.activeProfileId !== previous.activeProfileId || next.parentPin !== previous.parentPin) { profileEpoch.current += 1; onInvalidateRef.current?.(); }
    });
    return () => {
      mounted.current = false; pageActive.current = false; hidden = false;
      profileEpoch.current += 1; lifecycleEpoch.current += 1;
      unsubscribe(); window.removeEventListener('pagehide', onHide); window.removeEventListener('pageshow', onShow);
    };
  }, []);
  const capture = useCallback(() => {
    const capturedProfile = profileEpoch.current, capturedLifecycle = lifecycleEpoch.current;
    const parentSession = captureParentActivity();
    return () => mounted.current && pageActive.current && profileEpoch.current === capturedProfile
      && lifecycleEpoch.current === capturedLifecycle && parentSession();
  }, []);
  // Une restauration réussie suit le profil restauré : ce changement attendu ne doit pas masquer son résultat.
  const captureCompletion = useCallback(() => {
    const capturedLifecycle = lifecycleEpoch.current;
    const parentSession = captureParentActivity();
    return () => mounted.current && pageActive.current && lifecycleEpoch.current === capturedLifecycle && parentSession();
  }, []);
  return { capture, captureCompletion };
}

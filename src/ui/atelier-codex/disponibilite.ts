import { useCallback, useEffect, useRef, useState } from 'react';

export const ATELIER_API = '/api/atelier-codex';
const DELAI_ACTUALISATION = 30_000;

export function useDisponibiliteCodex(enfant: string | null, api = ATELIER_API, ponctuel = false) {
  const [disponiblePour, setDisponiblePour] = useState<string | null>(null);
  const [verified, setVerified] = useState<string | null>(null);
  const accesCourant = useRef<string | null>(null);
  const verification = useRef<AbortController | null>(null);

  const retirerAcces = useCallback(() => {
    verification.current?.abort();
    verification.current = null;
    accesCourant.current = null;
    setDisponiblePour(null);
    setVerified(null);
  }, []);

  const verifier = useCallback(async () => {
    verification.current?.abort();
    if (!enfant || !navigator.onLine) {
      retirerAcces();
      return;
    }

    const controller = new AbortController();
    verification.current = controller;
    let disponible = false;
    let answered = false;
    try {
      const reponse = await fetch(`${api}?child=${encodeURIComponent(enfant)}`, {
        cache: 'no-store', signal: controller.signal,
      });
      const statut: unknown = reponse.ok ? await reponse.json() : null;
      answered = Boolean(statut && typeof statut === 'object' && 'available' in statut && typeof statut.available === 'boolean');
      disponible = Boolean(statut && typeof statut === 'object' &&
        'available' in statut && statut.available === true);
    } catch {
      // La prochaine vérification pourra rétablir l’accès après une panne.
    }
    if (verification.current !== controller) return;
    verification.current = null;
    accesCourant.current = disponible ? enfant : null;
    setDisponiblePour(accesCourant.current);
    setVerified(answered ? enfant : null);
  }, [api, enfant, retirerAcces]);

  useEffect(() => {
    retirerAcces();
    if (!enfant) return;
    void verifier();
    const verifierSiVisible = () => {
      if (document.visibilityState === 'visible') void verifier();
    };
    window.addEventListener('online', verifier);
    window.addEventListener('offline', retirerAcces);
    let intervalle: number | undefined;
    if (!ponctuel) {
      window.addEventListener('focus', verifierSiVisible);
      window.addEventListener('pageshow', verifierSiVisible);
      document.addEventListener('visibilitychange', verifierSiVisible);
      intervalle = window.setInterval(verifierSiVisible, DELAI_ACTUALISATION);
    }
    return () => {
      window.removeEventListener('online', verifier);
      window.removeEventListener('offline', retirerAcces);
      window.removeEventListener('focus', verifierSiVisible);
      window.removeEventListener('pageshow', verifierSiVisible);
      document.removeEventListener('visibilitychange', verifierSiVisible);
      window.clearInterval(intervalle);
      verification.current?.abort();
      verification.current = null;
      accesCourant.current = null;
    };
  }, [enfant, retirerAcces, verifier, ponctuel]);

  return {
    verified: enfant !== null && verified === enfant,
    disponible: enfant !== null && disponiblePour === enfant,
    peutEnvoyer: () => enfant !== null && accesCourant.current === enfant && navigator.onLine,
    retirerAcces,
    verifier,
  };
}

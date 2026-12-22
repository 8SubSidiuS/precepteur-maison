'use client';

import { ArrowLeft, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cartableRepository, type StoredPdfMetadata } from '@/stores/cartable';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { Button, ButtonLink, Card, PageHeader } from '@/ui/kit';
import { CopyStatus, useCopyStates } from './CopyStatus';
import { useCartablePdfs } from './useCartablePdfs';
import { downloadPdfBytes, pdfBlob } from './pdf-files';

type LoadedPdf = { ownerId: string; id: string; metadata: StoredPdfMetadata; bytes: Uint8Array; url: string };
type LoadState = { ownerId: string | null; id: string; status: 'loading' | 'missing' | 'error' | 'ready' };

/** Lit les octets conservés : l’ouverture ne refait jamais le devoir ni son PDF. */
export function CartablePdfReader({ id }: { id: string }) {
  const ownerId = useFamilyStore((s) => s.activeProfileId);
  const { files } = useCartablePdfs();
  const statuses = useCopyStates(files);
  const [retry, setRetry] = useState(0);
  const [loaded, setLoaded] = useState<LoadedPdf | null>(null);
  const [state, setState] = useState<LoadState>({ ownerId, id, status: 'loading' });
  const [downloadMessage, setDownloadMessage] = useState<string | null>(null);
  const current = loaded?.ownerId === ownerId && loaded.id === id ? loaded : null;
  const status = state.ownerId === ownerId && state.id === id ? state.status : 'loading';

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setLoaded(null);
    setDownloadMessage(null);
    setState({ ownerId, id, status: ownerId ? 'loading' : 'missing' });
    if (!ownerId) return;
    const requestedOwner = ownerId;
    const unsubscribe = useFamilyStore.subscribe((next, previous) => {
      if (next.activeProfileId !== previous.activeProfileId) {
        cancelled = true;
        if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
        setLoaded(null);
        setDownloadMessage(null);
        setRetry((value) => value + 1);
      }
    });
    void cartableRepository.get(requestedOwner, id).then((saved) => {
      if (cancelled || useFamilyStore.getState().activeProfileId !== requestedOwner) return;
      if (!saved || saved.metadata.ownerId !== requestedOwner) {
        setState({ ownerId: requestedOwner, id, status: 'missing' });
        return;
      }
      objectUrl = URL.createObjectURL(pdfBlob(saved.bytes));
      setLoaded({ ownerId: requestedOwner, id, metadata: saved.metadata, bytes: saved.bytes, url: objectUrl });
      setState({ ownerId: requestedOwner, id, status: 'ready' });
    }).catch(() => {
      if (!cancelled && useFamilyStore.getState().activeProfileId === requestedOwner) {
        setState({ ownerId: requestedOwner, id, status: 'error' });
      }
    });
    return () => {
      cancelled = true;
      unsubscribe();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [ownerId, id, retry]);

  const download = () => {
    if (!current || useFamilyStore.getState().activeProfileId !== current.ownerId) return;
    try {
      downloadPdfBytes(current.bytes, current.metadata.filename);
      setDownloadMessage('Téléchargement lancé. Ton PDF arrive dans le dossier « Téléchargements ».');
    } catch {
      setDownloadMessage('Le téléchargement n’a pas pu démarrer. Tu peux réessayer.');
    }
  };

  return (
    <div className="min-w-0 space-y-5">
      <ButtonLink href="/moi/cartable" variant="ghost" icon={<ArrowLeft />}>Mon cartable</ButtonLink>
      <PageHeader title={current?.metadata.title ?? 'Mon PDF'} lead={current ? 'C’est la copie gardée dans ton cartable. Elle ne change plus.' : undefined} />
      {status === 'loading' ? <p role="status">J’ouvre ton PDF…</p> : null}
      {status === 'missing' ? (
        <Card tone="plain" className="space-y-3"><p role="status">Ce PDF n’est pas dans ton cartable, sur cet appareil.</p><ButtonLink href="/moi/cartable">Voir mon cartable</ButtonLink></Card>
      ) : null}
      {status === 'error' ? (
        <Card tone="plain" className="space-y-3"><p role="alert">Je n’arrive pas à ouvrir ce PDF pour le moment.</p><Button onClick={() => setRetry((value) => value + 1)}>Réessayer</Button></Card>
      ) : null}
      {current && status === 'ready' ? (
        <>
          <CopyStatus file={current.metadata} statuses={statuses}/>
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <Button icon={<Download />} onClick={download}>Télécharger le PDF</Button>
            <p className="min-w-0 break-all text-sm text-ink-soft">{current.metadata.filename}</p>
          </div>
          {downloadMessage ? <p role="status" className="text-sm text-ink-soft">{downloadMessage}</p> : null}
          <p className="text-sm text-ink-soft">Si l’aperçu ne s’affiche pas, télécharge le PDF pour l’ouvrir sur ton appareil.</p>
          <iframe title={`Aperçu PDF : ${current.metadata.title}`} src={current.url} className="h-[72vh] min-h-[400px] w-full min-w-0 rounded-card border border-line bg-raised" />
        </>
      ) : null}
    </div>
  );
}

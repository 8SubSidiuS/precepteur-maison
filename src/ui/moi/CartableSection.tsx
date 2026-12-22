'use client';

/** Documents PDF conservés sur cet appareil, et anciens repères qui ne contenaient qu’un nom. */
import { Check, Copy, Download, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import { cartableRepository } from '@/stores/cartable';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useByAge } from '@/ui/age';
import { Button, ButtonLink, Card, IconButton, SUBJECTS, SubjectBadge } from '@/ui/kit';
import { describeFile, filterFiles, groupBySubject } from './cartable';
import { formatDay } from './exploits';
import { downloadPdfBytes } from './pdf-files';
import { FirstStep } from '@/ui/kit/FirstStep';
import { TableCartable } from './Illustrations';
import { useRechercheCartable } from './RechercheCartable';
import { SectionShell } from './SectionShell';
import { CopyStatus, useCopyStates } from './CopyStatus';
import { useCartablePdfs } from './useCartablePdfs';

const ORDER = Object.keys(SUBJECTS) as SubjectBridgeColor[];

export function CartableSection() {
  const legacyFiles = usePrecepteurStore((s) => s.cartableFiles);
  const { ownerId, files: pdfs, loading, error, reload } = useCartablePdfs();
  const statuses = useCopyStates(pdfs);
  const byAge = useByAge();
  const { query, rayon, changer } = useRechercheCartable();
  const [copied, setCopied] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const [download, setDownload] = useState<{ ownerId: string; id: string; pending: boolean; message: string | null } | null>(null);
  const currentDownload = download?.ownerId === ownerId ? download : null;
  const ownerEpoch = useRef(0);
  const copyTimeout = useRef<number | undefined>(undefined);
  useEffect(() => {
    const unsubscribe = useFamilyStore.subscribe((next, previous) => {
      if (next.activeProfileId !== previous.activeProfileId) {
        ownerEpoch.current += 1;
        window.clearTimeout(copyTimeout.current);
        setCopied(null);
        setCopyFailed(false);
        setDownload(null);
      }
    });
    return () => { ownerEpoch.current += 1; window.clearTimeout(copyTimeout.current); unsubscribe(); };
  }, []);

  const files = useMemo(() => [
    ...pdfs.map((pdf) => ({
      ...pdf, displayLabel: pdf.title, normalizedPdfFilename: pdf.filename, kind: 'pdf' as const,
    })),
    ...legacyFiles.map((file) => ({ ...file, kind: 'legacy' as const })),
  ], [pdfs, legacyFiles]);
  const rayons = useMemo(() => [...new Set(files.map(f => f.subjectBridgeColor))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)), [files]);
  const actif = rayons.some(s => s === rayon) ? rayon : '';
  const groupesFiltres = useMemo(
    () => groupBySubject(filterFiles(files, query, (s) => SUBJECTS[s as SubjectBridgeColor]?.label ?? s), ORDER),
    [files, query]
  );
  const groups = actif ? groupesFiltres.filter(g => g.subject === actif) : groupesFiltres;
  const shown = groups.reduce((sum, g) => sum + g.files.length, 0);

  const copy = async (id: string, name: string) => {
    const requestedOwner = ownerId;
    const epoch = ownerEpoch.current;
    setCopyFailed(false);
    try {
      await navigator.clipboard.writeText(name);
      if (ownerEpoch.current !== epoch || useFamilyStore.getState().activeProfileId !== requestedOwner) return;
      setCopied(id);
      window.clearTimeout(copyTimeout.current);
      copyTimeout.current = window.setTimeout(() => setCopied(null), 1800);
    } catch {
      if (ownerEpoch.current === epoch && useFamilyStore.getState().activeProfileId === requestedOwner) setCopyFailed(true);
    }
  };

  const downloadFile = async (id: string) => {
    if (!ownerId) return;
    const requestedOwner = ownerId;
    const epoch = ownerEpoch.current;
    setDownload({ ownerId: requestedOwner, id, pending: true, message: null });
    try {
      const saved = await cartableRepository.get(requestedOwner, id);
      if (ownerEpoch.current !== epoch || useFamilyStore.getState().activeProfileId !== requestedOwner) return;
      if (!saved || saved.metadata.ownerId !== requestedOwner) throw new Error('missing');
      downloadPdfBytes(saved.bytes, saved.metadata.filename);
      setDownload({ ownerId: requestedOwner, id, pending: false, message: 'Téléchargement lancé. Ton PDF arrive dans le dossier « Téléchargements ».' });
    } catch {
      if (ownerEpoch.current !== epoch || useFamilyStore.getState().activeProfileId !== requestedOwner) return;
      setDownload({ ownerId: requestedOwner, id, pending: false, message: 'Je n’ai pas pu télécharger ce PDF. Réessaie, ou retourne au devoir pour garder un nouveau PDF.' });
    }
  };

  const howToKeep = (
    <details className="child-options">
      <summary>Comment garder un devoir ici ?</summary>
      <ol className="list-decimal space-y-2 pl-6">
        <li>Après la correction, choisis « Cahier ou PDF ».</li>
        <li>Ouvre « Imprimer ou garder un PDF ».</li>
        <li>Choisis « Garder le PDF dans mon cartable ».</li>
      </ol>
    </details>
  );

  return (
    <SectionShell title="Mon cartable" lead={loading || error || pdfs.length ? files.length ? "Retrouve ici les devoirs enregistrés en PDF sur cet appareil. Tu peux les relire ou en télécharger une copie." : "Tes devoirs en PDF sur cet appareil." : files.length ? "Ces devoirs n’ont pas été gardés en PDF sur cet appareil. Il reste seulement leur titre." : "Tes devoirs en PDF sur cet appareil."}>
      {!loading && !error && files.length > 0 && <TableCartable copie={copied} copier={copy} pieces={groups.flatMap(g => g.files).slice(0, 3).map(f => ({
        id: f.id, kind: f.kind, titre: f.kind === 'pdf' ? f.title : describeFile(f).title, nom: f.normalizedPdfFilename,
      }))} />}
      {loading ? <p role="status" className="text-ink-soft">J’ouvre ton cartable…</p> : null}
      {error ? (
        <Card tone="plain" className="space-y-3">
          <p role="alert">{error}</p>
          <Button onClick={reload}>Réessayer</Button>
        </Card>
      ) : null}
      {!loading && !error && files.length === 0 ? (
        <FirstStep scene="cartable" actions={<>
          <ButtonLink href="/missions" variant="primary">Voir mes devoirs</ButtonLink>
          <ButtonLink href="/dojo" variant="ghost">
            {byAge({ explorateur: 'Apprendre à ranger mes fichiers', aventurier: 'Apprendre à ranger mes fichiers', pilote: 'Ranger mes fichiers au Permis PC' })}
          </ButtonLink>
        </>}>
          <h2>
            {byAge({ explorateur: 'Ton cartable est vide.', aventurier: 'Ton cartable est vide pour l’instant.', pilote: 'Cartable vide.' })}
          </h2>
          {howToKeep}
        </FirstStep>
      ) : null}
      {files.length > 0 ? (
        <>
          {rayons.length > 1 && <div className="moi-intercalaires" role="group" aria-label="Rayons du cartable">
            <button type="button" aria-pressed={!actif} onClick={() => changer(query, '')}>Tout le cartable</button>
            {rayons.map(subject => <button type="button" key={subject} aria-pressed={actif === subject}
              onClick={() => changer(query, subject)}>{SUBJECTS[subject]?.label ?? subject}</button>)}
          </div>}
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
            <input type="search" aria-label="Chercher dans mon cartable" placeholder="Chercher un titre ou une matière" value={query} autoComplete="off" onChange={(e) => changer(e.target.value, actif)} className="tap w-full rounded-btn border-2 border-line bg-raised pl-12 pr-4 text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none" />
          </div>
          <p aria-live="polite" className="text-[0.88rem] text-ink-soft">
            {query.trim() || actif
              ? shown === 0 ? 'Rien trouvé. Essaie un autre mot.' : `${shown} résultat${shown > 1 ? 's' : ''}`
              : `${pdfs.length} PDF conservé${pdfs.length > 1 ? 's' : ''}${legacyFiles.length ? ` · ${legacyFiles.length} titre${legacyFiles.length > 1 ? 's' : ''} sans PDF` : ''}`}
          </p>
          {!loading && !error && pdfs.length === 0 && howToKeep}
          {shown === 0 && (query || actif) && <Button variant="ghost" size="sm" onClick={() => changer('', '')}>Revoir tout le cartable</Button>}
          {copyFailed ? (
            <p role="status" className="text-[0.88rem] font-medium text-hint">
              Je n’ai pas pu copier le nom ici. Il est écrit sous chaque titre : tu peux le recopier.
            </p>
          ) : null}
          {currentDownload?.message && !groups.some(g => g.files.some(f => f.kind === 'pdf' && f.id === currentDownload.id)) &&
            <p role="status" className="text-sm text-ink-soft">{currentDownload.message}</p>}

          <div className="grid grid-cols-1 gap-5">
            {groups.map((group) => {
              const subject = group.subject as SubjectBridgeColor;
              return (
                <section key={group.subject} aria-label={SUBJECTS[subject]?.label ?? group.subject} className="min-w-0 space-y-2">
                  <SubjectBadge subject={subject} />
                  <ul className="divide-y divide-line/60 overflow-hidden rounded-card border border-line/60 bg-raised">
                    {group.files.map((file) => {
                      const info = file.kind === 'pdf' ? { title: file.title, dateIso: file.createdAt.slice(0, 10) } : describeFile(file);
                      return (
                        <li key={`${file.kind}-${file.id}`} className="moi-document min-w-0 space-y-3 px-4 py-4">
                          <div className="flex min-w-0 items-start gap-2">
                            <img className="moi-piece" alt="" width={52} height={38} src={`/illustrations/gouache-v1/moi-${file.kind === 'pdf' ? 'feuillet' : 'repere'}.webp`} />
                            <div className="min-w-0 flex-1">
                              <p className="break-words font-semibold text-ink">{info.title}</p>
                              {file.kind === 'pdf' && <CopyStatus file={file} statuses={statuses}/>}
                              <p className="break-all text-[0.82rem] text-ink-soft">{formatDay(info.dateIso)} · {file.normalizedPdfFilename}</p>
                              {file.kind === 'legacy' ? <p className="mt-1 text-[0.82rem] text-ink-soft">Seul le titre a été gardé. Le PDF n’est pas sur cet appareil.</p> : null}
                            </div>
                            <IconButton label={copied === file.kind + file.id ? 'Nom copié' : `Copier le nom du fichier ${info.title}`} icon={copied === file.kind + file.id ? <Check className="text-kelp" /> : <Copy />} onClick={() => copy(file.kind + file.id, file.normalizedPdfFilename)} />
                          </div>
                          {copied === file.kind + file.id && <p role="status" className="moi-panneau text-sm font-semibold text-ink">Nom copié</p>}
                          {file.kind === 'pdf' && currentDownload?.id === file.id && currentDownload.message &&
                            <p role="status" className="moi-panneau text-sm text-ink-soft">{currentDownload.message}</p>}
                          {file.kind === 'pdf' ? (
                            <div className="flex flex-wrap gap-3">
                              <ButtonLink href={`/moi/cartable/${encodeURIComponent(file.id)}`} size="sm" ariaLabel={`Ouvrir le PDF ${info.title}`}>Ouvrir</ButtonLink>
                              <Button size="sm" icon={<Download />} aria-label={`Télécharger le PDF ${info.title}`} disabled={Boolean(currentDownload?.pending)} onClick={() => downloadFile(file.id)}>
                                {currentDownload?.id === file.id && currentDownload.pending ? 'Préparation…' : 'Télécharger'}
                              </Button>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        </>
      ) : null}
    </SectionShell>
  );
}

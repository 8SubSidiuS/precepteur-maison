'use client';

import { ParentReminders } from '@/ui/rappels/Parents';
import { ReturnLink } from '@/ui/shell/ReturnLink';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useRouter } from 'next/navigation';
import { Button, ButtonLink, Card, PageHeader } from '@/ui/kit';
import { feedbackStatus } from '@/shared/agent/draft-feedback';
import { DraftReview, type ViewDraft } from '@/ui/agent/AgentScreen';
import { AgentHttpError } from '@/ui/agent/client';
import type { DraftAudioLoader } from '@/ui/agent/DraftPronunciations';
import { ParentGate } from '@/ui/shell/ParentShell';
import { InstallSection } from '@/ui/parents/reglages/InstallSection';
import { SiteSignInBanner } from '@/ui/pwa/SiteSignInBanner';
import { activateProfile, createChildProfile } from '@/stores/profiles';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { familyFetch } from './shared-client';
import type { FamilyInvitation } from '@/server/famille/sharing';
import { errorMessage } from '@/shared/errorMessage';

type Child = { key: string; name: string };
type SharedData = { name: string; children: Child[]; drafts: (ViewDraft & { audioWithdrawn?: boolean })[] };
type InviteView = { invitation: Omit<FamilyInvitation, 'accountId' | 'emailHash' | 'requestId'>; children: Child[] };
const date = (at: number) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long' }).format(at);
const accessDenied = (error: unknown): error is AgentHttpError =>
  error instanceof AgentHttpError && (error.status === 401 || error.status === 403);

type Selection = { child: string; draftId: string };
type FamilyCursor = Selection & { invitationId: string; linkedChild: string | null };
const pendingInvitation = (invite: InviteView) => ['sent', 'uncertain', 'preparing'].includes(invite.invitation.status);
const canAccept = (invite: InviteView) => pendingInvitation(invite) && invite.invitation.expiresAt > Date.now();
const expiredInvitation = (invite: InviteView): InviteView => ({
  invitation: { ...invite.invitation, status: 'expired' }, children: [],
});
function activeLinkedChild(): string | null {
  const profile = selectActiveProfile(useFamilyStore.getState());
  return profile && !profile.demo ? profile.syncChildKey ?? null : null;
}

export function FamilySharedScreen({ request = familyFetch }: { request?: typeof familyFetch }) {
  const cursor = useRef<FamilyCursor | null>(null);
  const generation = useRef(0);
  const [visit, setVisit] = useState<number | null>(0);
  useEffect(() => {
    let away = false;
    const hide = () => { away = true; generation.current++; setVisit(null); };
    const resume = () => {
      if (document.visibilityState === 'hidden') return;
      away = false;
      setVisit(++generation.current);
    };
    const onVisibility = () => { if (document.visibilityState === 'hidden') hide(); else if (away) resume(); };
    // Le sélecteur et les dialogues natifs peuvent prendre le focus. Garder leurs contrôles montés,
    // mais empêcher qu’une ancienne confirmation poursuive son action avant le retour du parent.
    const onBlur = () => { if (!away) generation.current++; away = true; };
    const onFocus = () => { if (away) resume(); };
    const onShow = (event: PageTransitionEvent) => { if (event.persisted) resume(); };
    const onBack = () => { if (window.location.pathname === '/famille') resume(); };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', onShow);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    window.addEventListener('popstate', onBack);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('popstate', onBack);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  // Un onglet peut revenir avec les cookies d’un autre compte. Seuls les identifiants de navigation
  // sont repris dans la nouvelle vue ; les données et la confirmation de relecture viennent de cette visite.
  return visit === null ? null : <FamilySharedView key={visit} request={request} cursor={cursor} generation={generation} visit={visit} />;
}

function FamilySharedView({ request, cursor, generation, visit }: {
  request: typeof familyFetch; cursor: RefObject<FamilyCursor | null>; generation: RefObject<number>; visit: number;
}) {
  const router = useRouter();
  const [invite, setInvite] = useState<InviteView | null>(null), [data, setData] = useState<SharedData | null>(null);
  const [invitationId, setInvitationId] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [note, setNote] = useState('');
  const [{ child, draftId }, setSelection] = useState<Selection>({ child: '', draftId: '' });
  const review = useRef<HTMLDivElement>(null);
  const alive = useRef(true);
  const isCurrent = useCallback(() => alive.current && generation.current === visit, [generation, visit]);
  const retryRead = useRef<(() => Promise<void>) | null>(null);
  const latestSpaceRead = useRef(0);
  const access = useRef<{ readId: number; denial: AgentHttpError | null }>({ readId: 0, denial: null });
  const sharedRequest = useCallback(<T = Record<string, unknown>,>(...args: Parameters<typeof familyFetch<T>>) => {
    const readId = latestSpaceRead.current;
    const denialAtStart = access.current.denial;
    if (!isCurrent()) return Promise.reject(new DOMException('Vue fermée', 'AbortError'));
    return request<T>(...args).then(value => {
      if (!isCurrent()) throw new DOMException('Vue fermée', 'AbortError');
      // Une association ou une confirmation antérieure au refus ne doit plus déclencher de navigation ni d’envoi.
      if (access.current.denial && access.current.denial !== denialAtStart) throw access.current.denial;
      return value;
    }, error => {
      if (isCurrent() && readId >= access.current.readId && accessDenied(error)) {
        // Une ancienne lecture en vol ne peut pas rouvrir un espace dont le serveur vient de refuser l’accès.
        access.current = { readId: ++latestSpaceRead.current, denial: error };
        setData(null); setInvite(null); setSelection({ child: '', draftId: '' }); setNote('');
        cursor.current = null;
        retryRead.current = null;
        setError(error.message);
      }
      throw error;
    });
  }, [cursor, isCurrent, request]);
  const load = useCallback(async (detailId?: string, opening?: Selection) => {
    const readId = ++latestSpaceRead.current;
    const path = detailId ? `espace?${new URLSearchParams({ draft_id: detailId })}` : 'espace';
    const next = await sharedRequest<SharedData>(path);
    // Only the requested draft has complete detail data in this response.
    if (!isCurrent() || readId !== latestSpaceRead.current) return;
    access.current.readId = readId;
    setData(next); setInvite(null); setError('');
    const activeKey = activeLinkedChild();
    const linked = next.children.find(c => c.key === activeKey);
    const changed = linked && cursor.current && linked.key !== cursor.current.linkedChild;
    setSelection(current => {
      const wanted = opening ?? current;
      const child = changed ? linked.key : next.children.find(c => c.key === wanted.child)?.key ?? linked?.key ?? next.children[0]?.key ?? '';
      const listed = wanted.child === child && wanted.draftId === detailId && next.drafts.some(d => d.id === detailId && d.child === child);
      return { child, draftId: listed ? wanted.draftId : '' };
    });
  }, [cursor, isCurrent, sharedRequest]);
  const readEntry = useCallback(async (id: string | null) => {
    if (id) {
      const preview = await request<InviteView>(`invitation?id=${encodeURIComponent(id)}`);
      if (!isCurrent()) return;
      if (preview.invitation.status !== 'accepted') {
        setData(null);
        setInvite(preview);
        return;
      }
    }
    const position = cursor.current;
    if (position && position.invitationId === (id ?? '')) {
      const linked = activeLinkedChild();
      const changed = linked && linked !== position.linkedChild && linked !== position.child;
      await load(changed ? undefined : position.draftId, position);
    } else {
      const query = new URLSearchParams(window.location.search);
      const draftId = query.get('devoir'), child = query.get('child');
      if (draftId && child) await load(draftId, { child, draftId });
      else await load();
    }
  }, [cursor, isCurrent, load, request]);
  useEffect(() => {
    alive.current = true;
    const id = new URLSearchParams(window.location.search).get('invitation');
    setInvitationId(id ?? '');
    const start = () => readEntry(id);
    void start().catch(e => {
      if (isCurrent()) {
        retryRead.current = start;
        setError(errorMessage(e, 'Cette page n’a pas pu s’ouvrir. Réessayez dans un instant.'));
      }
    });
    return () => { alive.current = false; };
  }, [isCurrent, readEntry]);
  useEffect(() => {
    if (data) cursor.current = { invitationId, child, draftId, linkedChild: activeLinkedChild() };
  }, [child, cursor, data, draftId, invitationId]);
  useEffect(() => {
    if (!invite || !pendingInvitation(invite)) return;
    const timer = window.setTimeout(() => {
      setInvite(current => current === invite ? expiredInvitation(invite) : current);
    }, Math.max(0, invite.invitation.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [invite]);
  useEffect(() => { if (draftId) review.current?.focus(); }, [draftId]);
  useEffect(() => {
    // The parents' icon opens this shared space, without changing the child's installed application.
    const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const previous = manifest?.getAttribute('href');
    manifest?.setAttribute('href', '/manifest-parents.json');
    return () => { if (manifest && previous) manifest.setAttribute('href', previous); };
  }, []);
  const run = async (task: () => Promise<void>, readOnError = () => load(draftId)) => {
    if (busy || !isCurrent()) return; setBusy(true); setError('');
    try { await task(); } catch (e) {
      if (isCurrent()) {
        retryRead.current = accessDenied(e) ? (invitationId && !data ? () => readEntry(invitationId) : null) : readOnError;
        setError(errorMessage(e, 'Cette action n’a pas marché. Vérifiez votre connexion à Internet, puis réessayez.'));
      }
    }
    finally { if (isCurrent()) setBusy(false); }
  };
  const read = (task: () => Promise<void>) => void run(task, task);
  const ouvrirCours = (id: string) => read(() => load(id, { child, draftId: id }));
  const loadAudio: DraftAudioLoader = (id, version, clip, signal) => {
    const query = new URLSearchParams({ draft_id: id, version: String(version), clip });
    return sharedRequest<Blob>(`draft-audio?${query}`, undefined, signal, response => {
      if (response.headers.get('Content-Type') !== 'audio/mpeg') throw new Error('Le son n’a pas pu être lu. Réessayez plus tard.');
      return response.blob();
    });
  };
  const openParentPage = (selected: Child, href: string) => void run(async () => {
    await sharedRequest('pair', {});
    if (!isCurrent()) return;
    const family = useFamilyStore.getState();
    const active = selectActiveProfile(family);
    const existing = active?.syncChildKey === selected.key && !active.demo
      ? active
      : family.profiles.find(p => !p.demo && p.syncChildKey === selected.key);
    const id = existing?.id ?? createChildProfile();
    if (!existing) useProfileStore.getState().setChildName(selected.name);
    else if (id !== family.activeProfileId) activateProfile(id);
    useFamilyStore.getState().patchProfileSync(id, { syncChildKey: selected.key, syncLegacyDefault: false });
    router.push(href);
  });
  const errorPanel = error ? <Card className="family-retry space-y-3 p-5" role="alert"><p>{error}</p>
    <div className="flex flex-wrap gap-3"><Button variant="secondary" disabled={busy} onClick={() => read(retryRead.current ?? load)}>Recharger</Button>
      <ButtonLink variant="ghost" href={`/auth/connexion?suite=${encodeURIComponent(`/famille${invitationId ? `?invitation=${invitationId}` : ''}`)}`}>Me connecter</ButtonLink>
      <ButtonLink variant="ghost" href="/parents/famille">Je gère la famille</ButtonLink></div>
  </Card> : null;

  if (!data) return <main className="family-access mx-auto min-h-dvh max-w-2xl space-y-6 px-4 py-10">
    <ReturnLink href="/?base=1">Accueil</ReturnLink>
    <PageHeader title="Bienvenue dans Précepteur" lead="Précepteur aide les enfants à faire leurs devoirs et à apprendre leurs leçons. Chaque adulte les accompagne avec son propre compte." />
    {errorPanel}
    {invite ? <Card className="space-y-5 p-6">
      {canAccept(invite) ? <>
        <h2 className="font-display text-2xl">{invite.invitation.inviterName} vous invite à l’aider</h2>
        {invite.children.length > 0 ? <p>{invite.children.length > 1 ? 'Enfants à accompagner' : 'Enfant à accompagner'} : {invite.children.map(c => c.name).join(', ')}.</p> : null}
        <p>Vous pourrez faire les mêmes choses que {invite.invitation.inviterName} : relire les cours, préparer des devoirs, changer les réglages. Si vous utilisez Claude, une IA, vous pourrez aussi le relier. Seul le responsable de la famille peut inviter d’autres personnes. Personne ne peut retirer son accès.</p>
        <p className="text-sm text-ink-soft">Votre adresse mail sert à vous connecter. Le travail des enfants est gardé sur leurs appareils et sur le serveur de la famille. Le mail d’invitation ne contient aucun prénom d’enfant.</p>
        <p className="text-sm">Invitation valable jusqu’au {date(invite.invitation.expiresAt)}.</p>
        <Button size="lg" disabled={busy} onClick={() => void run(async () => {
          if (!canAccept(invite)) { setInvite(expiredInvitation(invite)); return; }
          try { await request('accept', { id: invite.invitation.id }); }
          catch (e) {
            if (isCurrent() && e instanceof AgentHttpError && [401, 403, 404, 410].includes(e.status)) setInvite(null);
            throw e;
          }
          if (!isCurrent()) return;
          setInvite(null);
          try { await sharedRequest('pair', {}); } catch (e) {
            if (accessDenied(e)) throw e;
            if (isCurrent()) setNote('Votre accès est ouvert. Cet appareil n’a pas encore pu être relié à la famille : Précepteur réessaiera quand vous ouvrirez « Vue d’ensemble » ou « Réglages ».');
          }
          if (!isCurrent()) return;
          setInvitationId(''); router.replace('/famille'); await load();
        }, () => readEntry(invite.invitation.id))}>{busy ? 'Ouverture de votre accès…' : 'Accepter l’invitation'}</Button>
        <p className="text-sm text-ink-soft">Vous choisirez ensuite votre propre code à quatre chiffres pour protéger l’Espace Parents sur cet appareil.</p>
      </> : <p role="status">Cette invitation a expiré ou a été annulée. Demandez-en une nouvelle à {invite.invitation.inviterName}.</p>}
    </Card> : !error ? <p role="status">Vérification de votre accès…</p> : null}
    <SiteSignInBanner />
  </main>;

  const selected = data.children.find(c => c.key === child);
  const drafts = data.drafts.filter(d => d.child === child);
  const current = drafts.find(d => d.id === draftId);
  return <ParentGate shared><div className="mx-auto max-w-3xl space-y-6">
    <PageHeader title={`Bienvenue, ${data.name}`} lead="Les cours et devoirs partagés avec vous sont regroupés ici." />
    {errorPanel}{note ? <p role="status" className="rounded-xl bg-raised p-4">{note}</p> : null}
    <ButtonLink href="/devoirs-famille?gestion=1">Devoirs de ma famille</ButtonLink>
    <label className="block font-semibold">Enfant accompagné<select className="ml-3 max-w-full rounded-xl border border-line bg-paper p-3" value={child} disabled={busy} onChange={event => { setSelection({ child: event.target.value, draftId: '' }); setError(''); }}>
      {data.children.map(c => <option key={c.key} value={c.key}>{c.name}</option>)}
    </select></label>
    {selected&&<ParentReminders key={selected.key} settings selected={selected.key} />}
    <div className="flex flex-wrap gap-3"><Button variant="secondary" disabled={busy} onClick={() => read(() => load(draftId))}>Actualiser les cours</Button>
      {selected ? <><Button variant="secondary" disabled={busy} onClick={() => openParentPage(selected, '/parents/devoirs')}>Préparer un devoir pour {selected.name}</Button>
        <Button variant="secondary" disabled={busy} onClick={() => openParentPage(selected, '/parents')}>Vue d’ensemble</Button>
        <Button variant="secondary" disabled={busy} onClick={() => openParentPage(selected, '/parents/reglages/agent')}>Connecter Claude</Button>
        <Button variant="secondary" disabled={busy} onClick={() => openParentPage(selected, '/parents/reglages')}>Réglages</Button></> : null}
    </div>
    {current ? <div ref={review} tabIndex={-1} className="space-y-5 outline-none">
      <Button variant="ghost" disabled={busy} onClick={() => { setSelection({ child, draftId: '' }); setError(''); }}>Revenir aux cours et devoirs</Button>
      <DraftReview key={`${current.id}-${current.version}`} draft={current} childName={data.children.find(c => c.key === current.child)?.name ?? 'cet enfant'}
        reload={() => load(current.id)} transport={sharedRequest} confirm={() => sharedRequest('permissions')} loadAudio={loadAudio} audioWithdrawn={current.audioWithdrawn} />
    </div> : <>
      <section aria-labelledby="a-relire" className="space-y-3"><h2 id="a-relire" className="font-display text-2xl">À relire avant l’envoi</h2>
        {!drafts.some(d => d.status === 'draft') ? <p>Aucun brouillon à relire pour le moment. Les prochains cours préparés avec Claude, une IA, apparaîtront ici.</p> :
          drafts.filter(d => d.status === 'draft').map(d => <Card key={d.id} className="space-y-3 p-5"><h3 className="font-display text-xl">{'title' in d.payload ? d.payload.title : d.payload.chapter_title}</h3>
            <p className="text-sm text-ink-soft">Version {d.version} · {d.kind === 'lesson' ? 'Leçon' : 'Devoir'}</p>
            {d.feedback && <p className="font-semibold">{feedbackStatus(d.feedback.state)}</p>}
            <Button disabled={busy} onClick={() => ouvrirCours(d.id)}>{d.feedback?.state === 'requested' ? 'Voir la demande' : 'Relire et valider'}</Button>
          </Card>)}
      </section>
      <section aria-labelledby="deja-envoyes" className="space-y-3"><h2 id="deja-envoyes" className="font-display text-2xl">Déjà envoyés à l’enfant</h2>
        {!drafts.some(d => d.status === 'published') ? <p>Aucun contenu envoyé pour le moment.</p> : drafts.filter(d => d.status === 'published').map(d => <Card key={d.id} className="space-y-3 p-5">
          <h3 className="font-display text-xl">{'title' in d.payload ? d.payload.title : d.payload.chapter_title}</h3><Button variant="secondary" disabled={busy} onClick={() => ouvrirCours(d.id)}>Consulter le contenu</Button>
        </Card>)}
      </section>
    </>}
    <Card className="space-y-3 p-5"><h2 className="font-display text-xl">Le travail déjà réalisé</h2>
      <p className="text-sm">Les leçons, les devoirs, l’avancement et le journal sont partagés entre les appareils reliés à la famille. Les PDF du cartable et les projets restent sur l’appareil où ils ont été ajoutés. Si le coffre familial est allumé, il garde aussi une copie des PDF.</p>
      {selected ? <Button variant="ghost" disabled={busy} onClick={() => openParentPage(selected, '/parents/reglages#sauvegarde')}>Ouvrir les sauvegardes</Button> : null}
    </Card>
    <InstallSection shared />
    <ButtonLink href="/auth/compte" variant="ghost">Mon compte et mes appareils connectés</ButtonLink>
    <SiteSignInBanner />
  </div></ParentGate>;
}

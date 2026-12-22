'use client';
import { DiscoveryReview } from '@/ui/memory/Discovery';
import { familyChallengeFor } from '@/shared/familyChallenge';
import { ReferencedStudyDocument, StudyDocument } from '@/ui/lecons/StudyDocument';
import { BookOpen } from 'lucide-react';
import { ReturnLink } from '@/ui/shell/ReturnLink';
import { MemoryPanel } from '@/ui/memory/MemoryPanel';
import { LessonVisualExercise } from '@/ui/lecons/LessonVisualExercise';
import { AddedDate } from '@/ui/AddedDate';
import { recentFirst, LessonListControls, orderLessons, timeOf } from '@/ui/lecons/LessonListControls';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { outsideMissions } from '@/ui/piko/plan';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { PikoInvitation } from '@/ui/piko/PikoInvitation';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { FirstStep } from '@/ui/kit/FirstStep';
import { Button, ButtonLink, Card, PageHeader } from '@/ui/kit';
import { progressChanged } from '@/ui/lecons/FamilyLessonProgress';
import { useStoresHydrated } from '@/ui/lib/hydration';
import { useLockParentSpace } from '@/ui/lib/parentLock';
import { ParentGate } from '@/ui/shell/ParentShell';
import { agentFetch } from '@/ui/agent/client';
import { PasskeyGate } from '@/ui/agent/PasskeyGate';
import type { FamilyChild, FamilyDirectory, HomeworkContent, HomeworkItem } from '@/shared/family-homework';
import { familyFetch } from './shared-client';
import { openFamilyProfile, openHomework } from './homework-profile';
import { rememberHomeworkShown } from './FamilyEntry';
import { de } from '@/ui/text';
import { errorMessage } from '@/shared/errorMessage';

const message = (e: unknown, adult = false) => errorMessage(e, adult
  ? 'La demande n’a pas marché. Vérifiez votre connexion à Internet, puis réessayez.'
  : 'Tes devoirs ne peuvent pas s’ouvrir pour le moment. Vérifie ta connexion à Internet, puis réessaie.');
/** Sous le titre « Devoirs de ma famille », le nom du lien qui ouvre la page (« Mes devoirs » est la liste de /missions). */
const familyLead = 'Les devoirs et les leçons envoyés par la famille.';
function boardReturn(view: FamilyDirectory | null, hasProfiles: boolean) {
  if (!hasProfiles && view) {
    if (view.role === 'unlinked') return { href: '/auth/compte', label: 'Mon compte' };
    // Avec zéro ou plusieurs enfants et aucun profil local, Ma base renvoie au choix d’enfant.
    if (view.children.length !== 1) {
      if (view.role === 'responsible') return { href: '/parents/famille', label: 'Profils des enfants' };
      if (view.role === 'parent') return { href: '/famille', label: 'Espace Parents partagé' };
    }
  }
  return { href: '/?base=1', label: 'Accueil' };
}

export function FamilyHomework() {
  const [view, setView] = useState<FamilyDirectory | null>(null), [error, setError] = useState(''), [code, setCode] = useState('');
  const [visit, setVisit] = useState(0);
  const hasProfiles = useFamilyStore(state => state.profiles.length > 0);
  const hydrated = useStoresHydrated();
  // The page has been shown: FamilyEntry no longer detours here in this session, so « Ma base » can always leave it.
  useEffect(() => { rememberHomeworkShown(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    const reload = () => { setView(null); setCode(''); setError(''); setVisit(n => n + 1); };
    const visible = () => { if (document.hidden) { controller.abort(); setView(null); setCode(''); } else reload(); };
    void familyFetch<FamilyDirectory>('cartable', undefined, controller.signal).then(v => { if (!controller.signal.aborted) setView(v); })
      .catch(e => { if (!controller.signal.aborted) setError(message(e)); });
    window.addEventListener('online', reload); document.addEventListener('visibilitychange', visible);
    const restored = (e: PageTransitionEvent) => { if (e.persisted) reload(); };
    window.addEventListener('pageshow', restored);
    return () => { controller.abort(); window.removeEventListener('online', reload); document.removeEventListener('visibilitychange', visible); window.removeEventListener('pageshow', restored); };
  }, [visit]);
  const adult = view?.role === 'parent' || view?.role === 'responsible';
  const manage = adult && new URLSearchParams(window.location.search).has('gestion');
  const returnTo = boardReturn(view, !hydrated || hasProfiles);
  const board = view && <Board key={visit} view={view} manage={manage} />;
  if (manage) return <ParentGate shared>{view.role === 'responsible' ? <PasskeyGate purpose="family"
    beforeLogin={<p className="mx-auto max-w-xl pb-3 text-ink-soft">Préparer, relire et envoyer les devoirs de la famille : c’est réservé aux parents.</p>}>{board}</PasskeyGate> : board}</ParentGate>;
  return <main id="contenu" className="family-folder mx-auto min-h-dvh max-w-3xl space-y-5 px-5 py-8">
    {view && <ChildSpaceLock />}
    <nav className="family-folders" aria-label="Travail de la famille">
      <ReturnLink href={returnTo.href}>{returnTo.label}</ReturnLink>
      <ButtonLink href="/lecons-famille" variant="secondary" size="sm" icon={<BookOpen aria-hidden="true" />}>Leçons de ma famille</ButtonLink>
    </nav>
    {adult && <a href="/devoirs-famille?gestion=1" className="tap font-semibold text-accent underline">Gérer les devoirs en tant que parent</a>}
    {!view || view.role === 'local' || view.role === 'unlinked' ? <PageHeader title="Devoirs de ma famille" lead={familyLead} /> : null}
    {error && <p role="alert">{error}</p>}
    {!view ? <Button variant="secondary" onClick={() => setVisit(n => n + 1)}>{error ? 'Réessayer' : 'Chargement…'}</Button> :
      view.role === 'local' ? <FirstStep scene="cartable" actions={
        <a className="family-login tap kit-action btn-thick rounded-btn bg-accent px-4 font-semibold text-on-accent"
          href="/auth/connexion?suite=%2Fdevoirs-famille">Me connecter</a>
      }>
        <h2>Connecte-toi pour les voir</h2>
        <p className="reading text-ink-soft">Utilise ton compte Précepteur. Si tu n’en as pas, demande à un adulte de ta famille.</p>
      </FirstStep> :
      view.role === 'unlinked' ? <Card className="space-y-4 p-5"><h2>Relier mon compte à ma famille</h2>
        <p>Affiche ton code et donne-le à ton parent. Il l’écrit dans l’Espace Parents : Réglages, puis « Adultes de la famille ».</p>
        <p>Le code marche pendant dix minutes. Attention : chaque appui sur « Afficher mon code » donne un nouveau code, et l’ancien ne marche plus.</p>
        {code && <><p className="text-2xl font-bold tracking-wider" role="status">{code}</p>
          <p>Note-le bien : il s’efface de l’écran si tu quittes cette page.</p></>}
        <Button onClick={() => void familyFetch<{ code: string }>('cartable', { action: 'code' }).then(v => setCode(v.code)).catch(e => setError(message(e)))}>Afficher mon code</Button>
        <Button variant="secondary" onClick={() => setVisit(n => n + 1)}>Mon parent a relié mon compte</Button></Card> : board}
  </main>;
}

function ChildSpaceLock() { useLockParentSpace(); return null; }

function Board({ view, manage }: { view: FamilyDirectory; manage: boolean }) {
  const router = useRouter();
  const hydrated = useStoresHydrated();
  const [selected, choose] = useState(() => new URLSearchParams(window.location.search).get('enfant') ?? '');
  const child = view.children.length === 1 ? view.children[0] : view.children.find(c => c.key === selected);
  return <section className="mx-auto w-full max-w-3xl space-y-5 p-3">
    <PageHeader title="Devoirs de ma famille" lead={manage ? undefined : familyLead} />
    {view.children.length > 1 && <label>Choisir un enfant <select className="rounded-btn border p-2" value={selected} onChange={e => choose(e.target.value)}>
      <option value="">Choisir</option>{view.children.map(c => <option key={c.key} value={c.key}>{c.name}</option>)}</select></label>}
    {!manage && view.children.length > 1 && child && <Button variant="secondary" disabled={!hydrated} onClick={() => {
      openFamilyProfile(child);
      router.push('/?base=1');
    }}>Ouvrir l’Espace enfant {de(child.name)}</Button>}
    {child && <Tasks key={child.key} child={child} manage={manage} owner={manage && view.role === 'responsible'} />}
    {manage && <div className="flex flex-wrap gap-3">
      <ButtonLink variant="ghost" href="/parents/famille">Gérer les profils de la famille</ButtonLink>
      <ButtonLink variant="ghost" href="/?base=1">Accueil</ButtonLink></div>}
  </section>;
}

const ownerFetch: typeof familyFetch = (path, body, signal, reader) =>
  agentFetch('family?cartable=1&' + (path.split('?')[1] ?? ''), body, undefined, signal, reader);

function Tasks({ child, manage, owner }: { child: FamilyChild; manage: boolean; owner: boolean }) {
  const router = useRouter(), hydrated = useStoresHydrated();
  const profile = useFamilyStore(selectActiveProfile);
  const inProfile = !manage && hydrated && !profile?.demo && profile?.syncChildKey === child.key;
  const missions = usePrecepteurStore(s => s.ferryHoldMissions);
  const known = new Set(missions.map(m => m.missionId));
  const receipts = usePrecepteurStore(s => s.agentReceipts);
  const [items, setItems] = useState<HomeworkItem[] | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ item: HomeworkItem; content: HomeworkContent } | null>(null);
  const [title, setTitle] = useState(''), [statement, setStatement] = useState(''), [subject, setSubject] = useState('ROUGE_MATHS');
  const requestId = useRef('');
  const active = useRef<AbortController | null>(null);
  const [options, setOptions] = useState(recentFirst);
  const visible = items && orderLessons(items.filter(item => manage || options.showDone || !item.completed),
    options.order, item => item.title, () => '', item => timeOf(item.created), item => item.chapter);
  const transport = owner ? ownerFetch : familyFetch;
  const path = 'cartable?' + new URLSearchParams({ child: child.key, ...(manage ? { gestion: '1' } : {}) });
  const load = useCallback(async (signal: AbortSignal) => {
    const result = await transport<{ items: HomeworkItem[] }>(path, undefined, signal);
    if (!signal.aborted) { setItems(result.items); setError(''); }
  }, [path, transport]);
  useEffect(() => {
    const controller = new AbortController(); active.current = controller;
    const refresh = () => { if (!document.hidden) void load(controller.signal).catch(e => { if (!controller.signal.aborted) { setItems(null); setError(message(e, manage)); } }); };
    refresh(); const timer = setInterval(refresh, 30000);
    window.addEventListener(progressChanged, refresh);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener(progressChanged, refresh); };
  }, [load]);
  async function open(item: HomeworkItem) {
    const signal = active.current?.signal;
    if (!signal || busy) return;
    setBusy(true); setError('');
    try {
      const result = await transport<{ item: HomeworkItem; content: HomeworkContent }>(path + '&id=' + encodeURIComponent(item.id), undefined, signal);
      if (signal.aborted) return;
      if (manage) setPreview(result);
      else router.push(openHomework(child, result.content) + '?' + new URLSearchParams({ depuis: 'devoirs', enfant: child.key }));
    } catch (e) { if (!signal.aborted) setError(message(e, manage)); } finally { if (!signal.aborted) setBusy(false); }
  }
  const challenge = preview?.content.kind === 'mission' ? familyChallengeFor(preview.content.mission) : undefined;
  const previewLesson = preview?.content.kind === 'lesson' ? preview.content.lesson : undefined;
  return <div className="space-y-4">
    <h2 className="font-display text-2xl">{child.name}</h2>
    {error && <div role="alert">{error} <Button variant="secondary" onClick={() => active.current && void load(active.current.signal).catch(e => setError(message(e, manage)))}>Réessayer</Button></div>}
    {!items && !error && <p role="status">Chargement des devoirs…</p>}
    {manage && <details><summary className="tap cursor-pointer font-semibold">Préparer un devoir</summary>
      <form className="space-y-3 py-3" onSubmit={async e => {
        e.preventDefault(); if (busy) return;
        const signal = active.current!.signal; setBusy(true); setError('');
        requestId.current ||= crypto.randomUUID();
        try { await transport('cartable', { action: 'prepare', child: child.key, title, statement, subject, requestId: requestId.current }, signal);
          if (!signal.aborted) { requestId.current = ''; setTitle(''); setStatement(''); await load(signal); }
        } catch (e) { if (!signal.aborted) setError(message(e, manage)); } finally { if (!signal.aborted) setBusy(false); }
      }}>
        <label className="block">Titre<input className="block w-full rounded-btn border p-2" required maxLength={100} value={title} onChange={e => { requestId.current = ''; setTitle(e.target.value); }} /></label>
        <label className="block">Matière<select className="block rounded-btn border p-2" value={subject} onChange={e => { requestId.current = ''; setSubject(e.target.value); }}>
          {Object.entries({ ROUGE_MATHS: 'Mathématiques', BLEU_FRANCAIS: 'Français', JAUNE_HISTOIRE_GEO: 'Histoire-Géo', VERT_SVT: 'SVT', VIOLET_ANGLAIS: 'Anglais', ORANGE_PHYSIQUE_CHIMIE: 'Physique-Chimie', GRIS_AUTRE: 'Autre' }).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
        <label className="block">Énoncé<textarea className="block w-full rounded-btn border p-2" required rows={4} maxLength={8000} value={statement} onChange={e => { requestId.current = ''; setStatement(e.target.value); }} /></label>
        <Button type="submit" disabled={busy || !title.trim() || !statement.trim()}>Enregistrer pour relecture</Button>
      </form></details>}
    {inProfile && items && <PikoInvitation board={items} />}
    {items?.length === 0 && <p>{manage
      ? 'Aucun devoir ni leçon pour le moment. Pour écrire un devoir, ouvrez « Préparer un devoir » ci-dessus.'
      : 'Rien pour le moment. Les devoirs et les leçons envoyés par la famille arriveront ici.'}</p>}
    {!!items?.length && <LessonListControls options={options} onChange={setOptions} defaultOrder="Ordre d’arrivée" bySubject={false}
      doneToggle={!manage && items.some(item => item.completed)} />}
    {!!items?.length && !visible?.length && <p>Tu as tout terminé ici. Pour revoir une leçon, coche « Afficher les leçons terminées ».</p>}
    {visible?.map(item => <Card className="space-y-2 p-5" key={item.id}>
      <p>{item.kind === 'mission' ? 'Devoir' : item.completed ? 'Leçon · Déjà faite' : 'Leçon'}{manage && (' · ' + (item.status === 'draft' ? 'À relire' : item.publishedDirectly ? 'Envoyé par Claude, sans relecture' : item.reviewedBy ? 'Validé par ' + item.reviewedBy : 'Validé'))}</p>
      <h3 className="font-display text-xl">{item.title}</h3>
      <AddedDate kind={item.kind} iso={item.created} />
      {inProfile && outsideMissions(item, known, receipts) &&
        <p className="text-sm text-ink-soft">Ouvre ce devoir pour le remettre dans ta liste.</p>}
      {manage && item.release && Number.isFinite(Date.parse(item.release + 'T12:00:00Z')) && <p>Disponible le {new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(item.release + 'T12:00:00Z'))}</p>}
      {manage && item.reviewHref ? <ButtonLink href={item.reviewHref} variant="secondary">{item.status === 'draft' ? 'Relire et valider' : 'Consulter'}</ButtonLink> :
        <Button disabled={busy || !hydrated} onClick={() => void open(item)}>{manage ? 'Consulter le contenu' : item.kind === 'lesson' ? 'Ouvrir la leçon' : 'Ouvrir le devoir'}</Button>}
      {preview?.item.id === item.id && <div className="space-y-3 border-t pt-3">
        {preview.content.kind === 'lesson' ? <>{preview.content.lesson.objective && <p><strong>Objectif :</strong> {preview.content.lesson.objective}</p>}
          {preview.content.lesson.stopovers.map(s => <div key={s.stopoverNumber}>{s.keyPoint ? <><p><strong>{s.title}</strong></p><p>À retenir : {s.keyPoint}</p><p>{s.visibleSummary}</p></> : <p><strong>{s.title}</strong> · {s.visibleSummary}</p>}{s.example && <p><strong>Par exemple :</strong> {s.example}</p>}{s.memoryHook && <p><strong>Astuce pour retenir :</strong> {s.memoryHook}</p>}{s.support && <StudyDocument support={s.support} />}{s.visual && <LessonVisualExercise visual={s.visual} />}</div>)}</> :
          <><p>{preview.content.mission.rawStatementText}</p>{preview.content.mission.steps.map((step, i) => <div key={i}><p>{step.planAHighEnergy.instructionLine}</p>{step.support && <StudyDocument support={step.support} />}{step.visual && <LessonVisualExercise visual={step.visual} />}<DiscoveryReview discovery={step.discovery} revisits={step.revisits}/><MemoryPanel item={step.memoryAid} /></div>)}</>}
        <details><summary>Questions et réponses à vérifier</summary>
          {preview.content.kind === 'lesson' ? <div className="space-y-2">{preview.content.lesson.stopovers.map(s => <div key={s.stopoverNumber}><p>{s.fogQuestionPrompt} · {s.expectedFogAnswer}</p><DiscoveryReview discovery={s.discovery} revisits={s.revisits}/><MemoryPanel item={s.memoryAid} /></div>)}
            {previewLesson?.trueOrTrapStatements.map(q => <div key={q.id}><p>{q.statement} · {q.explanation}</p><MemoryPanel item={q.memoryAid} />
              <ReferencedStudyDocument sources={previewLesson.stopovers} title={q.supportRef} /></div>)}
            <p>{preview.content.lesson.roleReversalChallenge.precepteurHesitantClaim} · {preview.content.lesson.roleReversalChallenge.mistakeToCorrect}</p>
            <ReferencedStudyDocument sources={preview.content.lesson.stopovers} title={preview.content.lesson.roleReversalChallenge.supportRef} /><MemoryPanel item={preview.content.lesson.roleReversalChallenge.memoryAid} />
            {preview.content.lesson.syllablePuzzles.map(q => <p key={q.id}>{q.frenchMeaning} · {q.fullWord}</p>)}</div> :
            <div><p>{preview.content.mission.flashValidation15s.prompt}</p>
              {preview.content.mission.flashValidation15s.options.map(o => <p key={o.id}>{o.label}{o.isCorrect ? ' ✓' : ''}{o.feedback && ' · ' + o.feedback}</p>)}
              <p>{preview.content.mission.flashValidation15s.focusEclair30sExplanation}</p>
              {challenge && <p>Jeu en famille facultatif · {challenge.trapQuestionForParent} {challenge.secretAnswerKey}</p>}
            </div>}</details>
        {item.status === 'draft' && <Button disabled={busy} onClick={async () => {
          const signal = active.current!.signal; setBusy(true);
          try { await transport('cartable', { action: 'approve', child: child.key, id: item.id }, signal);
            if (!signal.aborted) { setPreview(null); await load(signal); }
          } catch (e) { if (!signal.aborted) setError(message(e, manage)); } finally { if (!signal.aborted) setBusy(false); }
        }}>Valider pour {child.name}</Button>}
      </div>}
    </Card>)}
  </div>;
}

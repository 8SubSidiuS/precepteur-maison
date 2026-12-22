'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, ButtonLink, Card, PageHeader } from '@/ui/kit';
import { PasskeyGate } from '@/ui/agent/PasskeyGate';
import { AgentHttpError, agentFetch } from '@/ui/agent/client';
import { activateProfile, useChildProfiles } from '@/stores/profiles';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import type { FamilyInvitation, FamilyGrant } from '@/server/famille/sharing';
import { errorMessage } from '@/shared/errorMessage';
import { de } from '@/ui/text';

type Invitation = Omit<FamilyInvitation, 'accountId' | 'emailHash' | 'requestId'>;
type Grant = Omit<FamilyGrant, 'accountId'>;
type OwnerData = { linkedChildren?: string[]; needsClaim: boolean; name?: string; children: Array<{ key: string; name: string }>;
  invitations?: Invitation[]; grants?: Grant[]; gateReady?: boolean; mailReady?: boolean; canInvite?: boolean };
type InvitationLink = { id: string; href: string; expiresAt: number; feedback?: string };
const field = 'mt-1 w-full min-w-0 rounded-xl border border-line bg-paper p-3 text-ink';
const dates = (at: number) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'medium', timeStyle: 'short' }).format(at);
const statusText: Record<FamilyInvitation['status'], string> = {
  preparing: 'Envoi non confirmé', sent: 'En attente de réponse', uncertain: 'Envoi non confirmé',
  failed: 'Mail non envoyé', accepted: 'Acceptée', revoked: 'Annulée', expired: 'Expirée',
};
const pending = (status: Invitation['status']) => status === 'preparing' || status === 'sent' || status === 'uncertain';

export function FamilyOwnerScreen() {
  return <div className="mx-auto max-w-3xl space-y-6">
    <PageHeader title="Adultes de la famille" lead="Accompagnez les enfants ensemble, avec un compte personnel pour chaque parent." />
    <PasskeyGate purpose="family" beforeLogin={<p className="text-ink-soft">Inviter un adulte, ajouter un enfant, relier son compte ou retirer un accès : c’est réservé aux parents.</p>}>
      <FamilyInvitationForm />
    </PasskeyGate>
  </div>;
}

export function FamilyInvitationForm({ request = agentFetch }: { request?: typeof agentFetch }) {
  const profiles = useChildProfiles();
  const entries = useFamilyStore(s => s.profiles);
  const unlinked = profiles.filter(p => p.welcomed && !p.demo && !entries.find(e => e.id === p.id)?.syncChildKey);
  const [localId, setLocalId] = useState('');
  const localChildName = useProfileStore(s => s.childName);
  const notice = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<OwnerData | null>(null), [error, setError] = useState(''), [note, setNote] = useState('');
  const [ownerName, setOwnerName] = useState(''), [name, setName] = useState(''), [email, setEmail] = useState('');
  const [keys, setKeys] = useState<string[]>([]), [busy, setBusy] = useState(false);
  const [link, setLink] = useState<InvitationLink | null>(null);
  const [childName, setChildName] = useState(''), [code, setCode] = useState('');
  const [chosenKey, setChosenKey] = useState('');
  const [now, setNow] = useState(Date.now);
  const activeLink = link && link.expiresAt > now ? link : null;
  const noticeText = note || (activeLink && (activeLink.feedback ?? 'Le lien est prêt, plus bas dans cette page. Donnez-le seulement à l’adulte invité.'));
  useEffect(() => { if (error || noticeText) notice.current?.scrollIntoView({ block: 'nearest' }); }, [error, noticeText]);
  const showError = useCallback((e: unknown, fallback: string) => {
    if (e instanceof AgentHttpError && (e.status === 401 || e.status === 403)) {
      setData(null); setKeys([]); setLink(null); setNote('');
    }
    setError(errorMessage(e, fallback));
  }, []);
  const load = useCallback(async () => {
    const next = await request<OwnerData>('family'); setData(next);
    setKeys(next.children.map(child => child.key));
    setNow(Date.now());
    setLink(current => current && next.canInvite !== false &&
      next.invitations?.some(invitation => invitation.id === current.id && pending(invitation.status)) ? current : null);
  }, [request]);
  useEffect(() => { let active = true; void load().catch(e => { if (active) showError(e, 'La liste de la famille n’a pas pu être lue. Vérifiez votre connexion à Internet, puis rechargez.'); }); return () => { active = false; }; }, [load, showError]);
  useEffect(() => {
    const times = (data?.invitations ?? []).filter(invite => pending(invite.status)).map(invite => invite.expiresAt);
    if (link) times.push(link.expiresAt);
    const next = Math.min(...times.filter(time => time > now));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now()));
    return () => window.clearTimeout(timer);
  }, [data, link, now]);
  const run = async (task?: () => Promise<void>) => {
    if (busy) return; setBusy(true); setError(''); setNote('');
    try { await task?.(); await load(); } catch (e) { showError(e, 'La demande n’a pas marché. Vérifiez votre connexion à Internet, puis refaites-la.'); } finally { setBusy(false); }
  };
  const invite = (event: FormEvent, delivery: 'email' | 'link') => {
    event.preventDefault();
    void run(async () => {
      setLink(null);
      const result = await request<{ invitation: Invitation; link?: string }>('family', { action: 'invite', requestId: crypto.randomUUID(),
        name: name.trim(), email: email.trim(), childKeys: [...keys], delivery });
      const status = result.invitation.status;
      setNow(Date.now());
      if (result.link && pending(status)) setLink({ id: result.invitation.id, href: result.link, expiresAt: result.invitation.expiresAt });
      setNote(status === 'sent' ? delivery === 'email' ? 'Le mail est parti. L’adulte invité a 72 heures pour accepter.' : ''
        : status === 'failed' ? 'Le mail n’est pas parti. Vérifiez l’adresse, ou touchez « Remettre l’invitation moi-même » pour créer un lien.'
          : 'Le service mail n’a pas confirmé l’envoi. Demandez d’abord à l’adulte s’il a reçu le mail : une nouvelle invitation annule la précédente.');
      if (status === 'sent') { setEmail(''); setName(''); }
    });
  };
  const childNames = (selected: string[]) => data?.children.filter(c => selected.includes(c.key)).map(c => c.name).join(', ') ?? '';
  return <div className="space-y-6">
    <div ref={notice} className="space-y-3">
    {noticeText ? <p role="status" className="rounded-xl bg-raised p-4">{noticeText}</p> : null}
    {error ? <div role="alert" className="rounded-xl border border-line bg-raised p-4"><p>{error}</p><Button variant="secondary" disabled={busy} onClick={() => void run()}>Recharger la liste</Button></div> : null}
    </div>
    {!data ? error ? null : <p role="status">Chargement de la famille…</p> : data.needsClaim ? <Card className="space-y-4 p-5">
      <h2 className="font-display text-2xl">Votre nom dans les invitations</h2>
      <p>Vous serez le responsable de cette famille : vous seul pourrez inviter d’autres adultes. Les mails indiqueront votre prénom, pour que vos proches vous reconnaissent.</p>
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); void run(async () => {
        await request('family', { action: 'claim', name: ownerName.trim(), ...(localChildName ? { defaultChildName: localChildName } : {}) });
        setNote('Vous pouvez maintenant inviter un adulte.');
      }); }}>
        <label className="block">Votre prénom<input autoComplete="given-name" className={field} maxLength={40} required value={ownerName} onChange={event => setOwnerName(event.target.value)} /></label>
        <Button type="submit" disabled={busy || !ownerName.trim()}>Continuer</Button>
      </form>
    </Card> : <>
      <Card className="space-y-4 p-5">
        <h2 className="font-display text-2xl">Profils des enfants</h2>
        <ButtonLink href="/devoirs-famille?gestion=1">Devoirs de ma famille</ButtonLink>
        <label className="block">Enfant<select className={field} value={chosenKey || data.children[0]?.key || ''} onChange={e => { setChosenKey(e.target.value); setCode(''); }}>
          {data.children.map(c => <option value={c.key} key={c.key}>{c.name}</option>)}</select></label>
        {data.linkedChildren?.includes(chosenKey || data.children[0]?.key) ?
          <><p>Le compte de cet enfant est relié. Il y retrouve ses devoirs sur tous ses appareils.</p><Button variant="secondary" disabled={busy} onClick={() => {
            if (window.confirm('Ce compte ne verra plus les devoirs de cet enfant et n’aura plus ses rappels. Le travail déjà fait n’est pas effacé. Pour le relier à nouveau, il faudra un nouveau code. Continuer ?')) void run(() => request('family', { action: 'unlinkChild', child: chosenKey || data.children[0]?.key }).then(() => undefined));
          }}>Dissocier le compte enfant</Button></> :
          <form className="space-y-3" onSubmit={e => { e.preventDefault(); void run(async () => {
            await request('family', { action: 'linkChild', child: chosenKey || data.children[0]?.key, code: code.trim() }); setCode(''); setNote('Le compte enfant est relié.');
          }); }}>
            <p>Votre enfant a son propre compte ? Reliez-le ici : il retrouvera ses devoirs sur tous ses appareils. Sur son appareil, il se connecte, ouvre « Devoirs de ma famille », puis touche « Afficher mon code ».</p>
            <label className="block">Code affiché sur l’appareil de l’enfant<input className={field} value={code} maxLength={12} onChange={e => setCode(e.target.value)} /></label>
            <Button disabled={busy || code.trim().length !== 12} type="submit">Relier son compte</Button></form>}
        {unlinked.length > 0 && <details><summary>Retrouver les devoirs d’un ancien profil sur cet appareil</summary>
          <label className="block">Ancien profil de cet enfant sur cet appareil<select className={field} value={localId} onChange={e => setLocalId(e.target.value)}>
            <option value="">Choisir un profil</option>{unlinked.map(p => <option key={p.id} value={p.id}>{p.childName}</option>)}</select></label>
          <Button disabled={!unlinked.some(p => p.id === localId)} onClick={() => {
            const child = data.children.find(c => c.key === (chosenKey || data.children[0]?.key));
            if (!child || !localId || !window.confirm('Ce profil deviendra celui ' + de(child.name) + ' : son travail (leçons, journal, réglages) sera réuni avec le sien. Ensuite, vous ne pourrez plus les séparer. Vous relirez ses devoirs avant de les envoyer. Continuer ?')) return;
            activateProfile(localId); useFamilyStore.getState().patchProfileSync(localId, { syncChildKey: child.key });
            setLocalId(''); setNote('Dès que cet appareil aura Internet, vous pourrez relire ces devoirs dans « Devoirs de ma famille ».');
          }}>Ajouter ses devoirs</Button></details>}
        <details><summary>Ajouter un enfant</summary><form className="space-y-3" onSubmit={e => { e.preventDefault(); void run(async () => {
          await request('family', { action: 'addChild', name: childName }); setChildName(''); setNote('L’enfant est ajouté à la famille.');
        }); }}><label className="block">Prénom de l’enfant<input className={field} maxLength={40} value={childName} onChange={e => setChildName(e.target.value)} /></label>
          <Button disabled={busy || !childName.trim()} type="submit">Ajouter cet enfant</Button></form></details>
      </Card>
      {data.canInvite !== false ? <Card className="space-y-5 p-5">
        <h2 className="font-display text-2xl">Qui souhaitez-vous inviter ?</h2>
        <form className="space-y-5" onSubmit={event => invite(event, 'email')}>
          <label className="block">Prénom de l’adulte<input autoComplete="off" className={field} maxLength={40} required value={name} onChange={event => setName(event.target.value)} /></label>
          <label className="block">Adresse mail de l’adulte<input type="email" autoComplete="off" inputMode="email" className={field} maxLength={254} required value={email} onChange={event => setEmail(event.target.value)} /></label>
          <div className="space-y-2"><p className="font-semibold">Enfants de la famille</p>
            <p>{data.children.map(child => child.name).join(', ')}</p>
            <p className="text-sm text-ink-soft">Ce parent pourra accompagner tous les enfants de la famille, y compris ceux ajoutés plus tard.</p>
          </div>
          <div className="space-y-2 border-l-2 border-kelp pl-4 text-sm">
            <p>Ce parent pourra faire les mêmes choses que vous : cours, devoirs, réglages, appareils de la famille. Il pourra aussi relier son compte Claude, une IA.</p>
            <p>Il ne pourra ni inviter quelqu’un, ni retirer votre accès. Il pourra retirer l’accès d’un autre parent invité. Vous pourrez retirer le sien à tout moment.</p>
            <p>Le mail ne contient aucun prénom d’enfant. L’adulte choisit lui-même son mot de passe, puis Précepteur le guide pour l’installation.</p>
          </div>
          {!data.gateReady ? <p role="status">Les invitations ne sont pas encore activées. Demandez à la personne qui a installé Précepteur.</p> : !data.mailReady ? <p role="status">L’envoi par mail n’est pas encore activé. Vous pouvez créer un lien avec « Remettre l’invitation moi-même ».</p> : null}
          <Button type="submit" size="lg" disabled={busy || !keys.length || !name.trim() || !email.trim() || !data.gateReady || !data.mailReady}>{busy ? 'Préparation de l’invitation…' : 'Envoyer l’invitation par mail'}</Button>
          <details><summary className="cursor-pointer text-sm">Remettre l’invitation moi-même</summary>
            <p className="my-3 text-sm text-ink-soft">Le lien est réservé à l’adresse mail indiquée ci-dessus. Ne le publiez pas.</p>
            <Button type="button" variant="secondary" disabled={busy || !name.trim() || !email.trim() || !keys.length || !data.gateReady} onClick={event => invite(event, 'link')}>Créer un lien d’invitation</Button>
          </details>
        </form>
      </Card> : <Card className="space-y-3 p-5"><h2 className="font-display text-2xl">Votre accès parent</h2>
        <p>Vous pouvez faire les mêmes choses que le responsable de la famille, sauf une. Seul le responsable peut inviter d’autres personnes. Personne ne peut retirer l’accès du responsable.</p>
      </Card>}
      {activeLink && data.canInvite !== false ? <Card className="space-y-3 p-5"><label className="block">Lien personnel d’invitation<textarea readOnly rows={4} className={`${field} break-all text-sm`} value={activeLink.href} /></label>
        <Button variant="secondary" onClick={async () => {
          if (activeLink.expiresAt <= Date.now()) { setNow(Date.now()); return; }
          const feedback = (text: string) => setLink(current => current === activeLink ? { ...activeLink, feedback: text } : current);
          try {
            await navigator.clipboard.writeText(activeLink.href);
            feedback('Lien copié. Donnez-le seulement à l’adulte invité.');
          } catch {
            feedback('Le lien n’a pas pu être copié. Sélectionnez-le dans la case « Lien personnel d’invitation », puis copiez-le.');
          }
        }}>Copier le lien</Button>
      </Card> : null}
      <section className="space-y-3" aria-labelledby="adultes-acces"><h2 id="adultes-acces" className="font-display text-2xl">Les parents invités</h2>
        {!data.grants?.some(g => g.revokedAt === undefined) ? <p>Aucun autre adulte n’a encore accepté d’invitation.</p> : <>
          <p className="text-sm text-ink-soft">« Retirer cet accès » agit tout de suite, sans demander de confirmation. La personne ne verra plus les enfants, et ses appareils ne recevront plus rien. Ce qui est déjà sur ses appareils y reste. Pour revenir, il lui faudra une nouvelle invitation du responsable.</p>
          <p className="text-sm text-ink-soft">Un parent invité peut aussi retirer l’accès d’un autre parent invité, ou le sien. Personne ne peut retirer l’accès du responsable.</p>
          <ul className="space-y-3">{data.grants.filter(g => g.revokedAt === undefined).map(g => <li key={g.id} className="rounded-xl border border-line p-4">
          <p className="font-semibold">{g.name}</p><p className="text-sm">Parent de la famille</p>
          <Button variant="secondary" disabled={busy} onClick={() => void run(async () => { await request('family', { action: 'revoke', id: g.id }); setNote(`L’accès ${de(g.name)} a été retiré. Ce qui est déjà sur ses appareils n’est pas effacé.`); })}>Retirer cet accès</Button>
        </li>)}</ul></>}
      </section>
      {data.canInvite !== false ? <section className="space-y-3" aria-labelledby="invitations-liste"><h2 id="invitations-liste" className="font-display text-2xl">Les invitations</h2>
        {!data.invitations?.length ? <p>Vos invitations apparaîtront ici, avec leur état.</p> : <ul className="space-y-3">{[...data.invitations].reverse().map(i => <li key={i.id} className="space-y-2 rounded-xl border border-line p-4">
          <p className="break-words font-semibold">{i.name}{i.emailMasked ? ` (${i.emailMasked})` : ''}</p>
          <p className="text-sm">{statusText[pending(i.status) && i.expiresAt <= now ? 'expired' : i.status]} · {childNames(i.childKeys)}</p>
          {pending(i.status) && i.expiresAt > now ? <><p className="text-sm text-ink-soft">À accepter avant le {dates(i.expiresAt)}. Si vous l’annulez, son lien ne marchera plus.</p><Button variant="secondary" disabled={busy} onClick={() => void run(async () => {
            await request('family', { action: 'revoke', id: i.id });
            setLink(current => current?.id === i.id ? null : current);
            setNote('L’invitation a été annulée.');
          })}>Annuler cette invitation</Button></> : null}
        </li>)}</ul>}
      </section> : null}
    </>}
  </div>;
}

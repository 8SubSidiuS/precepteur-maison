"use client";

import Link from "next/link";
import { photoRequests } from "@/ui/parents/guide/content";
import { CLAUDE_PUBLIC_CLIENT_ID } from "@/shared/agent/claude-connection";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Check, CheckCircle2, Copy, ExternalLink, LockKeyhole } from "lucide-react";
import { Button, Card } from "@/ui/kit";

export type ClaudeClient = { id: string; label: string; connected?: boolean; can_plan?: boolean; can_prepare?: boolean };
export type ClaudeCredentials = { client_id: string; client_secret: string };
const CLAUDE_CONNECTORS = "https://claude.ai/customize/connectors";
const FIRST_REQUEST = photoRequests.lesson;
const STEPS = ["Ajouter Précepteur", "Copier les deux codes", "Autoriser la connexion"];

export function useRefreshConnectionsOnReturn(enabled: boolean, refresh: () => void) {
  useEffect(() => {
    if (!enabled) return;
    let pending: number | undefined;
    const schedule = () => {
      if (document.visibilityState === "hidden" || pending !== undefined) return;
      pending = window.setTimeout(() => {
        pending = undefined;
        if (document.visibilityState !== "hidden") refresh();
      }, 0);
    };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) schedule(); };
    window.addEventListener("focus", schedule);
    window.addEventListener("pageshow", restored);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(pending);
      window.removeEventListener("focus", schedule);
      window.removeEventListener("pageshow", restored);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [enabled, refresh]);
}

export function CopyValue({ label, value, sensitive = false, previewLabel }: {
  label: string;
  value: string;
  sensitive?: boolean;
  previewLabel?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const copiedLabel = label === "Adresse à coller dans Claude" ? "Adresse copiée"
    : label === "Faire le point sans rien modifier" ? "Demande de bilan copiée"
    : sensitive || label === "ID client OAuth" ? `${label} copié` : "Demande copiée";
  const input = useRef<HTMLInputElement>(null);
  const passage = useRef<HTMLTextAreaElement>(null);
  const preview = useRef<HTMLDetailsElement>(null);
  const longText = !sensitive && value.length > 90 && label !== "ID client OAuth" && label !== "Adresse à coller dans Claude";
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const field = <label className="block space-y-2 text-sm font-semibold">
      {label}
      {longText ? <textarea ref={passage} readOnly value={value} rows={4}
        onFocus={event => event.target.select()}
        className="block w-full max-h-72 resize-y [field-sizing:content] rounded-xl border border-line bg-raised p-3 text-base font-normal" />
        : <input ref={input} readOnly type={sensitive && !visible ? "password" : "text"}
        value={value} autoComplete="off" spellCheck={false}
        onFocus={event => event.target.select()}
        className="block w-full min-w-0 rounded-xl border border-line bg-raised p-3 font-mono text-sm font-normal" />}
    </label>;
  return <div className="min-w-0 space-y-2">
    {previewLabel && longText ? <details ref={preview}>
      <summary className="tap cursor-pointer py-2 text-sm font-semibold underline underline-offset-4">{previewLabel}</summary>
      {field}
    </details> : field}
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" size="sm" icon={copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        onClick={async () => {
          setError("");
          try { await navigator.clipboard.writeText(value); if (live.current) setCopied(true); }
          catch {
            if (!live.current) return;
            setCopied(false);
            if (preview.current) preview.current.open = true;
            setError(sensitive && !visible
              ? "La copie automatique n’a pas marché. Touchez « Afficher le secret », puis copiez-le vous-même."
              : "La copie automatique n’a pas marché. Copiez le texte sélectionné, puis collez-le dans Claude.");
            (passage.current ?? input.current)?.focus();
          }
        }}>{copied ? copiedLabel : `Copier ${label === "Adresse à coller dans Claude" ? "l’adresse" : label === "ID client OAuth" ? "l’identifiant" : label === "Secret client OAuth" ? "le secret" : label === "Faire le point sans rien modifier" ? "la demande de bilan" : label === "Demande pour une activité de dix minutes" ? "la demande d’activité" : "la demande"}`}</Button>
      {sensitive ? <Button variant="ghost" size="sm" onClick={() => setVisible(value => !value)}>{visible ? "Masquer le secret" : "Afficher le secret"}</Button> : null}
    </div>
    {copied ? <p role="status" className="text-sm text-ink-soft">C’est copié. Revenez dans Claude, puis collez.</p> : null}
    {error ? <p role="alert" className="text-sm">{error}</p> : null}
  </div>;
}

export function ClientCodes({ client }: { client: ClaudeCredentials }) {
  return <div className="space-y-6" key={client.client_id}>
    <CopyValue label="ID client OAuth" value={client.client_id} />
    <CopyValue label="Secret client OAuth" value={client.client_secret} sensitive />
    <p className="text-sm text-ink-soft">Ces codes ne seront plus visibles quand vous quitterez cet écran. Ne mettez jamais le secret dans une conversation ou une capture d’écran.</p>
  </div>;
}

function ScreenshotHelp({ src, alt, children }: { src: string; alt: string; children: ReactNode }) {
  return <details className="rounded-xl border border-line px-4 py-3">
    <summary className="cursor-pointer text-sm font-semibold">Voir cet écran de Claude en image</summary>
    <figure className="mt-4 space-y-2">
      <a href={src} target="_blank" rel="noopener noreferrer" className="block rounded-lg focus-visible:outline-2 focus-visible:outline-accent" aria-label="Agrandir la capture de Claude dans un nouvel onglet">
        {/* Capture recadrée à la source : aucun compte, historique ou code personnel. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} loading="lazy" className="h-auto w-full rounded-lg border border-line" />
      </a>
      <figcaption className="text-sm text-ink-soft">{children} Image du 15 novembre 2026. Les noms des boutons peuvent changer.</figcaption>
    </figure>
  </details>;
}

export function ClaudeConnectionGuide({ mcpUrl, automatic = false, client, clients, ready, checking, error, busy, onCreate, onRefresh, onForget }: {
  mcpUrl: string; automatic?: boolean; client: ClaudeCredentials | null; clients: ClaudeClient[];
  ready: boolean; checking: boolean; error: string; busy: boolean;
  onCreate: () => void; onRefresh: () => void; onForget: () => void;
}) {
  const simple = automatic && !client;
  const steps = simple ? ["Ajouter Précepteur", "Choisir la connexion", "Autoriser la connexion"] : STEPS;
  const [started, setStarted] = useState(false);
  const [step, setStep] = useState(0);
  const [target, setTarget] = useState<string | null>(null);
  const [pollPaused, setPollPaused] = useState(false);
  const [pollAttempt, setPollAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLElement>(null);
  const refresh = useRef(onRefresh);
  const checkingNow = useRef(checking);
  refresh.current = onRefresh;
  checkingNow.current = checking;
  useEffect(() => {
    if (client) { setStarted(true); setTarget(client.client_id); setStep(0); }
  }, [client]);
  const desiredTarget = client?.client_id ?? target;
  const connections = clients.filter(item => item.connected && (!desiredTarget || item.id === desiredTarget));
  const connected = connections.length > 0;
  const limited = connected && !connections.some(item => item.can_prepare === true);
  const unknown = limited && connections.some(item => typeof item.can_prepare !== 'boolean');
  const canPlan = connections.some(item => item.can_plan === true);
  const awaitingConsent = started && step === 2 && !connected;
  useRefreshConnectionsOnReturn(!awaitingConsent || !pollPaused, onRefresh);
  useEffect(() => {
    if (ready && target && !(simple && target === CLAUDE_PUBLIC_CLIENT_ID) && !clients.some(item => item.id === target)) {
      setTarget(null); setStarted(false); setStep(0);
    }
  }, [ready, clients, target, simple]);
  useEffect(() => {
    if (started) {
      heading.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView?.({ block: "start" });
    }
  }, [step, started, connected]);
  useEffect(() => {
    if (!awaitingConsent) return;
    setPollPaused(false);
    const check = () => { if (document.visibilityState !== "hidden" && !checkingNow.current) refresh.current(); };
    check();
    const timer = window.setInterval(check, 5000);
    const timeout = window.setTimeout(() => { window.clearInterval(timer); setPollPaused(true); }, 120000);
    return () => { window.clearInterval(timer); window.clearTimeout(timeout); };
  }, [awaitingConsent, pollAttempt]);

  const openClaude = <a href={CLAUDE_CONNECTORS} target="_blank" rel="noopener noreferrer"
    className="tap inline-flex max-w-full items-center justify-center gap-2 rounded-btn bg-accent px-5 py-3 font-semibold text-on-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
    Ouvrir Claude sur le web <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
  </a>;

  const activityRequest = <CopyValue label="Demande pour une activité de dix minutes" value="Avec le connecteur Précepteur, propose une activité de dix minutes pour réviser l’anglais sur le thème du jardin. Dis-moi où ouvrir l’activité et par quelle question terminer. Attends mon accord avant de créer un brouillon ou de générer de l’audio." />;

  return <section ref={panel} aria-label="Connexion de Claude" className="scroll-mt-4 space-y-5">
    {connected && ready && !error ? <Card tone="kelp" className="space-y-5 p-5 sm:p-7">
      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-1 size-7 shrink-0" aria-hidden="true" />
        <div className="min-w-0 space-y-2">
          <h2 ref={heading} tabIndex={-1} className="font-display text-2xl focus:outline-none">Claude est relié à Précepteur</h2>
          <p>{unknown ? "Les droits de création de brouillons restent à vérifier." : limited ? "Les droits de cette connexion sont limités." : "Copiez une demande et collez-la dans une conversation avec Claude."}</p>
          {clients.filter(c => c.connected).length > 1 && <p className="text-sm text-ink-soft">Plusieurs connexions sont actives. Les droits dépendent de celle utilisée dans Claude.</p>}
        </div>
      </div>
      {limited ? <div className="space-y-3">
        {canPlan ? <>
          <p>Vous pouvez demander une idée de séance dans Claude et la suivre dans Précepteur.</p>
          {activityRequest}
        </> : null}
        {unknown ? <p>Utilisez « Vérifier les droits » avant de reprendre une connexion ou de joindre une photo.</p> :
          <p>Pour préparer un devoir, Claude a besoin de lire le profil partagé de votre enfant et de créer des brouillons. Si vous le souhaitez, ouvrez dans Claude le connecteur Précepteur et reconnectez-le avec ces deux autorisations.</p>}
        {openClaude}
      </div> : <>
        <div className="flex flex-wrap gap-3 text-sm font-semibold underline underline-offset-4">
          <Link className="tap" href="/parents/guide#photo">Transformer une photo en leçon</Link>
          <Link className="tap" href="/parents/guide?objectif=devoir#photo">Reprendre un devoir en photo</Link>
          <Link className="tap" href="/parents/guide#exemples">Explorer les possibilités du MCP</Link>
        </div>
        <CopyValue label="Faire le point sans rien modifier" value="Avec Précepteur, résume les leçons, les devoirs envoyés et les dates à respecter. Que dois-je relire en premier ? Donne-moi le lien. Ne change rien." />
        <p className="text-sm text-ink-soft">Si Claude dit qu’un devoir est « reçu », c’est qu’il est arrivé sur un appareil. Votre enfant ne l’a pas forcément fait.</p>
        <details className="space-y-4">
          <summary className="cursor-pointer font-semibold">Préparer un cours, un devoir ou une activité</summary>
          <p>Si le professeur permet l’IA, masquez les noms, notes et réponses avant de joindre la photo dans Claude. Plus bas, gardez l’envoi direct décoché pour relire les leçons et les devoirs.</p>
          <CopyValue label="Demande à coller dans Claude" value={FIRST_REQUEST} />
          <CopyValue label="Préparer un contrôle" value="Avec Précepteur, retrouve la leçon du contrôle. Si la date ou le cours manque, demande-moi de préciser. Propose les jours de révision et donne-moi le lien pour confirmer la date. N’envoie rien à mon enfant." />
          <CopyValue label="Retrouver une fiche ou vérifier les voix" value="Avec Précepteur, retrouve la fiche que mon enfant ne voit pas ou n’entend pas. Si plusieurs sont possibles, demande-moi laquelle. Vérifie la date, la réception et les voix. Dis-moi où la chercher et donne-moi le lien parent. Ne renvoie rien et ne génère aucun son." />
          <CopyValue label="Comprendre les changements récents" value="Avec Précepteur, retrouve les fiches modifiées ces sept derniers jours. Qu’est-ce qui a été envoyé, remplacé ou retiré ? Si deux fiches se ressemblent, explique-moi la différence. Donne-moi les liens et indique ce que je dois décider. Ne change rien." />
          <CopyValue label="Reprendre une photo déjà envoyée" value="Avec Précepteur, retrouve le document scolaire que nous avions commencé. S’il y en a plusieurs, demande-moi lequel. Montre-moi les passages à confirmer et attends ma réponse. N’envoie rien à mon enfant." />
          {activityRequest}
          <CopyValue label="Retrouver les leçons de mon enfant" value="Avec Précepteur, montre-moi les leçons à faire, terminées et archivées. Compte chaque leçon une seule fois, y compris les leçons intégrées." />
          <CopyValue label="Demande pour un cours d’anglais" value="Crée dans Précepteur un cours d’anglais sur le cerf-volant. Utilise « the wind » pour parler du vent et « wind the string » pour enrouler la ficelle. Fais prononcer ces deux expressions avec la voix anglaise et donne-moi le lien du brouillon." />
          <CopyValue label="Demande pour un cours sur les circuits" value="Crée dans Précepteur une leçon originale sur la série et la dérivation. Fais fermer un interrupteur, puis prédire ce qui arrive à L2 quand on dévisse L1 dans les deux montages. Essaie chaque figure et donne-moi le lien de relecture." />
          <CopyValue label="Demande pour un cours de géométrie" value="Crée dans Précepteur une leçon originale sur la médiatrice de [AB], avec AB = 6 cm. Fais déplacer M et comparer MA et MB avant de donner la propriété. Essaie la figure puis donne-moi le lien de relecture." />
          <CopyValue label="Demande pour l’Observatoire" value="Prépare dans Précepteur une expérience où mon enfant chronomètre la chute d’un ballon lâché à 1,50 m sur la Lune. Donne-moi le lien pour la relire." />
        </details>
        <div className="flex flex-wrap items-center gap-4">
          <a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer" className="tap inline-flex items-center gap-2 rounded-btn bg-accent px-5 py-3 font-semibold text-on-accent">Ouvrir une conversation <ExternalLink className="size-4" aria-hidden="true" /></a>
          <Link href="/parents/a-valider" className="tap inline-flex items-center underline">Cours et devoirs à relire</Link>
        </div>
      </>}
      <Button variant="secondary" disabled={checking} onClick={onRefresh}>Vérifier les droits</Button>
      {client ? <Button variant="ghost" onClick={onForget}>Fermer les codes de connexion</Button> : null}
      <p className="text-sm text-ink-soft">Cette vérification ne crée aucun cours.</p>
    </Card> : null}

    {!connected && !started ? <Card className="space-y-5 p-5 sm:p-7">
      <h2 className="font-display text-2xl">Relier votre compte Claude</h2>
      <p>Précepteur vous guide en trois étapes. Gardez cette page ouverte : vous ferez quelques allers-retours avec Claude.</p>
      <ol className="grid gap-3 text-sm sm:grid-cols-3">
        {steps.map((label, index) => <li key={label} className="flex items-center gap-2"><span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-line font-semibold">{index + 1}</span>{label}</li>)}
      </ol>
      {clients.length && !simple ? <p className="text-sm text-ink-soft">Une connexion a déjà été préparée, mais son autorisation n’est pas confirmée. Reprenez le guide avant de créer de nouveaux codes.</p> : null}
      <Button variant="primary" disabled={busy || !ready} onClick={() => {
        if (simple) { setStarted(true); setTarget(CLAUDE_PUBLIC_CLIENT_ID); }
        else if (clients.length) setStarted(true); else onCreate();
      }} iconRight={<ArrowRight aria-hidden="true" />}>{busy ? "Préparation de la connexion…" : clients.length && !simple ? "Reprendre la connexion" : "Me guider pour relier Claude"}</Button>
      <p className="flex items-start gap-2 text-sm text-ink-soft"><LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden="true" />C’est vous qui décidez de ce qui est envoyé à votre enfant.</p>
    </Card> : null}

    {!connected && started ? <Card className="space-y-6 p-5 sm:p-7">
      <nav aria-label="Étapes pour connecter Claude">
        <ol className="grid grid-cols-3 gap-2">
          {steps.map((label, index) => <li key={label}><button type="button" onClick={() => setStep(index)} aria-current={step === index ? "step" : undefined}
            className={`tap flex h-full w-full flex-col items-start gap-2 border-t-[3px] px-1 py-3 text-left text-xs sm:text-sm ${step === index ? "border-accent font-semibold text-ink" : "border-line text-ink-soft"}`}><span>Étape {index + 1}</span><span>{label}</span></button></li>)}
        </ol>
      </nav>
      <div className="space-y-2">
        <p className="text-sm text-ink-soft">{step === 2 ? "Dans Précepteur, puis dans Claude" : "Dans Claude sur le web"}</p>
        <h2 ref={heading} tabIndex={-1} className="font-display text-2xl focus:outline-none">{steps[step]}</h2>
      </div>
      {step === 0 ? <div className="space-y-5">
        <p>Ouvrez Claude avec votre compte habituel, puis choisissez <strong>Connecteurs → Ajouter → Personnalisé → Web</strong>. Selon la version, l’option peut s’appeler « Ajouter un connecteur personnalisé ». Un connecteur est le lien entre Claude et une autre application, ici Précepteur.</p>
        {openClaude}
        <ScreenshotHelp src="/aide/claude/menu-connecteurs-20261115.jpg" alt="Dans les connecteurs de Claude, le menu Ajouter propose Ajouter un connecteur personnalisé.">Le bouton « Ajouter » se trouve en haut à droite.</ScreenshotHelp>
        <div className="space-y-4 rounded-xl border border-line p-4">
          <p>Dans le premier champ, écrivez <strong>Précepteur</strong>.</p>
          <CopyValue label="Adresse à coller dans Claude" value={mcpUrl} />
          <p className="text-sm">Collez cette adresse dans le deuxième champ, puis choisissez <strong>Continuer</strong>.</p>
        </div>
        <ScreenshotHelp src="/aide/claude/ajouter-adresse-20261115.jpg" alt="Premier écran d’ajout dans Claude : nom Précepteur, adresse du serveur, puis bouton Continuer.">Utilisez l’adresse à copier ci-dessus, propre à votre famille.</ScreenshotHelp>
        <Button variant="secondary" block onClick={() => setStep(1)}>J’ai cliqué sur Continuer dans Claude</Button>
      </div> : step === 1 && simple ? <div className="space-y-5">
        <p>Dans Claude, gardez <strong>Se connecter maintenant</strong>, puis choisissez <strong>Utiliser l’identité publiée de Claude</strong>.</p>
        <div className="rounded-xl border border-kelp/30 bg-kelp-soft p-4">
          <p className="font-semibold">Aucun identifiant ni secret à copier</p>
          <p className="mt-1 text-sm">Claude se présente lui-même à Précepteur. Vous n’avez aucun code à créer.</p>
        </div>
        <p>Choisissez <strong>Ajouter</strong>. Si Claude affiche ensuite <strong>Connecter</strong>, choisissez aussi ce bouton.</p>
        <Button variant="primary" block onClick={() => setStep(2)}>J’ai ajouté Précepteur dans Claude</Button>
        <Button variant="ghost" onClick={() => setStep(0)}>Revenir à l’adresse</Button>
      </div> : step === 1 ? <div className="space-y-5">
        <p>Dans Claude, choisissez <strong>Se connecter maintenant</strong>, puis <strong>Utiliser votre propre client OAuth</strong>.</p>
        <div className="rounded-xl border-2 border-wax bg-wax-soft p-4">
          <p className="font-semibold">Les deux champs sont nécessaires</p>
          <p className="mt-1 text-sm">Collez aussi le secret, même si Claude indique « optionnel ». Il est nécessaire pour Précepteur.</p>
        </div>
        {client ? <ClientCodes client={client} /> : <div className="space-y-3 rounded-xl border border-line p-4">
          <p>Les codes déjà créés ne peuvent plus être affichés. Si vous les avez déjà collés dans Claude, passez à l’étape suivante.</p>
          <Button disabled={busy || !ready} onClick={onCreate}>{busy ? "Création des codes…" : "Je n’ai plus les codes : en créer de nouveaux"}</Button>
          <p className="text-sm text-ink-soft">Dans ce cas, retirez l’entrée Précepteur incomplète de Claude, puis recommencez son ajout avec les nouveaux codes.</p>
        </div>}
        <p>Une fois les deux champs remplis, choisissez <strong>Ajouter</strong> dans Claude.</p>
        <Button variant="primary" block onClick={() => setStep(2)}>Les deux codes sont collés dans Claude</Button>
        <Button variant="ghost" onClick={() => setStep(0)}>Revenir à l’adresse</Button>
      </div> : <div className="space-y-5">
        <p>Si Claude affiche <strong>Connecter</strong> ou <strong>Se reconnecter</strong>, choisissez ce bouton. Précepteur s’ouvre pour vous demander votre accord.</p>
        <ol className="list-inside list-decimal space-y-3">
          <li>Confirmez votre accès parent si Précepteur le demande.</li>
          <li>Lisez les droits accordés à Claude, puis choisissez <strong>Autoriser la connexion</strong>.</li>
          <li>Attendez que Claude s’affiche à nouveau. Vous devez y voir Précepteur et la liste de ce qu’il permet (ses « outils »).</li>
        </ol>
        <div className="space-y-3 rounded-xl border border-line bg-raised p-4" aria-live="polite">
          <p className="font-semibold">{error ? "La vérification est indisponible" : checking ? "Vérification de la connexion…" : "En attente de l’autorisation de Claude"}</p>
          <p className="text-sm">{error ? "La connexion a peut-être réussi. Vérifiez à nouveau quand vous aurez du réseau." : pollPaused ? "La vérification automatique est en pause. Vous pouvez la relancer sans recréer les codes." : "Cette page se mettra à jour toute seule quand la connexion sera faite. Gardez-la ouverte."}</p>
          <Button variant="secondary" disabled={checking} onClick={() => setPollAttempt(value => value + 1)}>{checking ? "Vérification…" : "Vérifier maintenant"}</Button>
        </div>
        {openClaude}
        <Button variant="ghost" onClick={() => setStep(1)}>{simple ? "Revoir le choix dans Claude" : "Revoir les deux codes à copier"}</Button>
      </div>}
    </Card> : null}

    {error ? <div role="alert" className="space-y-3 rounded-xl border border-line p-4"><p>{error}</p><Button disabled={checking} onClick={onRefresh}>Réessayer le chargement des connexions</Button></div> : null}
    {!ready && !error ? <p role="status">Vérification des connexions déjà présentes…</p> : null}
    <details className="space-y-4 rounded-xl border border-line p-4">
      <summary className="cursor-pointer font-semibold">Un blocage ? Trouver la bonne solution</summary>
      <div className="mt-4 space-y-5 text-sm">
        <div><h3 className="font-semibold">Je suis sur un téléphone</h3><p>Ouvrez Claude sur le web, dans le même navigateur que Précepteur. Gardez les deux onglets ouverts et revenez ici entre les copies. Une fois la connexion terminée, vous pourrez utiliser l’application Claude.</p></div>
        <div><h3 className="font-semibold">Claude dit que Précepteur existe déjà</h3><p>Ouvrez l’entrée existante et choisissez Connecter ou Se reconnecter. Si les codes doivent être remplacés, Claude demande de retirer cette entrée puis de l’ajouter de nouveau.</p></div>
        {simple ? <div><h3 className="font-semibold">Claude demande des codes ou refuse la connexion</h3><p>Revenez à l’étape 2 et choisissez « Utiliser l’identité publiée de Claude ». Pour une ancienne entrée utilisant des codes perdus, retirez cette entrée dans Claude puis ajoutez-la de nouveau avec ce guide.</p></div> : null}
        {!simple ? <div><h3 className="font-semibold">Claude affiche « Impossible de connecter » avec une ancienne connexion à codes</h3><p>Vérifiez que l’identifiant et le secret ont tous les deux été collés, sans espace ajouté. Le champ secret doit être rempli malgré la mention « optionnel ». Une entrée existante ne peut pas être modifiée dans Claude.</p></div> : null}
        <div><h3 className="font-semibold">La fenêtre de clé d’accès ne s’ouvre pas</h3><p>Vérifiez votre gestionnaire de mots de passe et annulez une ancienne demande restée ouverte. Si vous essayez une fenêtre privée, faites toute la connexion dans cette fenêtre, y compris la connexion à votre compte Claude.</p></div>
        {!simple ? <div><h3 className="font-semibold">J’ai perdu les codes</h3><p>Si Claude est déjà relié, vous n’en avez plus besoin. Sinon, créez deux nouveaux codes à l’étape 2. Les anciens ne peuvent pas être retrouvés.</p></div> : null}
        <a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 underline">Consulter l’aide officielle de Claude <ExternalLink className="size-4" aria-hidden="true" /></a>
      </div>
    </details>
  </section>;
}

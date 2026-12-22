"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Clock3, ShieldCheck } from "lucide-react";
import { Button, Card } from "@/ui/kit";
import {
  AGENT_SESSION_EXPIRED_EVENT,
  AGENT_SESSION_CONFIRMED_EVENT,
  AgentHttpError,
  agentFetch,
  parentSessionDeadline,
  parentSessionClock,
  remainingParentSessionMs,
  type ParentSessionClock,
  registerParent,
  unlockParent,
  loginParentWithCode,
  logoutParent,
  repairParentConnection,
  parentLoginTarget,
} from "./client";
import { errorMessage } from "@/shared/errorMessage";
const EXPIRED_MESSAGE =
  "Votre confirmation a expiré. Confirmez à nouveau votre identité, puis recommencez ce que vous étiez en train de faire. Rien ne repartira tout seul.";
const REOPENED_MESSAGE =
  "Votre accès parent s’était fermé. Si vous aviez commencé une action, vérifiez si elle a été faite avant de la recommencer. Rien ne repartira tout seul.";
/** Le même réglage manquant bloque Claude et la gestion de la famille : ici, le parent n’a rien demandé à Claude, on ne lui en parle pas. */
const FAMILY_NOT_READY =
  "La gestion de la famille n’est pas encore activée. Montrez ce message à la personne qui a installé Précepteur.";
export function PasskeyGate({ children, purpose, beforeLogin }: { children: ReactNode; purpose?: "claude" | "family" | "oauth"; beforeLogin?: ReactNode }) {
  const [state, setState] = useState<{
    enrolled: boolean;
    authenticated: boolean;
    account_enrollment?: boolean;
  } | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [accessInterrupted, setAccessInterrupted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [code, setCode] = useState("");
  const [loginCode, setLoginCode] = useState("");
  const [logoutError, setLogoutError] = useState("");
  const [loginTarget, setLoginTarget] = useState<Awaited<ReturnType<typeof parentLoginTarget>> | null>(null);
  const explain = (e: unknown, fallback: string) =>
    purpose === "family" && e instanceof AgentHttpError && e.status === 503 && e.message.includes("connexion avec Claude")
      ? FAMILY_NOT_READY
      : errorMessage(e, fallback);
  const explainStatus = useRef(explain);
  useEffect(() => { explainStatus.current = explain; });
  const statusEpoch = useRef(0);
  const authenticated = useRef(false);
  const mounted = useRef(false);
  const deadline = useRef<ParentSessionClock | null>(null);
  const expiryTimer = useRef<number | undefined>(undefined);
  const expire = useCallback(() => {
    ++statusEpoch.current;
    if (authenticated.current) setAccessInterrupted(true);
    authenticated.current = false;
    setInfo("");
    deadline.current = null;
    setLoginTarget(null);
    window.clearTimeout(expiryTimer.current);
    setState((current) =>
      current ? { ...current, authenticated: false } : current,
    );
    setError(EXPIRED_MESSAGE);
  }, []);
  const armExpiry = useCallback(
    (expiresAt: ParentSessionClock) => {
      window.clearTimeout(expiryTimer.current);
      deadline.current = expiresAt;
      const remaining = remainingParentSessionMs(expiresAt);
      if (remaining <= 0) {
        expire();
        return false;
      }
      expiryTimer.current = window.setTimeout(expire, remaining);
      return true;
    },
    [expire],
  );
  const refreshStatus = useRef<() => void>(() => undefined);
  useEffect(() => {
    mounted.current = true;
    let live = true;
    let latestCheck = 0;
    const check = () => {
      if (document.visibilityState === "hidden") return;
      // A sleeping tab must close immediately on return, even if the network is unavailable.
      if (
        authenticated.current &&
        deadline.current !== null &&
        remainingParentSessionMs(deadline.current) <= 0
      )
        expire();
      const epoch = ++statusEpoch.current;
      const checkId = ++latestCheck;
      if (!authenticated.current) setChecking(true);
      const startedAt = parentSessionClock();
      void agentFetch<{
        enrolled: boolean;
        authenticated: boolean;
        account_enrollment?: boolean;
        expires_in_ms?: number;
      }>("auth", {
        action: "status",
      })
        .then((s) => {
          if (!live || epoch !== statusEpoch.current) return;
          if (authenticated.current && !s.authenticated) {
            setAccessInterrupted(true);
            setError(EXPIRED_MESSAGE);
          }
          if (s.authenticated) {
            // Older servers lack a TTL: polling must not extend their first local deadline.
            const expiresAt =
              s.expires_in_ms === undefined && deadline.current !== null
                ? deadline.current
                : parentSessionDeadline(s.expires_in_ms, startedAt);
            if (!armExpiry(expiresAt)) {
              setState({ enrolled: s.enrolled, authenticated: false, account_enrollment: s.account_enrollment });
              return;
            }
          } else {
            deadline.current = null;
            window.clearTimeout(expiryTimer.current);
          }
          authenticated.current = s.authenticated;
          setState(s);
        })
        .catch((e) => {
          if (live && epoch === statusEpoch.current)
            setError(explainStatus.current(e, "Le serveur de votre famille ne répond pas. Vérifiez votre connexion à Internet, puis rechargez la page."));
        })
        .finally(() => {
          if (live && checkId === latestCheck) setChecking(false);
        });
    };
    const confirm = (event: Event) => {
      const expiresAt = (
        event as CustomEvent<{ deadline?: ParentSessionClock }>
      ).detail?.deadline;
      // A notification only updates an already open gate; it never grants access.
      if (
        !authenticated.current ||
        !expiresAt ||
        !Number.isFinite(expiresAt.wall) ||
        !Number.isFinite(expiresAt.monotonic)
      )
        return;
      ++statusEpoch.current;
      armExpiry(expiresAt);
    };
    refreshStatus.current = check;
    check();
    const timer = window.setInterval(check, 30000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    window.addEventListener(AGENT_SESSION_EXPIRED_EVENT, expire);
    window.addEventListener(AGENT_SESSION_CONFIRMED_EVENT, confirm);
    return () => {
      live = false;
      mounted.current = false;
      window.clearInterval(timer);
      window.clearTimeout(expiryTimer.current);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.removeEventListener(AGENT_SESSION_EXPIRED_EVENT, expire);
      window.removeEventListener(AGENT_SESSION_CONFIRMED_EVENT, confirm);
    };
  }, [armExpiry, expire]);
  if (state?.authenticated) return (
    <>
      {accessInterrupted ? (
        <p role="status" className="rounded-xl border border-line bg-raised p-4">
          {REOPENED_MESSAGE}
        </p>
      ) : null}
      {logoutError ? <p role="alert">{logoutError}</p> : null}
      <div className="flex justify-end">
        <Button variant="secondary" disabled={busy} onClick={async () => {
          setBusy(true);
          setLogoutError("");
          try {
            await logoutParent();
            if (!mounted.current) return;
            expire();
            setAccessInterrupted(false);
            setError(""); setInfo(""); setInfo("La connexion parent est fermée sur cet appareil.");
          } catch (e) {
            if (mounted.current) setLogoutError(errorMessage(e, "La connexion parent est peut-être encore ouverte. Vérifiez votre connexion à Internet, puis réessayez."));
          } finally {
            if (mounted.current) setBusy(false);
          }
        }}>Fermer la connexion parent</Button>
      </div>
      {busy ? <p role="status">Fermeture de la connexion…</p> : children}
    </>
  );
  return (
    <>{beforeLogin}<Card className="parent-confirm mx-auto max-w-xl space-y-5 p-6">
      <h2 className="flex items-center gap-3 font-display text-2xl"><ShieldCheck className="size-7 shrink-0 text-kelp" aria-hidden="true" />{purpose === "claude" || purpose === "oauth" ? "D’abord, confirmez votre accès parent" : "Votre accès parent"}</h2>
      <p className="text-ink-soft">
        {purpose === "oauth"
          ? "Le code parent à quatre chiffres a ouvert l’Espace Parents. Confirmez maintenant votre identité pour voir ce que Claude demande à lire et à modifier."
          : purpose === "claude"
          ? "Confirmez votre identité avant d’autoriser le partage avec Claude."
          : purpose === "family"
            ? "Confirmez votre identité pour gérer la famille : ses adultes, ses appareils, ses rappels et le coffre familial, la copie en ligne du travail des enfants."
            : "Confirmez votre identité pour relire les brouillons de Claude et gérer ses connexions."}
      </p>
      <p className="flex items-start gap-2 text-sm text-ink-soft">
        <Clock3 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        La confirmation reste valable huit heures sur ce navigateur.
      </p>
      {(!state || state.enrolled) && <p>Pour confirmer, utilisez votre clé d’accès : votre empreinte, votre visage ou le code de votre téléphone ou de votre ordinateur.</p>}
      {purpose === "oauth" && <p className="text-sm text-ink-soft">Vous pourrez ensuite autoriser ou refuser la connexion. Si la demande a expiré dans Claude, relancez-la depuis ses réglages de connexion.</p>}
      {purpose === "family" && <p className="text-sm">Le code parent à quatre chiffres ne suffit pas ici.</p>}
      {purpose === "claude" ? <p className="text-sm text-ink-soft">Ensuite, nous vous guiderons pour ajouter Précepteur dans Claude. Aucun cours ne sera envoyé pendant cette configuration.</p> : null}
      {state && !state.enrolled && state.account_enrollment ? <p>
        Votre invitation vous donne un accès parent. Créez votre propre clé d’accès (empreinte, visage ou code de votre appareil) pour confirmer les actions importantes et connecter votre Claude. Vous n’avez pas besoin du code ou de la clé d’un autre parent.
      </p> : null}
      {state && !state.enrolled && !state.account_enrollment ? (
        <>
          <p>
            C’est la première fois : saisissez le code famille, le code long qui
            relie vos appareils. Si vous ne l’avez pas, demandez-le à la personne
            qui a installé Précepteur. Créez ensuite votre clé d’accès
            (empreinte, visage ou code de votre appareil).
          </p>
          <label className="block space-y-2">
            Code famille
            <input
              type="password"
              disabled={busy}
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="block w-full rounded-xl border border-line bg-paper p-3"
            />
          </label>
        </>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-btn bg-hint-soft p-3 text-ink">{error}</p>
      ) : null}
      {info ? <p role="status" className="text-ink">{info}</p> : null}
      <Button
        className="w-full"
        disabled={busy || checking || (!!state && !state.enrolled && !state.account_enrollment && !code)}
        onClick={async () => {
          if (!state) {
            setError(""); setInfo("");
            refreshStatus.current();
            return;
          }
          ++statusEpoch.current;
          setBusy(true);
          setError(""); setInfo("");
          try {
            const confirmation = state?.enrolled
              ? await unlockParent()
              : await registerParent(code, () => mounted.current);
            if (!mounted.current) return;
            ++statusEpoch.current;
            if (!armExpiry(confirmation.deadline)) return;
            authenticated.current = true;
            setCode("");
            setState({ enrolled: true, authenticated: true });
          } catch (e) {
            if (!mounted.current) return;
            // Une annulation et une clé indisponible peuvent produire la même erreur.
            if (state.enrolled && (e instanceof Error || e instanceof DOMException) && e.name === "NotAllowedError") {
              setError("Le navigateur n’a pas confirmé votre identité. Réessayez avec l’appareil ou le gestionnaire de mots de passe qui contient votre clé d’accès Précepteur. Si vous n’avez plus cette clé, ouvrez « Utiliser un code de connexion parent » ci-dessous.");
            } else {
              setError(explain(e, "Votre identité n’a pas été confirmée. Réessayez."));
            }
          } finally {
            if (mounted.current) setBusy(false);
          }
        }}
      >
        {checking
          ? "Vérification de l’accès parent…"
          : busy
          ? "Confirmation…"
          : !state
            ? "Réessayer la connexion"
            : state.enrolled
              ? "Confirmer mon identité"
              : "Créer ma clé d’accès"}
      </Button>
      {busy ? <p role="status" className="text-sm text-ink-soft">Validez la demande dans la fenêtre de votre navigateur ou de votre gestionnaire de mots de passe. Si elle est masquée, regardez son icône dans la barre du navigateur.</p> : null}
      {error ? (
        <details className="space-y-3">
          <summary className="tap cursor-pointer py-2 font-semibold">Dépanner la connexion</summary>
          <Button variant="secondary" disabled={busy} onClick={async () => {
            setBusy(true); setError(""); setInfo("");
            try {
              await repairParentConnection(); if (!mounted.current) return;
              expire(); setState(null); setError(""); setInfo(""); setInfo("La connexion est réparée. Confirmez votre identité pour ouvrir l’accès parent."); refreshStatus.current();
            } catch (e) { if (mounted.current) setError(errorMessage(e, "La réparation n’a pas marché. Vérifiez votre connexion à Internet, puis réessayez.")); }
            finally { if (mounted.current) setBusy(false); }
          }}>Réparer une connexion expirée</Button>
          <Button variant="secondary" disabled={busy} onClick={async () => {
            setBusy(true); setError(""); setInfo("");
            try { await logoutParent(); if (!mounted.current) return; expire(); setError(""); setInfo(""); setInfo("La connexion parent est fermée sur ce navigateur."); refreshStatus.current(); }
            catch (e) { if (mounted.current) setError(errorMessage(e, "La connexion parent est peut-être encore ouverte. Vérifiez votre connexion à Internet, puis réessayez.")); }
            finally { if (mounted.current) setBusy(false); }
          }}>Fermer la connexion parent</Button>
        </details>
      ) : null}
      <details className="space-y-3">
        <summary className="tap cursor-pointer py-2 font-semibold">Utiliser un code de connexion parent</summary>
        <p>C’est un code de secours, si votre clé d’accès ne marche pas. Il sert une seule fois, pendant quinze minutes au plus. La personne qui a installé Précepteur vous le prépare.</p>
        <p className="text-sm text-ink-soft">Ce n’est ni le code parent (4 chiffres), ni le code famille (long).</p>
        <Button variant="secondary" disabled={busy} onClick={async () => {
          setBusy(true); setError(""); setInfo("");
          try { const target = await parentLoginTarget(); if (mounted.current) setLoginTarget(target); }
          catch (e) { if (mounted.current) setError(explain(e, "Les instructions n’ont pas pu être préparées. Vérifiez votre connexion à Internet, puis réessayez.")); }
          finally { if (mounted.current) setBusy(false); }
        }}>Afficher les instructions</Button>
        {loginTarget ? <div className="space-y-2">
          <p>Envoyez cette ligne à la personne qui a installé Précepteur. Elle la lance sur son ordinateur : le code arrive dans un fichier privé. Saisissez ensuite ce code ici. La ligne ne contient ni clé ni code.</p>
          <code className="block break-all rounded-xl bg-raised p-3">bash ./scripts/vps/connexion-parent-context.sh --context-ref {loginTarget.contextRef} --epoch {loginTarget.authEpoch} --generation {loginTarget.authGeneration}</code>
        </div> : null}
        <label className="block space-y-2">
          Code de connexion parent
          <input type="password" autoComplete="one-time-code" maxLength={100}
            disabled={busy} value={loginCode} onChange={(e) => setLoginCode(e.target.value)}
            className="block w-full rounded-xl border border-line bg-paper p-3" />
        </label>
        <Button disabled={busy || !loginCode.trim()} onClick={async () => {
          ++statusEpoch.current;
          setBusy(true);
          setError(""); setInfo("");
          try {
            const confirmation = await loginParentWithCode(loginCode);
            if (!mounted.current) return;
            ++statusEpoch.current;
            if (!armExpiry(confirmation.deadline)) return;
            authenticated.current = true;
            setLoginCode("");
            setState((current) => ({ enrolled: current?.enrolled ?? false, authenticated: true }));
          } catch (e) {
            if (mounted.current) setError(explain(e, "La connexion n’a pas marché. Vérifiez votre connexion à Internet, puis réessayez."));
          } finally {
            if (mounted.current) setBusy(false);
          }
        }}>{busy ? "Connexion…" : "Ouvrir l’accès parent"}</Button>
      </details>
    </Card></>
  );
}

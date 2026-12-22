"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Card } from "@/ui/kit";
import { PasskeyGate } from "@/ui/agent/PasskeyGate";
import { agentFetch } from "@/ui/agent/client";
import { ParentGate } from "@/ui/shell/ParentShell";
import { errorMessage } from "@/shared/errorMessage";
type ClientInfo = { label: string; scope: string; redirect_host?: string; denial_redirect?: string };

function Consent() {
  const params = useSearchParams();
  const query = params.toString();
  return <ConsentRequest key={query} query={query} />;
}
function ConsentRequest({ query }: { query: string }) {
  const [client, setClient] = useState<ClientInfo | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const live = useRef(true);
  useEffect(() => {
    let current = true;
    live.current = true;
    setError("");
    void agentFetch<ClientInfo>(`oauth/info?${query}`)
      .then((c) => {
        if (!current) return;
        setClient(c);
      })
      .catch((e) => {
        if (current) setError(errorMessage(e, "Cette demande n’a pas pu se charger. Vérifiez votre connexion à Internet, puis rechargez la page."));
      });
    return () => {
      current = false;
      live.current = false;
    };
  }, [query, retry]);
  return (
    <div className="mx-auto max-w-xl space-y-6 py-10">
      <h1 className="font-display text-3xl">
        Connecter Claude à Précepteur
      </h1>
      {error ? <p role="alert">{error}</p> : null}
      {!client && error ? (
        <Button onClick={() => setRetry((attempt) => attempt + 1)}>
          Réessayer le chargement de la demande
        </Button>
      ) : !client ? <p>Chargement de la demande…</p> : null}
      {client ? (
        <PasskeyGate purpose="oauth">
          <Card className="space-y-5 p-6">
            <h2 className="font-display text-2xl">Autoriser {client.label} ?</h2>
            <p>Claude est une IA de la société Anthropic. Ce qu’il lit dans Précepteur est envoyé à cette société.</p>
            {client.redirect_host ? <p className="text-sm text-ink-soft">Après votre choix, vous reviendrez sur <strong>{client.redirect_host}</strong>.</p> : null}
            {client.scope.split(" ").includes("family:read") && <p>
              Claude pourra voir les prénoms de la liste de la famille et ce que vous partagez : classe, matières, style des textes, passions.
            </p>}
            {client.scope.split(" ").includes("drafts:write") && <p>
              Il pourra enregistrer le texte lu sur vos photos, et créer, modifier ou jeter des brouillons. Pour les contenus déjà envoyés par cette connexion, il verra les dates prévues et s’ils sont arrivés sur un appareil.
            </p>}
            {client.scope.split(" ").includes("family:read") && client.scope.split(" ").includes("drafts:write") && <p>
              Il verra aussi les leçons à faire, terminées et archivées, mais pas si un devoir est fait. S’il enregistre le texte d’un cours sans créer de brouillon, ce texte est gardé 14 jours.
            </p>}
            {client.scope.split(" ").includes("drafts:write") && <p>
              Vous relisez chaque contenu avant son envoi. Claude peut envoyer sans votre relecture seulement si vous l’avez autorisé dans « Connecter Claude », enfant par enfant.
            </p>}
            <p>
              Claude ne voit ni le journal de l’enfant, ni ses réponses, ni ses notes, ni vos codes.
              Vous pouvez retirer cette connexion à tout moment dans la page
              « Connecter Claude » de l’Espace Parents.
            </p>
            <p className="rounded-xl bg-accent-soft p-3 text-sm">Après votre accord, restez dans ce navigateur et terminez aussitôt la connexion. Si Claude affiche un compte, vérifiez que c’est bien le vôtre. Si la connexion expire, relancez-la depuis les réglages de Claude.</p>
            <Button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const r = await agentFetch<{ redirect: string }>(
                    "oauth/approve",
                    { query },
                  );
                  if (live.current) window.location.assign(r.redirect);
                } catch (e) {
                  if (!live.current) return;
                  setError(
                    errorMessage(e, "L’accord n’a pas pu être envoyé. Vérifiez votre connexion à Internet, puis réessayez."),
                  );
                  setBusy(false);
                }
              }}
            >
              {busy ? "Connexion…" : "Autoriser la connexion"}
            </Button>
          </Card>
        </PasskeyGate>
      ) : null}
      {client && !busy && <a href={client.denial_redirect ?? "/parents/reglages/agent"}
        rel="noreferrer" className="block text-accent underline">
        {client.denial_redirect ? "Refuser la connexion" : "Annuler"}
      </a>}
    </div>
  );
}
export default function Page() {
  return (
    <ParentGate>
      <Suspense fallback={<p>Chargement…</p>}>
        <Consent />
      </Suspense>
    </ParentGate>
  );
}

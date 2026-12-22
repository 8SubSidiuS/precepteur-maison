'use client';

/**
 * « Mes passions » : la liste (ajout, retrait — la dernière reste), l'univers du chemin avec aperçu,
 * le dosage dans les devoirs + « Mode direct ce soir », et la question de renouvellement
 * « toujours à fond sur … ? » (anti-lassitude, toutes les 4 semaines).
 */

import { Plus, RotateCcw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore, type ActivePassion } from '@/stores/usePrecepteurStore';
import { DosagePicker } from '@/ui/bienvenue/DosagePicker';
import { PassionGlyph } from '@/ui/bienvenue/PassionGlyph';
import { PassionPreview } from '@/ui/bienvenue/PassionPreview';
import { Button, Card, IconButton, Toggle } from '@/ui/kit';
import { AddPassionSheet } from './AddPassionSheet';
import { daysSince, isRenewalDue, markChecked, readLastCheck, snoozeOneWeek } from './renewal';
import { Panels, SectionShell } from './SectionShell';
import { UniversBlock } from './UniversBlock';

function listLabels(passions: ActivePassion[]): string {
  const labels = passions.slice(0, 3).map((p) => p.label);
  try {
    return new Intl.ListFormat('fr', { style: 'long', type: 'conjunction' }).format(labels);
  } catch {
    return labels.join(', ');
  }
}

/* ---------- Liste ---------- */

/**
 * Le dernier geste sur la liste, dit en une phrase : une seule à la fois. « Ajoutée » et « retirée » côte à côte
 * pour la même passion (ajoutée par erreur puis retirée, ou l'inverse) se contrediraient.
 */
type Notice = { kind: 'added'; label: string } | { kind: 'removed'; passion: ActivePassion; remettre: () => void } | null;

function PassionList({
  onAdd,
  onCheck,
  notice,
  onNotice,
}: {
  onAdd: () => void;
  onCheck: () => void;
  notice: Notice;
  onNotice: (notice: Notice) => void;
}) {
  const passions = usePrecepteurStore((s) => s.passions);
  const removePassion = usePrecepteurStore((s) => s.removePassion);
  const [open, setOpen] = useState<string | null>(null);
  const last = passions.length <= 1;

  const remove = (passion: ActivePassion) => {
    const owner = useFamilyStore.getState().activeProfileId;
    const avant = usePrecepteurStore.getState().activeGenome.passions_20_80_policy.active_passions;
    removePassion(passion.id);
    const apres = usePrecepteurStore.getState().passions;
    const reglesApres = usePrecepteurStore.getState().activeGenome.passions_20_80_policy.active_passions;
    onNotice({ kind: 'removed', passion, remettre: () => {
      if (owner !== useFamilyStore.getState().activeProfileId) return;
      const actuel = usePrecepteurStore.getState();
      const regles = actuel.activeGenome.passions_20_80_policy;
      if (actuel.passions === apres && regles.active_passions === reglesApres) {
        // Retrouver aussi la passion principale qui détermine le décor automatique.
        usePrecepteurStore.setState({ passions, activeGenome: {
          ...actuel.activeGenome, passions_20_80_policy: { ...regles, active_passions: avant },
        } });
      } else if (!actuel.passions.some(p => p.id === passion.id || p.label === passion.label)) {
        actuel.addPassion(passion.label, passion.nuance, passion.icon);
      }
    } });
    if (open === passion.id) setOpen(null);
  };

  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-1 gap-3">
        {passions.map((passion) => (
          <li key={passion.id} className="moi-passion">
            <Card tone="raised" className="space-y-3 p-4">
              {/* Sur téléphone, l'emblème et le bouton « Retirer » sont sur la première ligne, le nom et l'explication dessous, sur toute
                  la largeur : dans deux cartes imbriquées, à 320 px et texte agrandi, il ne restait que 70 px entre l'emblème et le bouton
                  (un mot par ligne). Dès `sm`, l'emblème, le nom et le bouton sont sur une ligne, l'explication sous le nom. */}
              <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                <span className="order-1 flex size-8 items-center justify-center text-accent-deep dark:text-accent" aria-hidden="true">
                  <PassionGlyph passion={passion} className="size-7" />
                </span>
                <p className="order-3 w-full min-w-0 font-semibold text-ink sm:order-2 sm:w-auto sm:flex-1">{passion.label}</p>
                <IconButton
                  label={last ? `${passion.label} : la dernière passion ne peut pas être retirée` : `Retirer ${passion.label}`}
                  icon={<X />}
                  disabled={last}
                  className="order-2 -mr-1 -mt-1 ml-auto shrink-0 disabled:opacity-35 sm:order-3 sm:ml-0"
                  onClick={() => remove(passion)}
                />
              </div>
              <p className="-mt-1 text-[0.88rem] leading-snug text-ink-soft sm:pl-[2.55rem]">{passion.nuance}</p>
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={open === passion.id}
                onClick={() => setOpen(open === passion.id ? null : passion.id)}
              >
                {open === passion.id ? 'Masquer' : 'Voir un conseil'}
              </Button>
              {open === passion.id ? (
                <PassionPreview name={passion.label} nuance={passion.nuance} />
              ) : null}
            </Card>
          </li>
        ))}
      </ul>

      {passions.length === 0 ? (
        // Le choix des passions peut être passé à la rencontre : rien à retirer, on invite à en ajouter une.
        <p className="reading text-ink-soft">
          Par exemple, tu peux ajouter « danse » ou « dinosaures ».
        </p>
      ) : last ? (
        <p className="text-[0.88rem] text-ink-soft">
          Il te faut au moins une passion. Ajoutes-en une autre avant de retirer celle-ci.
        </p>
      ) : null}

      <div aria-live="polite" className="space-y-2">
        {notice?.kind === 'removed' ? (
          <Card tone="wax" className="flex flex-wrap items-center justify-between gap-3 p-3">
            <span className="text-[0.92rem] text-ink">« {notice.passion.label} » est retirée.</span>
            <Button
              variant="secondary"
              size="sm"
              icon={<RotateCcw />}
              onClick={() => {
                notice.remettre();
                onNotice(null);
              }}
            >
              Remettre
            </Button>
          </Card>
        ) : null}
        {notice?.kind === 'added' ? (
          <p className="text-[0.92rem] font-medium text-ink">« {notice.label} » est ajoutée à tes passions.</p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" icon={<Plus />} onClick={onAdd}>
          Ajouter une passion
        </Button>
        {passions.length > 0 ? (
          <Button variant="ghost" size="sm" onClick={onCheck}>
            Revoir mes passions
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/* ---------- Dosage ---------- */

function DosageBlock() {
  const dosage = usePrecepteurStore((s) => s.passionDosageMode);
  const directMode = usePrecepteurStore((s) => s.directModeTonightActive);
  const setDosage = usePrecepteurStore((s) => s.setPassionDosageMode);
  const toggleDirect = usePrecepteurStore((s) => s.toggleDirectModeTonight);
  // Le mode direct ne touche pas au dosage : il le met de côté pour la soirée, puis le rend tel quel.

  return (
    <div className="space-y-5">
      <Toggle
        checked={directMode}
        onChange={() => toggleDirect()}
        label="Mode direct ce soir"
        description="Ce soir, je ne parle pas de tes passions. Elles reviennent demain."
      />
      <div className="space-y-2">
        <p className="font-medium text-ink">Tes passions dans les devoirs</p>
        <DosagePicker value={dosage} onChange={setDosage} />
      </div>
    </div>
  );
}

/* ---------- Renouvellement ---------- */

function RenewalCard({ onChange, onClose }: { onChange: () => void; onClose: () => void }) {
  const passions = usePrecepteurStore((s) => s.passions);
  return (
    <Card tone="wax" as="section" aria-labelledby="point-passions" className="space-y-3">
      <h2 id="point-passions" className="text-[1.2rem] text-ink">
        Toujours à fond sur {listLabels(passions)} ?
      </h2>
      <p className="text-ink-soft">On change vite d’envie, c’est normal. Dis-moi où tu en es.</p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          onClick={() => {
            markChecked();
            onClose();
          }}
        >
          Oui, toujours
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            markChecked();
            onClose();
            onChange();
          }}
        >
          J’ai envie de changer
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            snoozeOneWeek();
            onClose();
          }}
        >
          Plus tard
        </Button>
      </div>
    </Card>
  );
}

export function PassionsSection() {
  const passions = usePrecepteurStore((s) => s.passions);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [renewalOpen, setRenewalOpen] = useState(false);

  // La date du dernier point vit dans le navigateur : on la lit après l'affichage.
  useEffect(() => {
    setRenewalOpen(isRenewalDue(daysSince(readLastCheck())));
  }, []);

  return (
    <SectionShell
      title="Mes passions"
      lead="Choisis ce que tu aimes. Tu le retrouveras dans des exemples de tes devoirs."
    >
      {renewalOpen && passions.length > 0 ? (
        <RenewalCard onChange={() => setAdding(true)} onClose={() => setRenewalOpen(false)} />
      ) : null}
      <Panels
        label="Mes passions"
        panels={[
          {
            id: 'liste',
            label: 'Mes passions',
            content: (
              <PassionList
                onAdd={() => setAdding(true)}
                onCheck={() => setRenewalOpen(true)}
                notice={notice}
                onNotice={setNotice}
              />
            ),
          },
          { id: 'univers', label: 'Mon univers', content: <UniversBlock /> },
          { id: 'devoirs', label: 'Dans mes devoirs', content: <DosageBlock /> },
        ]}
      />
      <AddPassionSheet
        open={adding}
        onClose={() => setAdding(false)}
        onAdded={(label) => setNotice({ kind: 'added', label })}
      />
    </SectionShell>
  );
}

'use client';

/**
 * « Ajouter un devoir » : l’enfant choisit la matière, puis colle ou dicte l’énoncé.
 * Une seule action par écran. Pas de faux OCR : la feuille ne lit pas les photos, on le dit franchement.
 * Rien ne part sur le réseau : le devoir reste dans la soute de cet appareil.
 * Les matières proposées suivent la classe du profil (voir `homeworkSubjectsForGrade`).
 * Un cahier de textes collé d'un bloc donne une mission par matière (« Maths : exercice 5 / Français : apprendre la poésie ») ou une
 * mission par jour (« Lundi : ex 12 p 30 / Mardi : leçon 4 à apprendre », dans la matière choisie quand le texte n'en nomme pas) :
 * la feuille le dit avant de créer, et l'enfant peut préférer une seule mission.
 * Fermer la feuille (croix, Échap, clic à côté) ne détruit jamais un énoncé écrit ou dicté : l’enfant le retrouve avec sa référence à la réouverture, même après un rechargement.
 */

import { StepMaterial } from '@/ui/mission/StepMaterial';
import { inspectStepMaterial } from '@/shared/agent/homework-material';
import { Camera, ClipboardPaste, Mic, Square } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react';
import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import { readHomeworkAgenda } from '@/engines/daily-life/homework-agenda';
import { otherSubjectNamedIn } from '@/engines/scaffolding-6e/other-subjects';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useByAge } from '@/ui/age';
import { cn } from '@/ui/cn';
import { ALL_HOMEWORK_SUBJECTS, homeworkSubjectsForGrade } from '@/ui/grade';
import { Button, Card, Kbd, Sheet, subjectNameOf, SUBJECTS, SubjectDot } from '@/ui/kit';
import { parentPronoun } from '@/ui/text';
import { useAppleKeyboard } from '@/ui/dojo/useAppleKeyboard';
import { addHomeworkDraftKey, clearDraft, readDraft, writeDraft } from '@/ui/mission/stepDraft';
import { dictationErrorLine, useChoiceHotkeys, useDictationCommit } from '../shared';

const MIN_LENGTH = 5;
/**
 * Longueur maximale d'un énoncé : celle du serveur (`/api/ingest/pre-onboard`, 6 000 caractères). Au-delà, le découpage
 * ralentit très vite (50 000 caractères : cinq secondes d'écran figé, 400 000 : des minutes) et le devoir pèse sur la
 * sauvegarde de l'enfant. Un exercice tient largement dans 6 000 caractères ; une leçon entière collée par erreur, non.
 */
export const MAX_STATEMENT_LENGTH = 6000;

const clampStatement = (value: string): string => value.slice(0, MAX_STATEMENT_LENGTH);

/** « Maths, Français et Anglais » : chaque nom dit une fois, dans l'ordre. */
function listed(names: string[]): string {
  const unique = [...new Set(names)];
  return unique.length > 1 ? `${unique.slice(0, -1).join(', ')} et ${unique[unique.length - 1]}` : (unique[0] ?? '');
}

/** Le jour d'un devoir derrière « pour » : « lundi », « demain », mais « le 19 octobre ». */
const forDay = (day: string): string => (/^\d/u.test(day) ? `le ${day}` : day);

/** La matière au milieu d'une phrase : « en mathématiques », « en SVT ». Rien pour « Autre matière » : « en autre matière » ne se dit pas. */
function inSubject(subject: SubjectBridgeColor): string {
  if (subject === 'GRIS_AUTRE') return '';
  const { label } = SUBJECTS[subject];
  return ` en ${/^\p{Lu}{2,}$/u.test(label) ? label : label.toLowerCase()}`;
}

/**
 * Ce qu'on dit de la photo : cette feuille ne lit pas les images, mais le parent peut préparer le
 * devoir à partir d'une photo (Tome 10 §11.4). Le surnom est celui que l'enfant utilise (« ta
 * famille » sans surnom) ; un surnom dont on ignore le pronom s'écrit sans pronom. Puis seulement
 * les gestes qui marchent vraiment ici.
 */
export function photoNote(options: { canDictate: boolean; pasted?: boolean; parentNickname?: string }): string {
  const nickname = options.parentNickname?.trim() ?? '';
  const parent = nickname || 'ta famille';
  const pronoun = parentPronoun(nickname);
  const ask = pronoun
    ? `demande à ${parent} : ${pronoun} peut préparer le devoir pour toi.`
    : `demande à ${parent} de préparer le devoir pour toi.`;
  const here = options.canDictate ? 'colle le texte ou dicte-le' : 'colle ou écris le texte';
  return options.pasted
    ? `Je ne sais pas lire une photo. ${ask.charAt(0).toUpperCase()}${ask.slice(1)} Ici, ${here}.`
    : `Pour une photo, ${ask} Ici, ${here}.`;
}

export function AddHomeworkSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const byAge = useByAge();
  const apple = useAppleKeyboard();
  const parentNickname = useProfileStore((s) => s.parentNickname);
  const age = useProfileStore((s) => s.age);
  const gradeLevel = usePrecepteurStore((s) => s.gradeLevel);
  const preOnboard = usePrecepteurStore((s) => s.preOnboardNewHomeworkMission);
  // Seulement les matières de sa classe : pas de SVT ni d’Histoire-Géo séparées pour un CE1.
  const subjects = useMemo(() => homeworkSubjectsForGrade(gradeLevel, age), [gradeLevel, age]);

  // Un énoncé commencé avant une pause, ou une fermeture de l'application (l'enfant va copier son devoir ailleurs), est
  // retrouvé tel quel : matière, énoncé et référence sont gardés avec le travail en cours, jusqu'à la création de la mission.
  const [chosenSubject, setSubject] = useState<SubjectBridgeColor | null>(() => {
    const kept = readDraft(addHomeworkDraftKey('matiere'));
    return ALL_HOMEWORK_SUBJECTS.find((candidate) => candidate === kept) ?? null;
  });
  const [text, setText] = useState(() => clampStatement(readDraft(addHomeworkDraftKey('enonce'))));
  const [reference, setReference] = useState(() => readDraft(addHomeworkDraftKey('reference')).slice(0, 40));
  // Un cahier de textes : une mission par matière, ou par jour quand ce sont les jours qui séparent ses devoirs, sauf si l'enfant
  // préfère une seule mission.
  const material = useMemo(() => inspectStepMaterial({ instruction: text }), [text]);
  const agenda = useMemo(() => readHomeworkAgenda(text), [text]);
  const pieces = useMemo(() => agenda?.pieces ?? [], [agenda]);
  const byDay = agenda?.by === 'jour';
  const [oneOnly, setOneOnly] = useState(false);
  const isAgenda = pieces.length >= 2;
  const split = isAgenda && !oneOnly;
  useEffect(() => {
    // Le refus vaut pour ce texte-là : le prochain cahier collé est de nouveau découpé.
    if (!isAgenda) setOneOnly(false);
  }, [isAgenda]);
  const [photoPasted, setPhotoPasted] = useState(false);
  const [pasteHelp, setPasteHelp] = useState(false);
  const [restored, setRestored] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  // Une matière qui n’est plus proposée (classe changée entre-temps) est comme pas choisie.
  const subject = chosenSubject && subjects.includes(chosenSubject) ? chosenSubject : null;

  useEffect(() => {
    writeDraft(addHomeworkDraftKey('matiere'), chosenSubject ?? '');
  }, [chosenSubject]);
  useEffect(() => {
    writeDraft(addHomeworkDraftKey('enonce'), text, MAX_STATEMENT_LENGTH);
  }, [text]);
  useEffect(() => {
    writeDraft(addHomeworkDraftKey('reference'), reference);
  }, [reference]);

  const dictation = useDictationCommit((heard) =>
    setText((current) => clampStatement(`${current.trim()} ${heard}`.trim()))
  );

  // L’état « il y a un brouillon » se lit à la fermeture, sans relancer l’effet à chaque lettre.
  const draftRef = useRef({ hasDraft: false, listening: false, toggle: dictation.toggle });
  useEffect(() => {
    draftRef.current = { hasDraft: Boolean(text.trim() || reference.trim()), listening: dictation.listening, toggle: dictation.toggle };
  });

  // À la fermeture : le micro s’éteint (ce qu’il a entendu rejoint l’énoncé), et la feuille repart d’une page
  // blanche SAUF s’il reste un énoncé écrit ou dicté, qu’on garde pour la réouverture.
  useEffect(() => {
    if (open) {
      setRestored(draftRef.current.hasDraft);
      return;
    }
    const draft = draftRef.current;
    if (draft.listening) draft.toggle();
    if (draft.hasDraft || draft.listening) return;
    setSubject(null);
    setText('');
    setReference('');
    setPhotoPasted(false);
    setPasteHelp(false);
    setRestored(false);
  }, [open]);

  // Brouillon retrouvé : le curseur se place après le dernier mot, pour continuer là où on s’était arrêté.
  useEffect(() => {
    if (!open || !subject) return;
    const field = fieldRef.current;
    if (field) field.setSelectionRange(field.value.length, field.value.length);
  }, [open, subject]);

  useChoiceHotkeys(
    subjects.length,
    (index) => setSubject(subjects[index]),
    open && subject === null,
    bodyRef
  );

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const hasImage = Array.from(event.clipboardData?.items ?? []).some((item) => item.type.startsWith('image/'));
    if (hasImage) {
      // Pas de faux OCR : on le dit franchement.
      event.preventDefault();
      setPhotoPasted(true);
    }
  };

  // Une lecture du presse-papier en cours (le navigateur peut demander l'autorisation, et tarder) : un 2e clic impatient
  // n'en lance pas une 2e, qui collerait l'énoncé deux fois.
  const pasting = useRef(false);
  const pasteFromClipboard = async () => {
    if (pasting.current) return;
    pasting.current = true;
    try {
      const pasted = await navigator.clipboard.readText();
      if (pasted.trim()) {
        setText((current) => clampStatement(`${current.trim()} ${pasted.trim()}`.trim()));
        setPasteHelp(false);
        return;
      }
    } catch {
      // Autorisation refusée ou presse-papier indisponible : on guide vers Ctrl+V.
    } finally {
      pasting.current = false;
    }
    setPasteHelp(true);
  };

  const create = () => {
    if (!subject || text.trim().length < MIN_LENGTH) return;
    // Ce qu'elle vient de dicter et qui n'est pas encore arrivé dans le champ part avec l'énoncé, il ne se perd pas.
    const statement = clampStatement(`${text.trim()} ${dictation.takePending()}`.trim());
    // Ce qu'elle vient de dicter peut avoir complété le cahier : les devoirs sont relus dans le texte qui part.
    const sentPieces = oneOnly ? [] : (readHomeworkAgenda(statement)?.pieces ?? []);
    const several = sentPieces.length >= 2;
    let mission: ReturnType<typeof preOnboard>;
    if (several) {
      // Une mission par devoir du cahier, chacune avec la matière que sa ligne nomme (à défaut, celle qu'elle a choisie). Du dernier au
      // premier : la soute range le plus récent en tête, le premier devoir du cahier s'y retrouve donc le premier. La référence, écrite
      // pour un seul devoir, n'est reprise par aucun.
      mission = [...sentPieces]
        .reverse()
        .map((piece) => preOnboard({ rawStatementText: piece.text, subjectBridgeColor: piece.subject ?? subject, sourceOrigin: 'WINDOWS_CLIPBOARD_CAPTURE' as const }))
        .at(-1)!;
    } else {
      mission = preOnboard({
        rawStatementText: statement,
        subjectBridgeColor: subject,
        exerciseReference: reference.trim() || undefined,
        sourceOrigin: 'WINDOWS_CLIPBOARD_CAPTURE' as const,
      });
    }
    // L’énoncé est devenu une mission : la feuille suivante repart d’une page blanche (et plus rien n'est gardé de lui).
    for (const part of ['matiere', 'enonce', 'reference'] as const) clearDraft(addHomeworkDraftKey(part));
    setSubject(null);
    setText('');
    setReference('');
    setOneOnly(false);
    setPhotoPasted(false);
    setPasteHelp(false);
    setRestored(false);
    // Rien ne part sur le réseau : le devoir de l’enfant reste sur cet appareil (Tome 9 §3). Seul le
    // formulaire parent envoie un devoir au serveur, à un destinataire choisi.
    onClose();
    // Une seule mission : on y va. Plusieurs : on reste devant la soute, où elles viennent d'arriver, pour choisir par laquelle commencer.
    router.push(several ? '/missions' : `/missions/${mission.missionId}`);
  };

  // « Maths, Français et Anglais », « lundi, mardi et jeudi » : chaque matière ou chaque jour dit une fois, dans l'ordre du cahier.
  const agendaSubjects = useMemo(
    () => listed(pieces.map((piece) => subjectNameOf(piece.subject ?? subject ?? 'GRIS_AUTRE', otherSubjectNamedIn(piece.text) ?? undefined, true))),
    [pieces, subject]
  );
  const agendaDays = useMemo(() => listed(pieces.flatMap((piece) => (piece.day === null ? [] : [forDay(piece.day)]))), [pieces]);
  // Dans un cahier écrit par jours, la matière touchée au départ vaut pour les devoirs dont le texte ne nomme pas la matière.
  const allUnnamed = pieces.every((piece) => piece.subject === null);
  // La matière que l'en-tête montre : celle des missions qui seront créées. Un cahier découpé a la sienne quand tous ses devoirs en ont
  // une seule (« Lundi : maths – … / Mardi : maths – … », même si l'enfant avait touché « Français »), aucune quand il en a plusieurs.
  const pieceSubjects = [...new Set(pieces.map((piece) => piece.subject ?? subject))];
  const shownSubject = !split ? subject : pieceSubjects.length === 1 ? pieceSubjects[0] : null;

  const stableClose = useCallback(() => onClose(), [onClose]);
  const canCreate = subject !== null && text.trim().length >= MIN_LENGTH;

  return (
    <Sheet
      open={open}
      onClose={stableClose}
      title={subject ? byAge({ explorateur: 'C’est quoi, le devoir ?', aventurier: 'Quel est ton devoir ?', pilote: 'Énoncé' }) : 'Quelle matière ?'}
      size="md"
      footer={
        subject ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button variant="ghost" onClick={() => setSubject(null)}>
              Changer de matière
            </Button>
            <Button variant="primary" size="lg" disabled={!canCreate} onClick={create}>
              {split ? `Ajouter mes ${pieces.length} devoirs` : 'Commencer mon devoir'}
            </Button>
          </div>
        ) : undefined
      }
    >
      <div ref={bodyRef}>
        {subject === null ? (
          <div role="group" aria-label="Les matières" className="homework-subjects grid grid-cols-2 gap-3 sm:grid-cols-3">
            {subjects.map((key, index) => (
              <button
                key={key}
                type="button"
                onClick={() => setSubject(key)}
                className={cn(
                  'press-surface tap flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-card border-2 border-line bg-raised p-3 text-center shadow-soft',
                  'transition-all hover:-translate-y-0.5 hover:border-accent hover:shadow-lift'
                )}
              >
                <SubjectDot subject={key} size={52} />
                <span className="font-display text-[1.05rem] text-ink">{SUBJECTS[key].short}</span>
                <Kbd className="hidden sm:inline-flex">{index + 1}</Kbd>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Un cahier de plusieurs matières : la matière touchée au départ ne vaut plus pour tout le texte, l'en-tête ne la montre donc plus. */}
            <div className="flex min-h-10 items-center gap-3">
              {shownSubject ? <SubjectDot subject={shownSubject} size={40} /> : null}
              <p className="font-semibold text-ink">{shownSubject ? SUBJECTS[shownSubject].label : 'Plusieurs matières'}</p>
            </div>

            <div className="space-y-2">
              <label htmlFor="devoir-enonce" className="sr-only">
                Énoncé du devoir
              </label>
              {restored ? (
                <p role="status" className="text-[0.9rem] text-ink-soft">
                  J’ai gardé ce que tu avais écrit.
                </p>
              ) : null}
              <textarea
                id="devoir-enonce"
                ref={fieldRef}
                autoFocus
                value={text}
                onChange={(event) => {
                  setText(clampStatement(event.target.value));
                  setRestored(false);
                }}
                onPaste={handlePaste}
                rows={6}
                maxLength={MAX_STATEMENT_LENGTH}
                placeholder="Écris ou colle la consigne ici…"
                className="w-full resize-y rounded-btn border-2 border-line bg-raised px-4 py-3 text-[1.05rem] leading-relaxed text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
              />
              <StepMaterial report={material} />
              <div className="flex flex-wrap items-center gap-2">
                {dictation.supported ? (
                  <Button
                    variant="secondary"
                    icon={dictation.listening ? <Square /> : <Mic />}
                    onClick={dictation.toggle}
                  >
                    {dictation.listening ? 'J’ai fini de parler' : 'Dicter'}
                  </Button>
                ) : null}
                <Button variant="secondary" icon={<ClipboardPaste />} onClick={pasteFromClipboard}>
                  Coller
                </Button>
              </div>
              {dictation.listening ? (
                <p role="status" className="text-[0.95rem] text-ink-soft">
                  Je t’écoute… <span className="font-medium text-ink">{dictation.transcript}</span>
                </p>
              ) : null}
              {dictation.error ? (
                <p role="status" className="text-[0.9rem] text-hint">
                  {dictationErrorLine(dictation.error, 'write')}
                </p>
              ) : null}
              {dictation.heardNothing ? (
                <p role="status" className="text-[0.9rem] text-hint">
                  Je n’ai rien entendu. Réessaie, ou écris l’énoncé.
                </p>
              ) : null}
              {text.length >= MAX_STATEMENT_LENGTH ? (
                <p role="status" className="text-[0.9rem] text-hint">
                  C’est trop long ! Je garde seulement le début. Colle un exercice à la fois.
                </p>
              ) : null}
              {pasteHelp ? (
                <p role="status" className="text-[0.9rem] text-hint">
                  Je ne peux pas coller tout seul.{' '}
                  {/* Au doigt, pas de Ctrl+V : le menu du téléphone ou de la tablette s'ouvre par un appui long. */}
                  <span className="pointer-coarse:hidden">Clique dans la zone, puis appuie sur {apple ? '⌘ + V' : 'Ctrl + V'}.</span>
                  <span className="hidden pointer-coarse:inline">Appuie longuement dans la zone, puis choisis «&nbsp;Coller&nbsp;».</span>
                </p>
              ) : null}
            </div>

            {/* La zone d'état est là avant le collage : un lecteur d'écran annonce alors de façon fiable ce qui s'y écrit. */}
            <div role="status" aria-live="polite">
              {isAgenda ? (
                <Card tone="sea" className="space-y-2.5 p-3.5">
                  <p className="text-[0.95rem] text-ink">
                    {!split
                      ? `Tout le texte restera dans un seul devoir${inSubject(subject)}.`
                      : byDay
                        ? `J’ai trouvé ${pieces.length} devoirs pour ${agendaDays}${
                            allUnnamed ? `${inSubject(subject) && `,${inSubject(subject)}`}.` : ` (${agendaSubjects}).`
                          }`
                        : `J’ai trouvé ${pieces.length} devoirs (${agendaSubjects}).`}
                  </p>
                  <Button variant="ghost" size="sm" onClick={() => setOneOnly((current) => !current)}>
                    {split ? 'Tout garder dans un seul devoir' : byDay ? 'Séparer par jour' : 'Séparer par matière'}
                  </Button>
                </Card>
              ) : null}
            </div>

            {photoPasted ? (
              <Card tone="wax" className="flex items-start gap-3 p-3.5" role="alert">
                <Camera className="mt-0.5 size-5 shrink-0 text-cap" aria-hidden="true" />
                <p>{photoNote({ canDictate: dictation.supported, pasted: true, parentNickname })}</p>
              </Card>
            ) : (
              <details className="child-options">
                <summary>Mon devoir est sur une photo</summary>
                <p role="note" className="px-4">{photoNote({ canDictate: dictation.supported, parentNickname })}</p>
              </details>
            )}

            <div className="space-y-1.5">
              <label htmlFor="devoir-ref" className="text-[0.92rem] font-medium text-ink">
                Exercice et page <span className="font-normal text-ink-faint">(facultatif)</span>
              </label>
              <input
                id="devoir-ref"
                type="text"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                maxLength={40}
                placeholder="Ex. 4 p. 52"
                className="tap w-full rounded-btn border-2 border-line bg-raised px-4 text-[1rem] text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}

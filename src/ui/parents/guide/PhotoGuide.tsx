import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button, ButtonLink } from '@/ui/kit';
import { CopyValue } from '@/ui/agent/ClaudeConnectionGuide';
import { photoRequests, type Installation, type RequestKind } from './content';

function Steps({ items }: { items: ReactNode[] }) {
  return <ol className="space-y-4">
    {items.map((item, index) => <li key={index} className="flex items-start gap-3">
      <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-kelp-soft text-sm font-bold text-ink">{index+1}</span>
      <div className="min-w-0 flex-1 space-y-2">{item}</div>
    </li>)}
  </ol>;
}

const choices = [
  { id: 'lesson', value: 'lecon', label: 'Faire une leçon' },
  { id: 'homework', value: 'devoir', label: 'Préparer un devoir' },
  { id: 'paper', value: 'copie', label: 'Corriger une copie' },
] as const;
type Choice = typeof choices[number];

const adaptations = [
  { label: 'Garder la demande de base', text: '' },
  { label: 'Ajouter une figure ou une carte', text: 'Prévois une figure ou une carte lisible avant la question. Vérifie les positions, les unités et les légendes. Si la photo est incomplète, demande-moi la partie manquante sans inventer de données.' },
  { label: 'Alléger la lecture', text: 'Présente une seule consigne courte à la fois, avec un verbe d’action. Garde les données nécessaires à côté de la question. Réserve les indices pour le moment où l’enfant les demande.' },
  { label: 'Travailler la prononciation', text: 'Pour les phrases anglaises, prévois une lecture en anglais et des pauses pour répéter. Garde les explications françaises en français. Liste les extraits à préparer avant de produire un son.' },
];

function PhotoRequest({ kind }: { kind: RequestKind }) {
  const [index, setIndex] = useState(0);
  const extra = adaptations[index].text;
  return <div className="space-y-3">
    <p><strong>Dans Claude, joignez les photos dans l’ordre.</strong> Choisissez le connecteur Précepteur et collez la demande. Anthropic reçoit le message et les photos quand vous les envoyez dans Claude.</p>
    <label className="block font-semibold">Adapter la demande (facultatif)
      <select value={index} onChange={event => setIndex(Number(event.target.value))}
        className="mt-1 block min-h-12 w-full min-w-0 max-w-full rounded-btn border border-line bg-raised px-3 text-base font-normal text-ink">
        {adaptations.map((item, i) => <option key={item.label} value={i}>{item.label}</option>)}
      </select>
    </label>
    <CopyValue key={index} previewLabel="Lire la demande complète" label={kind === 'lesson' ? 'Demande pour une leçon' : 'Demande pour un devoir'}
      value={extra ? photoRequests[kind] + ' ' + extra : photoRequests[kind]} />
    <p className="text-sm text-ink-soft">Cette demande prévoit un brouillon à relire. Copier le texte n’envoie rien.</p>
  </div>;
}

export function PhotoGuide({ installation }: { installation: Installation }) {
  // Lors d’une navigation interne, l’adresse de la nouvelle page est déjà dans le routeur
  // alors que window.location peut encore désigner la page du formulaire.
  const goal = useSearchParams().get('objectif');
  const initial = choices.find(item => item.value === goal) ?? choices[0];
  const [choice, setChoice] = useState<Choice>(initial);
  useEffect(() => setChoice(initial), [initial]);
  const kind = choice.id;
  const hosted = installation === 'hosted';
  const lesson = kind === 'lesson';
  const select = (item: Choice) => {
    setChoice(item);
    // Retrouver la même consigne au retour des réglages. Aucun profil ou texte scolaire dans l’adresse.
    window.history.replaceState(null, '', '?objectif=' + item.value + '#photo');
  };
  return <div className="space-y-4">
    <fieldset className="space-y-2">
      <legend className="font-semibold">Votre objectif</legend>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
        {choices.map(item => <Button key={item.id} size="sm" aria-pressed={item.id === kind}
          variant={item.id === kind ? 'primary' : 'secondary'} onClick={() => select(item)}>{item.label}</Button>)}
      </div>
    </fieldset>
    <p role="status" className="rounded-btn bg-cap-soft p-3 font-medium">
      {kind==='paper' ? 'La feuille contient déjà les réponses de votre enfant. Gardez-la hors de la conversation avec Claude.'
        : lesson ? 'Votre enfant doit comparer 3/4 et 2/3 ? Utilisez un autre exemple, comme 1/2 et 1/3, pour expliquer la méthode. Il lui reste à résoudre son exercice.'
        : 'Gardez les questions, les nombres et les unités de la feuille. Votre enfant retrouve les consignes une par une.'}
    </p>
    {kind==='paper' ? hosted ? <Steps items={[
      <p key="allow"><strong>Vérifiez les autorisations.</strong> Dans « Connecter Claude », cherchez « Correction sur papier avec Codex ». Ce réglage est distinct de la connexion à Claude. Vérifiez la règle de l’enseignant et l’accord pour cet enfant.</p>,
      <p key="open"><strong>Ouvrez l’exercice sur l’ordinateur.</strong> Si ces choix apparaissent, cliquez sur « Vérifier ma feuille en photo », puis « Utiliser un téléphone ». Scannez le QR code. Gardez la page ouverte pour les exercices suivants du même devoir.</p>,
      <p key="send"><strong>Cadrez uniquement la réponse.</strong> Masquez le nom et les visages. Vérifiez le numéro de l’exercice avant l’envoi à OpenAI. Retrouvez la correction sur l’ordinateur et comparez-la avec la feuille. Si l’option manque, relisez ensemble.</p>,
    ]} /> : <p>La correction par photo n’est pas proposée dans ce guide pour cette installation. Comparez ensemble une réponse avec la consigne. Reprenez le premier point qui bloque, puis essayez un autre exemple.</p>
    : hosted ? <Steps items={[
      <div className="space-y-2" key="connect">
        <p><strong>Reliez Claude une seule fois.</strong> Vérifiez le destinataire et la matière. Pour relire avant l’envoi, gardez l’envoi direct décoché pour cet enfant.</p>
        <ButtonLink size="sm" href="/parents/reglages/agent#autorisations">Vérifier la connexion et les envois</ButtonLink>
      </div>,
      <p key="frame"><strong>Photographiez l’énoncé.</strong> Gardez les figures, les unités et les numéros de page. Masquez noms, établissement, notes, visages et réponses. Si l’IA est interdite ou si vous avez un doute, ne transmettez pas la feuille.</p>,
      <PhotoRequest key={kind} kind={kind} />,
      <div className="space-y-2" key="review">
        <p><strong>Relisez dans Précepteur.</strong> Confirmez d’abord dans Claude les mots incertains. Ouvrez ensuite le brouillon. Comparez le texte et les schémas avec la feuille, vérifiez le corrigé, les dates et le destinataire avant d’envoyer.</p>
        <ButtonLink size="sm" href="/parents/a-valider">Cours et devoirs à relire</ButtonLink>
      </div>,
    ]} /> : <div className="space-y-3">
      <p>Ici, le formulaire accepte du texte. Ouvrez la photo, sélectionnez l’énoncé et choisissez « Copier ». Si votre appareil ne permet pas de sélectionner le texte, recopiez-le. Vérifiez les nombres et les unités.</p>
      <p>{lesson ? 'Pour travailler la notion, écrivez une règle courte, un exemple résolu, puis une question différente. Vous pouvez les proposer comme exercice dans « Ajouter un devoir ». Cela ne crée pas une fiche dans « Mes leçons ».' : 'Collez les consignes dans « Énoncé du professeur » et choisissez la matière. Gardez la feuille à côté pour les schémas.'}</p>
      <p>Choisissez « Voir les étapes sans envoyer » pour comparer l’exercice avec la feuille avant de l’ajouter.</p>
      <ButtonLink href="/parents/devoirs#ajouter" size="sm">Ouvrir les devoirs</ButtonLink>
    </div>}
    {hosted && kind==='paper' && <ButtonLink href="/parents/reglages/agent#correction-papier" size="sm">Vérifier la correction sur papier</ButtonLink>}
  </div>;
}

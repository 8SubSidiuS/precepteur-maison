import type { ReactNode } from 'react';

// Une scène connue et un seul départ. L’illustration est décorative et ne reçoit pas le focus.
const scenes = {
  copie: 'mains-cahier',
  cartable: 'moi-cartable',
  carnet: 'college-carnet',
  coffre: 'hp-pepites',
  projets: 'moi-projets',
  devoir: 'jeu-bureau',
} as const;

export function FirstStep({ scene, children, actions, support }: {
  scene: keyof typeof scenes;
  children: ReactNode;
  actions: ReactNode;
  support?: ReactNode;
}) {
  return (
    <div className="first-step">
      <div className="first-step-paper" data-first-action={scene}>
        <div className="first-step-image" aria-hidden="true">
          <img alt="" src={`/illustrations/gouache-v1/${scenes[scene]}.webp`} />
        </div>
        <div className="first-step-content">
          {children}
          <div className="first-step-actions">{actions}</div>
        </div>
      </div>
      {support && <div className="first-step-support">{support}</div>}
    </div>
  );
}

/** Local revocation only: no source reader, stored identity or server authority. */
export type MissionSelectionIntentFence =
  | Readonly<{ kind: 'step'; invalidate: () => void; leave: () => void }>
  | Readonly<{ kind: 'flash-ask'; leave: () => void }>;

export type RegisterMissionSelectionIntentFence =
  (fence: MissionSelectionIntentFence) => () => void;

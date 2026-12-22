'use client';
import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useFamilyStore, selectActiveProfile } from '@/stores/useFamilyStore';
import { Smartphone } from 'lucide-react';
import { requestCorrection } from '../requestCorrection';
import type { PaperTarget } from '@/shared/paper';

export type PhotoContext = { child: string; paper: PaperTarget };
export type Association = {
  reader: string;
  ticket: string;
  tag: string;
  key: string;
  context: PhotoContext;
};

export function release(context: PhotoContext, reader: string, ticket?: string) {
  const transfer = ticket ? { action: 'pause', reader, ticket } : { action: 'close', reader };
  void requestCorrection({ ...context, transfer }, new AbortController().signal, true).catch(() => {});
}

// Les exercices sont démontés entre deux étapes. La clé reste seulement en mémoire,
// dans la page du devoir, jamais dans le profil ni dans l'historique de correction.
export class HomeworkPhone {
  link?: Association;
  private receiver?: () => void;
  constructor(private update: (tag: string) => void) {}

  begin(stop: () => void) {
    this.receiver?.();
    this.receiver = stop;
  }
  finish(stop: () => void) {
    if (this.receiver === stop) this.receiver = undefined;
  }
  save(link: Association) {
    this.link = link;
    this.update(link.tag);
  }
  forget(link: Association) {
    if (this.link !== link) return;
    this.link = undefined;
    this.update('');
    release(link.context, link.reader);
  }
  disconnect = () => {
    this.receiver?.();
    this.receiver = undefined;
    if (this.link) this.forget(this.link);
  };
}
const Context = createContext<HomeworkPhone | undefined>(undefined);
const PhoneTag = createContext('');
export const useHomeworkPhone = () => useContext(Context);

export function HomeworkPhoneProvider({
  missionId,
  finished,
  children,
}: {
  missionId: string;
  finished: boolean;
  children: ReactNode;
}) {
  const profile = useFamilyStore(selectActiveProfile);
  return (
    <PhoneScope key={JSON.stringify([profile?.id, profile?.syncChildKey, missionId])} finished={finished}>
      {children}
    </PhoneScope>
  );
}
function PhoneScope({ finished, children }: { finished: boolean; children: ReactNode }) {
  const [tag, setTag] = useState('');
  const ref = useRef<HomeworkPhone | null>(null);
  const phone = (ref.current ??= new HomeworkPhone(setTag));
  useLayoutEffect(() => {
    window.addEventListener('pagehide', phone.disconnect);
    return () => {
      window.removeEventListener('pagehide', phone.disconnect);
      phone.disconnect();
    };
  }, [phone]);
  useLayoutEffect(() => {
    if (finished) phone.disconnect();
  }, [finished, phone]);
  return (
    <Context.Provider value={phone}>
      <PhoneTag.Provider value={finished ? '' : tag}>{children}</PhoneTag.Provider>
    </Context.Provider>
  );
}

export function PhoneBadge() {
  const tag = useContext(PhoneTag);
  const phone = useHomeworkPhone();
  if (!tag || !phone) return null;
  return (
    <div className="col-span-full mr-auto flex max-w-full flex-wrap items-center gap-x-3 rounded-btn bg-cap-soft px-3 text-sm">
      <span className="flex items-center gap-1" role="status">
        <Smartphone className="size-4" aria-hidden />
        <span>
          Téléphone<span className="sr-only"> relié à ce devoir</span> · <strong>{tag}</strong>
        </span>
      </span>
      <button
        type="button"
        className="tap font-semibold underline"
        aria-label="Déconnecter le téléphone"
        onClick={phone.disconnect}
      >
        Déconnecter
      </button>
    </div>
  );
}

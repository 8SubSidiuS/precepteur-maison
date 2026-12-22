'use client';

import { CalmError } from '@/ui/blocks/CalmError';

/** Un écran de l'espace enfant a planté : un mot doux et deux issues, jamais la page technique de Next. */
export default function EnfantError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <CalmError {...props} />;
}

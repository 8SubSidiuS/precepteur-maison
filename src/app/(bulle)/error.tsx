'use client';

import { CalmError } from '@/ui/blocks/CalmError';

/** Une mission, une leçon ou une compétence en mode Bulle a planté : un mot doux et deux issues. */
export default function BulleError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="contenu" className="relative z-[1] flex min-h-dvh flex-col justify-center">
      <CalmError {...props} />
    </main>
  );
}

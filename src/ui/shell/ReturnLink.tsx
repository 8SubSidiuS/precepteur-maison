import { ArrowLeft } from 'lucide-react';
import { ButtonLink } from '@/ui/kit';

/** An explicit in-app destination also works on first launch and from a shared link. */
export function ReturnLink({ href, children }: { href: string; children: string }) {
  return <div className="mb-2"><ButtonLink href={href} variant="ghost" size="sm" icon={<ArrowLeft aria-hidden="true" />}>
    Retour · {children}
  </ButtonLink></div>;
}

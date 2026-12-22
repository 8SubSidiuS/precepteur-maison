import type { Metadata } from 'next';
import { AtelierCodex } from '@/ui/atelier-codex/AtelierCodex';

export const metadata: Metadata = { title: 'Atelier Codex' };

export default function CoderPage() {
  return <AtelierCodex />;
}

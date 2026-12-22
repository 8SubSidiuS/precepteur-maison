import type { Metadata } from 'next';
import FamilyLessonsReader from '@/ui/lecons/FamilyLessonsReader';

export const metadata: Metadata = { title: 'Leçons de ma famille' };

export default async function FamilyLessonsPage({ searchParams }: { searchParams: Promise<{ cours?: string | string[] }> }) {
  const { cours } = await searchParams;
  return <FamilyLessonsReader selected={typeof cours === 'string' ? cours : ''} />;
}

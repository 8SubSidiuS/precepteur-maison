import { atelierChildGenerate, atelierChildStatus } from '@/server/atelier-codex/child-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export { atelierChildStatus as GET, atelierChildGenerate as POST };

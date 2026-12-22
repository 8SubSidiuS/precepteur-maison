import { levelGenerate, levelStatus } from '@/server/atelier-codex/child-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export { levelStatus as GET, levelGenerate as POST };

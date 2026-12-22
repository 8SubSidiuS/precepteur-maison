import { pikoGenerate, pikoStatus } from '@/server/atelier-codex/child-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export { pikoStatus as GET, pikoGenerate as POST };

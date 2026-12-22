import { sceneGenerate, sceneStatus } from '@/server/atelier-codex/child-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export { sceneStatus as GET, sceneGenerate as POST };

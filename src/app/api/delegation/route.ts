import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const STATUS = {
  status: 'DELEGATION_DISABLED',
  realProviderEnabled: false,
  subscriptionBridgeEnabled: false,
  reason: 'La délégation réelle reste désactivée. Le laboratoire préparatoire utilise des cas fictifs.',
  conditions: 'Les conditions du fournisseur, la relecture humaine et les critères d’ouverture du Tome 12 doivent être vérifiés avant un pilote.',
} as const;

/** No environment flag, browser PIN, account cookie or API key opens this route. */
export async function GET() {
  return NextResponse.json(STATUS, { headers: { 'Cache-Control': 'no-store' } });
}

/** Deliberately before any body/header read, provider import or network operation. */
export async function POST(_request: Request) {
  return NextResponse.json(STATUS, { status: 503, headers: { 'Cache-Control': 'no-store' } });
}

export interface HomeworkReceipt {
  seq: number;
  missionId: string;
}

export type HomeworkReceiptProof = HomeworkReceipt | { seq: number; receiptToken: string };
export type HomeworkAcknowledgement = HomeworkReceipt & { receiptToken?: string };

export function sameHomeworkReceipt(a: HomeworkReceipt, b: HomeworkReceipt): boolean {
  return a.seq === b.seq && a.missionId === b.missionId;
}

export function parseHomeworkReceipt(raw: unknown): HomeworkReceipt | null {
  if (!raw || typeof raw !== 'object') return null;
  const { seq, missionId } = raw as { seq?: unknown; missionId?: unknown };
  return typeof seq === 'number' && Number.isSafeInteger(seq) && seq > 0 &&
    typeof missionId === 'string' && missionId ? { seq, missionId } : null;
}

export function parseHomeworkReceiptToken(raw: unknown): string | undefined {
  return typeof raw === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(raw) ? raw : undefined;
}

export function parseHomeworkReceiptProof(raw: unknown): HomeworkReceiptProof | null {
  if (!raw || typeof raw !== 'object') return null;
  const { seq, receiptToken } = raw as { seq?: unknown; receiptToken?: unknown };
  const token = parseHomeworkReceiptToken(receiptToken);
  if (token && typeof seq === 'number' && Number.isSafeInteger(seq) && seq > 0) return { seq, receiptToken: token };
  return parseHomeworkReceipt(raw);
}

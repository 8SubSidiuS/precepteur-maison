/** Private native paid intention. Not HTTP, review-UV adoption, financial IO or dispatch. */
import { readProviderPaidIntentPort, readProviderReviewJournalCoordinatorPort, type OwnedProviderReviewJournal, type ProviderJournalActors } from './provider-review-journal';
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/server';

declare const intentBrand: unique symbol;
declare const grantBrand: unique symbol;
declare const executionBrand: unique symbol;
export interface ProviderPaidIntentDelivery { readonly [intentBrand]: true; readonly body: ProviderPaidIntentBody }
export interface ProviderRunGrant { readonly [grantBrand]: true }
export interface ProviderExecution { readonly [executionBrand]: true }
export interface ProviderPaidIntentBody {
  readonly format: 'precepteur-provider-paid-intent'; readonly version: 1; readonly purpose: 'provider-paid-intent-v1';
  readonly intentId: string; readonly intentSha256: string; readonly runId: string; readonly childKey: string;
  readonly mode: ProviderJournalActors['mode']; readonly expiresAtMs: number; readonly grantDeadlineMs: number;
  readonly manifest: unknown;
  readonly parent: { readonly selection: unknown; readonly childKey: string; readonly tools: unknown; readonly limits: unknown;
    readonly cost: unknown; readonly data: unknown; readonly declarations: readonly string[]; readonly statement: string };
}
export interface ProviderPaidOptions { readonly challengeId: string; readonly options: PublicKeyCredentialRequestOptionsJSON }
export interface ProviderExecutionView {
  readonly runId: string; readonly executionId: string; readonly intentSha256: string;
  readonly startedAtMs: number; readonly expiresAtMs: number; readonly monotonicDeadline: number;
  readonly permission: 'native-run-only-no-dispatch';
}
/** Same complete-owner private facade only. No route dispatches these methods. */
export interface ProviderPaidIntentFacade {
  open(request: Request, selector: { mode: ProviderJournalActors['mode']; childKey: string; runId: string }): Promise<{ delivery: ProviderPaidIntentDelivery; headers: Headers }>;
  acknowledge(request: Request, delivery: ProviderPaidIntentDelivery, declarations: unknown): Promise<void>;
  options(request: Request, delivery: ProviderPaidIntentDelivery): Promise<ProviderPaidOptions>;
  authorize(request: Request, delivery: ProviderPaidIntentDelivery, challengeId: string, assertion: unknown): Promise<ProviderRunGrant>;
  start(request: Request, grant: ProviderRunGrant): Promise<ProviderExecution>;
  readExecution(raw: unknown): ProviderExecutionView;
}
const coordinators = new WeakMap<object, ReturnType<typeof create>>();
function create(owned: OwnedProviderReviewJournal) {
  const port = readProviderPaidIntentPort(owned), review = readProviderReviewJournalCoordinatorPort(owned);
  return Object.freeze({
    openUnderLifecycle: port.openUnderLifecycle,
    acknowledgeUnderLifecycle: port.acknowledgeUnderLifecycle,
    optionsUnderLifecycle: port.optionsUnderLifecycle,
    authorizeUnderLifecycle: port.authorizeUnderLifecycle,
    startUnderLifecycle: port.startUnderLifecycle,
    target(raw: unknown) { return port.target(raw); },
    readExecution(raw: unknown) { return port.readExecution(raw); },
    targetRun: review.targetUnderLifecycle,
  });
}
/** Nominal journal lookup before any candidate properties; one coordinator per actual journal. */
export function createProviderPaidIntentCoordinator(owned: OwnedProviderReviewJournal) {
  readProviderPaidIntentPort(owned);
  let value = coordinators.get(owned); if (!value) { value = create(owned); coordinators.set(owned, value); } return value;
}
export type ProviderPaidIntentCoordinator = ReturnType<typeof createProviderPaidIntentCoordinator>;

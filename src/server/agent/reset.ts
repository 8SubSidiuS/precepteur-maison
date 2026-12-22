import { purgeStudyImages } from './study-images';
import { purgeFamilyVoices } from "./voice-cache";
import { authTransaction } from "./auth";
import { transaction } from "./storage";
import { clearParentLoginCodes } from "./parent-login";
import { clearPublishedLessonPermissions } from "@/server/famille/lesson-readers";
import { beginServerFamilyResetUnderLifecycle, resetExistingServerAuthSafety } from "./auth-safety-http";

/** Call inside withAgentLifecycle, before reusing any recipient key. Keep parent passkeys. */
export async function clearAgentFamily() {
  // Historical internal contract stays Promise<number>. Without a complete
  // outer reset boundary, an initialized P4 service deliberately stays closed.
  return (await clearAgentFamilyForReset()).removedAgentDrafts;
}

/** Private real DELETE orchestration. Caller holds lifecycle through complete/fail. */
export async function clearAgentFamilyForReset() {
  const reset = await beginServerFamilyResetUnderLifecycle();
  try {
    // Persist the context fence first. A later partial cleanup cannot leave old
    // browser sessions or shared approval generations usable after reset returns.
    await resetExistingServerAuthSafety();
    await reset.persistChildFenceUnderLifecycle();
    await purgeStudyImages();
    await purgeFamilyVoices();
    await clearParentLoginCodes();
    await clearPublishedLessonPermissions();
    const removedAgentDrafts = await transaction((data) => {
      const count = data.drafts.length;
      delete data.directLessonChildren;
      delete data.lessonCorrectionChildren;
      delete data.paperCorrectionChildren;
      delete data.missionCorrectionChildren;
      delete data.directMissionChildren;
      data.profiles = [];
      data.transcriptions = [];
      data.drafts = [];
      data.lessonAudio = [];
      delete data.studyImages;
      data.requests = {};
      return count;
    });
    await authTransaction((data) => {
      data.clients = [];
      data.tokens = {};
      data.consumedRefreshes = {};
      data.codes = {};
      data.sessions = {};
      data.challenges = {};
    });
    return Object.freeze({ removedAgentDrafts, completeUnderLifecycle: reset.completeUnderLifecycle,
      completeAfterFinalGenerationUnderLifecycle: reset.completeAfterFinalGenerationUnderLifecycle, fail: reset.fail });
  } catch (error) { reset.fail(); throw error; }
}

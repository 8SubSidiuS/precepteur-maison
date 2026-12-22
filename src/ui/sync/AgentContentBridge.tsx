"use client";
import { useEffect } from "react";
import { isAgentReceiptSaved, usePrecepteurStore } from "@/stores/usePrecepteurStore";
import { refreshProgressBeforeDelivery } from "@/stores/childStorage";
import { useProfileStore } from "@/stores/useProfileStore";
import {
  useActiveSyncLink,
  isCurrentSyncLink,
  firmSyncChildKey,
  settleSyncChildKey,
  deviceMayReceive,
} from "@/stores/syncRecipients";
import {
  CHILD_STORAGE_KEYS,
  childStorageKey,
} from "@/stores/storageKeys";
import { hasMissionProgress, receiptKey, restoredWithdrawalKeys, type AgentContentState } from "@/stores/agentContent";
import { lessonStartedOnDevice } from "@/ui/lecons/startedOnDevice";
import { deliverySchema } from "@/shared/agent/schema";
import { deliveryPollBody } from "@/shared/agent/delivery-poll";
import { readMissionStepDraftEvidence } from "@/ui/mission/stepDraft";
import { fetchSyncStatus, fetchSyncFamily } from "./client";

function missionStartedOnDevice(state: AgentContentState, missionId: string): boolean | undefined {
  if (!state.ferryHoldMissions.some(mission => mission.missionId === missionId)) return false;
  return hasMissionProgress(state, missionId) || readMissionStepDraftEvidence(missionId);
}

/**
 * Polling durable : les accusés repartent après une coupure, uniquement après sauvegarde locale. Un appareil non associé
 * reçoit les devoirs par le compte connecté, sans accusé.
 */
export function AgentContentBridge() {
  const link = useActiveSyncLink();
  const name = useProfileStore((s) => s.childName);
  useEffect(() => {
    if (!link) return;
    const chosen = firmSyncChildKey(link);
    if (chosen === null) return;
    const profileId = link.profileId;
    const progressKey = childStorageKey(CHILD_STORAGE_KEYS.progression, profileId);
    let stopped = false,
      busy = false;
    let initialSnapshot = true;
    const retryDeliveries = new Set<string>();
    let pending: AbortController | undefined;
    const stillHere = () => !stopped && isCurrentSyncLink(link, name);
    async function transfer<T>(send: (signal: AbortSignal) => Promise<T>) {
      const controller = new AbortController();
      pending = controller;
      const timeout = window.setTimeout(() => controller.abort(), 15_000);
      try {
        return await send(controller.signal);
      } finally {
        window.clearTimeout(timeout);
        pending = undefined;
      }
    }
    /** Importe des entrées au format de `/api/agent/deliveries` ; `acknowledge` renvoie l'accusé au serveur (appareil associé). */
    async function importEntries(entries: unknown[], child: string, acknowledge: boolean) {
      let sendReceipts = acknowledge;
      for (const raw of entries) {
        if (!stillHere()) return;
        const parsed = deliverySchema.safeParse(raw);
        if (!parsed.success || parsed.data.child !== child) continue;
        const e = parsed.data;
        const key = receiptKey(e);
        if (!refreshProgressBeforeDelivery()) {
          retryDeliveries.add(key);
          continue;
        }
        const state = usePrecepteurStore.getState();
        const lessonStarted = e.kind === "lesson" && (e.lesson?.contentRevision || (e.status === "retracted" && state.agentReceipts[key] !== "kept_started"))
          ? lessonStartedOnDevice(`lecon-agent-${e.id}`, e.status === "retracted") : false;
        const missionStarted = e.kind === "mission" && e.status === "retracted" && state.agentReceipts[key] !== "kept_started"
          ? missionStartedOnDevice(state, `mission_agent_${e.id}`) : false;
        if (lessonStarted === undefined || missionStarted === undefined) {
          // A later poll must retry even when an older client already acknowledged this withdrawal.
          retryDeliveries.add(key);
          continue;
        }
        const receipt = state.receiveAgentDelivery(
          e,
          lessonStarted,
          missionStarted,
        );
        // A full/blocked disk must never be acknowledged as durable delivery.
        if (!isAgentReceiptSaved(progressKey, key, receipt)) {
          retryDeliveries.add(key);
          continue;
        }
        retryDeliveries.delete(key);
        if (stopped || !sendReceipts || e.receipt_status === receipt) continue;
        try {
          await transfer(signal => fetch("/api/agent/receipts", {
            method: "POST", signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ child, id: e.id, version: e.version, status: receipt }),
          }));
        } catch {
          // Finish importing this batch offline. The server repeats unacknowledged entries on the next poll.
          sendReceipts = false;
        }
      }
    }
    /**
     * Devoirs du profil lus par le compte connecté (`/api/famille/devoirs`), pour un appareil qui n'est pas associé. Le serveur
     * renvoie tout à chaque passage : un import manqué (disque plein) est simplement repris au suivant. Pas d'accusé.
     */
    async function receiveByAccount() {
      const query = chosen ? `child=${encodeURIComponent(chosen)}` : name.trim() ? `name=${encodeURIComponent(name.trim())}` : null;
      if (!query || !refreshProgressBeforeDelivery() || !stillHere()) return;
      const data = await transfer(async signal => {
        const response = await fetch(`/api/famille/devoirs?${query}`, { signal, cache: "no-store" });
        return response.ok ? response.json() : null;
      });
      if (!stillHere() || !Array.isArray(data?.entries)) return;
      // Les prénoms sont uniques dans la famille : un profil désigné par son prénom ne reçoit qu'un enfant.
      const child = chosen ?? (data.entries as { child?: unknown }[]).find(e => typeof e?.child === "string")?.child;
      if (typeof child === "string") await importEntries(data.entries, child, false);
    }
    const tick = async () => {
      if (busy || stopped || document.visibilityState === "hidden") return;
      busy = true;
      try {
        const status = await fetchSyncStatus();
        if (!stillHere()) return;
        if (!status.paired) {
          // Sans association, le compte connecté peut encore donner ses devoirs à ce profil, comme il donne ses leçons.
          if (status.reachable && status.enabled) await receiveByAccount();
          return;
        }
        let child: string | null | undefined = chosen;
        if (child === undefined) {
          const family = await fetchSyncFamily();
          if (!stillHere() || !family) return;
          const { key, retained } = settleSyncChildKey(link, name, family);
          if (retained) return; // The effect for the newly saved recipient takes over.
          child = key;
        }
        if (!child || !deviceMayReceive(status, child)) return;
        // Un accusé ancien peut masquer au serveur un contenu restauré dans un autre onglet.
        if (!refreshProgressBeforeDelivery() || !stillHere()) return;
        const data = await transfer(async signal => {
          const state = usePrecepteurStore.getState();
          const deferred = new Set([...retryDeliveries, ...restoredWithdrawalKeys(state)]);
          const response = await fetch(`/api/agent/deliveries?child=${encodeURIComponent(child)}`, {
            method: "POST",
            signal,
            cache: "no-store",
            headers: { "Content-Type": "application/json" },
            // Le premier sondage récupère aussi les corrections déjà acquittées par une ancienne version.
            body: deliveryPollBody(child, initialSnapshot ? {} : state.agentReceipts, deferred),
          });
          return response.ok ? response.json() : null;
        });
        if (!stillHere() || !Array.isArray(data?.entries)) return;
        initialSnapshot = false;
        await importEntries(data.entries, child, true);
      } catch {
      } finally {
        busy = false;
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 15000);
    const wake = () => void tick();
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      stopped = true;
      pending?.abort();
      window.clearInterval(timer);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [link, name]);
  return null;
}

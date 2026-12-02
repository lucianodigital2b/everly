import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { authStore } from "../zustand/auth-store";
import { usePlannerStore } from "../zustand/planner";
import type { Event } from "../services/api";
import {
  createWeddingEvent,
  hasWeddingEvent,
  markWeddingEvent,
} from "../utils/weddingEvent";

export type WeddingEventStatus = "idle" | "creating" | "failed" | "deleted";

/**
 * Makes the account's wedding album the first time the Events tab sees an empty
 * list, so nobody has to go through "create event" for the one event the app is
 * about. Waits for the planner to hydrate — the names and date come from there.
 *
 * `deleted` is an empty list on an account that already had its album: the host
 * removed it, so it is only made again when they ask (`create`).
 */
export function useWeddingEvent(events: Event[] | undefined) {
  const queryClient = useQueryClient();
  const userId = authStore((s: any) => s.data?.user?.id);
  const [status, setStatus] = useState<WeddingEventStatus>("idle");
  const [plannerReady, setPlannerReady] = useState(() =>
    usePlannerStore.persist.hasHydrated(),
  );
  const running = useRef(false);

  useEffect(() => {
    if (plannerReady) return;
    return usePlannerStore.persist.onFinishHydration(() => setPlannerReady(true));
  }, [plannerReady]);

  const create = useCallback(async () => {
    if (running.current || !userId) return;
    running.current = true;
    setStatus("creating");
    try {
      await createWeddingEvent();
      await markWeddingEvent(userId);
      // Events is a tab — it stays mounted and never refetches on its own.
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      setStatus("idle");
    } catch (e) {
      console.warn("[wedding-event] couldn't create the wedding album", e);
      setStatus("failed");
    } finally {
      running.current = false;
    }
  }, [userId, queryClient]);

  useEffect(() => {
    if (!events || !userId || !plannerReady) return;
    let cancelled = false;
    (async () => {
      const done = await hasWeddingEvent(userId);
      if (cancelled) return;
      if (events.length > 0) {
        // An account that already has events counts as having its album.
        if (!done) await markWeddingEvent(userId);
        setStatus((s) => (s === "deleted" ? "idle" : s));
        return;
      }
      if (done) setStatus("deleted");
      else create();
    })();
    return () => {
      cancelled = true;
    };
  }, [events, userId, plannerReady, create]);

  return { status, create };
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { posthog } from './posthog';

/**
 * Native "rate this app" prompt (SKStoreReviewController on iOS, Play In-App
 * Review on Android), asked only at moments the user just got something out of
 * the app: right after subscribing, and at a few usage milestones.
 *
 * The native module comes from `expo-store-review`. It is looked up with
 * `requireOptionalNativeModule` on purpose: a build without it simply never
 * asks, so this file can ship in an OTA to older builds without crashing them,
 * and adding the package (a fingerprint change) waits for the next store build.
 *
 * The OS decides whether the prompt actually shows (iOS: at most 3 times in 365
 * days, never in TestFlight), so `requestReview()` resolving means nothing about
 * what the user saw. Our own gates only stop us from spending those 3 chances
 * on bad moments.
 */

type StoreReviewModule = {
  isAvailableAsync(): Promise<boolean>;
  requestReview(): Promise<void>;
};

export type ReviewTrigger =
  | 'subscribed'
  | 'tasks_completed'
  | 'guests_imported'
  | 'invitation_shared'
  | 'album_link_shared';

const KEY = 'store-review:v1';
const DAY_MS = 24 * 60 * 60 * 1000;
/** Between two of our attempts, whatever the OS did with the first one. */
const COOLDOWN_MS = 45 * DAY_MS;
/** Let the paywall / share sheet finish dismissing before the prompt slides in. */
const DELAY_MS = 1800;

type State = { lastAskedAt: number; asks: number };

let native: StoreReviewModule | null | undefined;
function getNative(): StoreReviewModule | null {
  if (native === undefined) {
    try {
      native = requireOptionalNativeModule<StoreReviewModule>('ExpoStoreReview');
    } catch {
      native = null;
    }
  }
  return native;
}

async function readState(): Promise<State> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) return { lastAskedAt: 0, asks: 0, ...JSON.parse(raw) };
  } catch {}
  return { lastAskedAt: 0, asks: 0 };
}

let pending = false;

/**
 * Fire and forget. Safe to call from anywhere (stores included): it never
 * throws, never opens the store page, and does nothing while in cooldown.
 */
export function maybeRequestReview(trigger: ReviewTrigger): void {
  if (pending) return;
  pending = true;
  void (async () => {
    try {
      const mod = getNative();
      if (!mod) return;
      const state = await readState();
      if (Date.now() - state.lastAskedAt < COOLDOWN_MS) return;
      if (!(await mod.isAvailableAsync())) return;

      await new Promise((r) => setTimeout(r, DELAY_MS));
      // Written before asking so a crash inside the prompt can't loop it.
      await AsyncStorage.setItem(
        KEY,
        JSON.stringify({ lastAskedAt: Date.now(), asks: state.asks + 1 }),
      );
      posthog.capture('review_prompt_requested', {
        trigger,
        attempt: state.asks + 1,
      });
      await mod.requestReview();
    } catch (e: any) {
      posthog.capture('review_prompt_failed', { trigger, message: e?.message });
    } finally {
      pending = false;
    }
  })();
}

/** Done-task counts that are worth a prompt: early win, then real progress. */
export const TASK_MILESTONES = [3, 10, 25];

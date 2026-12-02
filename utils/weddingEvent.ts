// The wedding album, built from what the planner already knows.
//
// Every account gets one event made for it automatically — the couple's names,
// the wedding night as its close, their cover photo — so the Events tab opens on
// their album instead of an empty state asking them to create one. The create
// wizard starts from the same defaults for any extra event.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { parseISODate, usePlannerStore } from "../zustand/planner";
import { eventsApi, type Event, type EventStoreBody } from "../services/api";
import { COVER_PRESETS, coverUploadFile } from "../constants/sampleImages";
import { GUEST_TIERS } from "../constants/guestTiers";
import { t } from "../i18n";

export const weddingAlbumName = () => {
  const { partnerA, partnerB } = usePlannerStore.getState();
  const a = partnerA.trim();
  const b = partnerB.trim();
  if (a && b) return `${a} & ${b}`;
  return a || b || t("create.defaultAlbumName");
};

// The album closes (and an "End of Event" reveal flips) on the wedding night.
export const weddingNightEnd = (): Date | null => {
  const { weddingDate } = usePlannerStore.getState();
  if (!weddingDate) return null;
  const end = parseISODate(weddingDate);
  end.setHours(23, 59, 0, 0);
  return end;
};

export const weddingCover = () =>
  usePlannerStore.getState().coverUri ?? COVER_PRESETS[0].uri;

// Set once the account has had its wedding album — made here, or already there
// when this first ran. From then on an empty list means the host deleted it,
// and it is not brought back behind their back.
const doneKey = (userId: string | number) => `everly:wedding-event:${userId}`;

export const hasWeddingEvent = async (userId: string | number) => {
  try {
    return (await AsyncStorage.getItem(doneKey(userId))) !== null;
  } catch {
    return false;
  }
};

export const markWeddingEvent = async (userId: string | number) => {
  try {
    await AsyncStorage.setItem(doneKey(userId), "1");
  } catch {
    // Worst case it runs again next launch, and an account with events skips it.
  }
};

/** Creates the wedding album with the wizard's defaults. */
export const createWeddingEvent = async (): Promise<Event> => {
  const { weddingDate } = usePlannerStore.getState();
  const end = weddingNightEnd();
  const body: EventStoreBody = {
    name: weddingAlbumName(),
    plan_id: GUEST_TIERS[0].planId,
    event_date: weddingDate ?? undefined,
    expires_at: end?.toISOString(),
    // Opened together after the party — which needs a night to end on. With no
    // date in the planner yet, photos show as they come in.
    reveal_time: end ? "End of Event" : "Instant",
    shot_limit: 10,
    public: true,
  };
  return eventsApi.store(body, await coverUploadFile(weddingCover()));
};

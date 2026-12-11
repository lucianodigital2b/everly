import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type InvitationTheme = 'ruby' | 'rose' | 'burgundy' | 'ivory';

export type ScheduleItem = {
  id: string;
  time: string;
  label: string;
};

export type InvitationDetails = {
  schedule?: {
    time: string;
    label: string;
  }[];
  venue?: {
    name?: string;
    address?: string;
    maps_url?: string | null;
  };
  dress_code?: string;
  gifts?: string;
  rsvp_url?: string | null;
};

export type InvitationState = {
  theme: InvitationTheme | null;
  schedule: ScheduleItem[];
  venueName: string;
  venueAddress: string;
  mapsUrl: string;
  dressCode: string;
  gifts: string;
  rsvpUrl: string;
};

export type InvitationActions = {
  setTheme: (theme: InvitationTheme | null) => void;
  addScheduleItem: (time: string, label: string) => void;
  updateScheduleItem: (
    id: string,
    patch: Partial<Pick<ScheduleItem, 'time' | 'label'>>,
  ) => void;
  removeScheduleItem: (id: string) => void;
  setField: (
    field: 'venueName' | 'venueAddress' | 'mapsUrl' | 'dressCode' | 'gifts' | 'rsvpUrl',
    value: string,
  ) => void;
  reset: () => void;
};

export type InvitationStore = InvitationState & InvitationActions;

const initialState: InvitationState = {
  theme: null,
  schedule: [],
  venueName: '',
  venueAddress: '',
  mapsUrl: '',
  dressCode: '',
  gifts: '',
  rsvpUrl: '',
};

function normalizeUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return null;

  let candidate = value;

  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  candidate = candidate.replace(/^http:\/\//i, 'https://');

  if (!/^https:\/\/[^/]+\.[^/]+/i.test(candidate)) {
    return null;
  }

  return candidate;
}

export function buildInvitationDetails(
  state: Pick<
    InvitationState,
    'schedule' | 'venueName' | 'venueAddress' | 'mapsUrl' | 'dressCode' | 'gifts' | 'rsvpUrl'
  >,
): InvitationDetails | null {
  const schedule = state.schedule
    .map((item) => ({
      time: item.time.trim().slice(0, 10),
      label: item.label.trim().slice(0, 40),
    }))
    .filter((item) => item.label.length > 0)
    .sort((a, b) => a.time.localeCompare(b.time));

  const venueName = state.venueName.trim().slice(0, 80);
  const venueAddress = state.venueAddress.trim().slice(0, 160);
  const mapsUrl = normalizeUrl(state.mapsUrl)?.slice(0, 500) ?? null;
  const dressCode = state.dressCode.trim().slice(0, 200);
  const gifts = state.gifts.trim().slice(0, 200);
  const rsvpUrl = normalizeUrl(state.rsvpUrl)?.slice(0, 500) ?? null;

  const venue: NonNullable<InvitationDetails['venue']> = {};
  if (venueName) venue.name = venueName;
  if (venueAddress) venue.address = venueAddress;
  if (mapsUrl) venue.maps_url = mapsUrl;

  const details: InvitationDetails = {};
  if (schedule.length > 0) details.schedule = schedule;
  if (Object.keys(venue).length > 0) details.venue = venue;
  if (dressCode) details.dress_code = dressCode;
  if (gifts) details.gifts = gifts;
  if (rsvpUrl) details.rsvp_url = rsvpUrl;

  return Object.keys(details).length > 0 ? details : null;
}

export function themeForColor(hex: string | null): InvitationTheme {
  const normalized = hex ? `#${hex.trim().replace(/^#/, '').toLowerCase()}` : '';

  if (['#7e2f3e', '#2e2429', '#2f6f57'].includes(normalized)) {
    return 'burgundy';
  }

  if (['#efe6d6', '#c9a45c', '#a7b89a', '#8fa9c7'].includes(normalized)) {
    return 'ivory';
  }

  return 'rose';
}

export const useInvitationStore = create<InvitationStore>()(
  persist(
    (set) => ({
      ...initialState,

      setTheme: (theme) => set({ theme }),

      addScheduleItem: (time, label) =>
        set((current) => {
          if (current.schedule.length >= 8) return current;

          const item: ScheduleItem = {
            id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
            time: time.trim(),
            label: label.trim(),
          };

          return { schedule: [...current.schedule, item] };
        }),

      updateScheduleItem: (id, patch) =>
        set((current) => ({
          schedule: current.schedule.map((item) =>
            item.id === id ? { ...item, ...patch } : item,
          ),
        })),

      removeScheduleItem: (id) =>
        set((current) => ({
          schedule: current.schedule.filter((item) => item.id !== id),
        })),

      setField: (field, value) =>
        set({ [field]: value } as Partial<InvitationState>),

      reset: () => set({ ...initialState }),
    }),
    {
      name: 'everly-invitation',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      migrate: (persistedState) => {
        const persisted = (persistedState ?? {}) as Partial<InvitationState>;

        return {
          theme: persisted.theme ?? null,
          schedule: persisted.schedule ?? [],
          venueName: persisted.venueName ?? '',
          venueAddress: persisted.venueAddress ?? '',
          mapsUrl: persisted.mapsUrl ?? '',
          dressCode: persisted.dressCode ?? '',
          gifts: persisted.gifts ?? '',
          rsvpUrl: persisted.rsvpUrl ?? '',
        };
      },
    },
  ),
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Guest, GuestGroup } from './guests';

// Floor plan of the reception venue: the room, the tables (with the guests
// sitting at each one) and the rest of the furniture. Everything is in meters,
// x/y is the CENTER of the item, rotation in degrees. Local only, like the
// guest list, which it reads its people from.

export type ItemKind =
  | 'round'
  | 'rect'
  | 'couple'
  | 'dance'
  | 'stage'
  | 'dj'
  | 'bar'
  | 'buffet'
  | 'cake'
  | 'sweets'
  | 'lounge'
  | 'photo'
  | 'kids'
  | 'entrance';

export type SeatingItem = {
  id: string;
  kind: ItemKind;
  x: number;
  y: number;
  /** Size of the furniture itself (not counting chairs). Tables derive it from seats. */
  w: number;
  h: number;
  rotation: number;
  /** Tables only. */
  seats: number;
  /** Custom name; empty means "Table N" / the kind's label. */
  label: string;
  /** Tables only: guest ids sitting here (a +1 takes two seats). */
  guestIds: string[];
};

export type Room = { width: number; length: number };

export const TABLE_KINDS: ItemKind[] = ['round', 'rect', 'couple'];
export const isTable = (kind: ItemKind) => TABLE_KINDS.includes(kind);

/** Chair depth plus the walking gap behind it, in meters. */
export const CHAIR_RING = 0.75;
export const CHAIR_SIZE = 0.45;
const SEAT_WIDTH = 0.6;

export const KIND_DEFAULTS: Record<ItemKind, { w: number; h: number; seats: number }> = {
  round: { w: 0, h: 0, seats: 8 },
  rect: { w: 0, h: 0, seats: 8 },
  couple: { w: 0, h: 0, seats: 2 },
  dance: { w: 6, h: 6, seats: 0 },
  stage: { w: 5, h: 2.5, seats: 0 },
  dj: { w: 2, h: 1, seats: 0 },
  bar: { w: 3, h: 1, seats: 0 },
  buffet: { w: 4, h: 1, seats: 0 },
  cake: { w: 1, h: 1, seats: 0 },
  sweets: { w: 2.4, h: 0.8, seats: 0 },
  lounge: { w: 3, h: 2, seats: 0 },
  photo: { w: 2, h: 2, seats: 0 },
  kids: { w: 3, h: 3, seats: 0 },
  entrance: { w: 2, h: 0.3, seats: 0 },
};

export const MIN_SEATS: Record<string, number> = { round: 2, rect: 2, couple: 1 };
export const MAX_SEATS: Record<string, number> = { round: 14, rect: 24, couple: 12 };

/** Table top size in meters, from its seat count. */
export function tableSize(kind: ItemKind, seats: number): { w: number; h: number } {
  if (kind === 'round') {
    // ~60 cm of edge per person.
    const d = Math.max(0.9, (seats * SEAT_WIDTH) / Math.PI);
    return { w: d, h: d };
  }
  if (kind === 'rect') {
    const perSide = Math.ceil(seats / 2);
    return { w: Math.max(1.2, perSide * SEAT_WIDTH), h: 0.9 };
  }
  // couple: one long side only, facing the room. A head table is never tiny,
  // even for just the two of them.
  return { w: Math.max(2.4, seats * SEAT_WIDTH), h: 0.8 };
}

/** Whole footprint (furniture + chairs), unrotated, in meters. */
export function footprint(item: Pick<SeatingItem, 'kind' | 'w' | 'h'>): { w: number; h: number } {
  if (item.kind === 'round') return { w: item.w + CHAIR_RING * 2, h: item.h + CHAIR_RING * 2 };
  if (item.kind === 'rect') return { w: item.w, h: item.h + CHAIR_RING * 2 };
  if (item.kind === 'couple') return { w: item.w, h: item.h + CHAIR_RING };
  return { w: item.w, h: item.h };
}

/**
 * Chair centers relative to the item's center (unrotated), in meters.
 * Couple table chairs sit on the top side, so the couple faces the room.
 */
export function chairPositions(item: Pick<SeatingItem, 'kind' | 'w' | 'h' | 'seats'>) {
  const out: { x: number; y: number }[] = [];
  const off = CHAIR_SIZE / 2 + 0.08;
  if (item.kind === 'round') {
    const r = item.w / 2 + off;
    for (let i = 0; i < item.seats; i++) {
      const a = (i / item.seats) * Math.PI * 2 - Math.PI / 2;
      out.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
  } else if (item.kind === 'rect') {
    const top = Math.ceil(item.seats / 2);
    const bottom = item.seats - top;
    const row = (n: number, y: number) => {
      const step = item.w / n;
      for (let i = 0; i < n; i++) out.push({ x: -item.w / 2 + step * (i + 0.5), y });
    };
    row(top, -item.h / 2 - off);
    if (bottom) row(bottom, item.h / 2 + off);
  } else if (item.kind === 'couple') {
    const step = item.w / item.seats;
    for (let i = 0; i < item.seats; i++) {
      out.push({ x: -item.w / 2 + step * (i + 0.5), y: -item.h / 2 - off });
    }
  }
  return out;
}

export const headsOf = (guest: Pick<Guest, 'plusOne'>) => (guest.plusOne ? 2 : 1);

export function seatedHeads(item: SeatingItem, byId: Map<string, Guest>): number {
  let n = 0;
  for (const id of item.guestIds) {
    const guest = byId.get(id);
    if (guest) n += headsOf(guest);
  }
  return n;
}

const generateId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const round2 = (n: number) => Math.round(n * 100) / 100;

export function makeItem(kind: ItemKind, x: number, y: number, seats?: number): SeatingItem {
  const d = KIND_DEFAULTS[kind];
  const s = seats ?? d.seats;
  const size = isTable(kind) ? tableSize(kind, s) : { w: d.w, h: d.h };
  return {
    id: generateId(),
    kind,
    x: round2(x),
    y: round2(y),
    w: size.w,
    h: size.h,
    rotation: 0,
    seats: s,
    label: '',
    guestIds: [],
  };
}

/** Table number among the room's tables (couple table excluded), 1-based. */
export function tableNumbers(items: SeatingItem[]): Map<string, number> {
  const map = new Map<string, number>();
  let n = 0;
  for (const item of items) {
    if (item.kind === 'round' || item.kind === 'rect') map.set(item.id, ++n);
  }
  return map;
}

// ── Auto layout ────────────────────────────────────────────────────────────

type Rect = { x0: number; y0: number; x1: number; y1: number };

const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

const rectOf = (item: SeatingItem, pad = 0): Rect => {
  const f = footprint(item);
  const rotated = Math.abs(Math.round(item.rotation / 90)) % 2 === 1;
  const w = rotated ? f.h : f.w;
  const h = rotated ? f.w : f.h;
  return { x0: item.x - w / 2 - pad, y0: item.y - h / 2 - pad, x1: item.x + w / 2 + pad, y1: item.y + h / 2 + pad };
};

/**
 * A starting layout for a room and a head count: couple table and dance floor
 * up front, DJ beside the floor, buffet / bar / cake along the back wall, and
 * as many round tables as the guests need, closest to the dance floor first.
 * Returns the items and how many tables were wanted, so the screen can say
 * when the room is too small.
 */
export function autoLayout(room: Room, heads: number, coupleHeads: number) {
  const { width: W, length: L } = room;
  const items: SeatingItem[] = [];

  const couple = makeItem('couple', W / 2, 1.3, Math.max(2, Math.min(coupleHeads || 2, 12)));
  items.push(couple);

  const danceSide = Math.max(3, Math.min(6, Math.round(Math.min(W, L) * 0.3)));
  const dance = makeItem('dance', W / 2, 2.6 + danceSide / 2);
  dance.w = danceSide;
  dance.h = danceSide;
  items.push(dance);

  const dj = makeItem('dj', Math.min(W - 1.2, W / 2 + danceSide / 2 + 1.4), 1.3);
  items.push(dj);

  const back = L - 0.9;
  items.push(makeItem('buffet', Math.min(2.6, W * 0.25), back));
  items.push(makeItem('bar', Math.max(W - 2.2, W * 0.75), back));
  items.push(makeItem('entrance', W / 2, L - 0.15));
  const cake = makeItem('cake', Math.max(1.2, W / 2 - danceSide / 2 - 1.4), 1.3);
  items.push(cake);

  // Small rooms: keep the fixed pieces inside the walls.
  for (const item of items) {
    const f = footprint(item);
    item.x = round2(Math.min(Math.max(item.x, Math.min(f.w / 2, W / 2)), Math.max(W - f.w / 2, W / 2)));
    item.y = round2(Math.min(Math.max(item.y, Math.min(f.h / 2, L / 2)), Math.max(L - f.h / 2, L / 2)));
  }

  const blocked = items.map((item) => rectOf(item, item.kind === 'entrance' ? 1.2 : 0.3));
  const fill = (seats: number) => {
    const fp = footprint(makeItem('round', 0, 0, seats)).w;
    // Chairs back to back with ~75 cm to walk between them.
    const spacing = fp + 0.15;
    const pitch = spacing * 0.866; // staggered rows pack ~15% more than a square grid
    // The same lattice, slid around in 25 cm steps: keep the position that
    // fits the most tables around the dance floor and the head table.
    let candidates: { x: number; y: number; d: number }[] = [];
    const step = W * L > 1200 ? 0.5 : 0.25; // big halls: coarser search, same result in practice
    for (let ox = 0; ox < spacing; ox += step) {
      for (let oy = 0; oy < pitch * 2; oy += step) {
        const found: { x: number; y: number; d: number }[] = [];
        let row = 0;
        for (let y = 0.2 + fp / 2 + oy; y <= L - 0.2 - fp / 2 + 1e-6; y += pitch, row++) {
          // Odd rows sit exactly half a spacing over, so diagonal neighbors
          // keep the same distance as side-by-side ones.
          const shift = row % 2 ? spacing / 2 : 0;
          for (let x = 0.2 + fp / 2 + ((ox + shift) % spacing); x <= W - 0.2 - fp / 2 + 1e-6; x += spacing) {
            const r: Rect = { x0: x - fp / 2, y0: y - fp / 2, x1: x + fp / 2, y1: y + fp / 2 };
            if (blocked.some((b) => overlaps(r, b))) continue;
            found.push({ x: round2(x), y: round2(y), d: Math.hypot(x - dance.x, y - dance.y) });
          }
        }
        if (found.length > candidates.length) candidates = found;
      }
    }
    candidates.sort((a, b) => a.d - b.d);
    const wanted = Math.max(1, Math.ceil(Math.max(heads, 1) / seats));
    return { seats, wanted, spots: candidates.slice(0, wanted) };
  };

  // Tables of 8 unless the room is short of space: then 10, then 12.
  const preferred = heads > 160 ? 10 : 8;
  const options = [preferred, 10, 12].filter((s, i, all) => all.indexOf(s) === i).map(fill);
  const best =
    options.find((o) => o.spots.length >= o.wanted) ??
    options.reduce((a, b) => (b.spots.length * b.seats > a.spots.length * a.seats ? b : a));

  const chosen = [...best.spots].sort((a, b) => a.y - b.y || a.x - b.x);
  for (const spot of chosen) items.push(makeItem('round', spot.x, spot.y, best.seats));

  return { items, wanted: best.wanted, placed: chosen.length };
}

/**
 * Seats everyone not seated yet: couple-slot guests at the couple table, the
 * rest group by group (so families stay together), first table with room.
 */
export function autoAssign(items: SeatingItem[], guests: Guest[], groups: GuestGroup[]): SeatingItem[] {
  const byId = new Map(guests.map((g) => [g.id, g]));
  const next = items.map((item) => ({ ...item, guestIds: item.guestIds.filter((id) => byId.has(id)) }));
  const seated = new Set(next.flatMap((item) => item.guestIds));
  const free = (item: SeatingItem) => item.seats - seatedHeads(item, byId);

  const coupleTable = next.find((item) => item.kind === 'couple');
  const tables = next.filter((item) => item.kind === 'round' || item.kind === 'rect');
  const order = new Map(groups.map((g, i) => [g.id, i]));
  const waiting = guests
    .filter((g) => !seated.has(g.id))
    .sort(
      (a, b) =>
        (a.coupleSlot ? -1 : 0) - (b.coupleSlot ? -1 : 0) ||
        (order.get(a.groupId) ?? 99) - (order.get(b.groupId) ?? 99) ||
        (a.status === 'attending' ? -1 : 0) - (b.status === 'attending' ? -1 : 0) ||
        a.createdAt - b.createdAt,
    );

  let cursor = 0;
  for (const guest of waiting) {
    const heads = headsOf(guest);
    if (guest.coupleSlot && coupleTable && free(coupleTable) >= heads) {
      coupleTable.guestIds.push(guest.id);
      continue;
    }
    for (let k = 0; k < tables.length; k++) {
      const table = tables[(cursor + k) % tables.length];
      if (free(table) >= heads) {
        table.guestIds.push(guest.id);
        cursor = (cursor + k) % tables.length;
        break;
      }
    }
  }
  return next;
}

// ── Store ──────────────────────────────────────────────────────────────────

type SeatingState = {
  room: Room | null;
  items: SeatingItem[];
  setRoom: (room: Room) => void;
  setItems: (items: SeatingItem[]) => void;
  addItem: (item: SeatingItem) => void;
  updateItem: (id: string, patch: Partial<Omit<SeatingItem, 'id'>>) => void;
  removeItem: (id: string) => void;
  duplicateItem: (id: string) => string | null;
  setSeats: (id: string, seats: number) => void;
  seatGuest: (tableId: string, guestId: string) => void;
  unseatGuest: (guestId: string) => void;
  clearGuests: () => void;
  reset: () => void;
};

export const useSeatingStore = create<SeatingState>()(
  persist(
    (set, get) => ({
      room: null,
      items: [],

      setRoom: (room) =>
        set((state) => ({
          room,
          // Keep everything inside the new walls.
          items: state.items.map((item) => ({
            ...item,
            x: Math.min(Math.max(item.x, 0), room.width),
            y: Math.min(Math.max(item.y, 0), room.length),
          })),
        })),

      setItems: (items) => set({ items }),

      addItem: (item) => set((state) => ({ items: [...state.items, item] })),

      updateItem: (id, patch) =>
        set((state) => ({
          items: state.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
        })),

      removeItem: (id) => set((state) => ({ items: state.items.filter((item) => item.id !== id) })),

      duplicateItem: (id) => {
        const source = get().items.find((item) => item.id === id);
        const room = get().room;
        if (!source || !room) return null;
        const f = footprint(source);
        const copy: SeatingItem = {
          ...source,
          id: generateId(),
          label: '',
          guestIds: [],
          x: round2(Math.min(source.x + f.w * 0.6 + 0.4, room.width)),
          y: round2(Math.min(source.y + 0.4, room.length)),
        };
        set((state) => ({ items: [...state.items, copy] }));
        return copy.id;
      },

      setSeats: (id, seats) =>
        set((state) => ({
          items: state.items.map((item) => {
            if (item.id !== id || !isTable(item.kind)) return item;
            const s = Math.max(MIN_SEATS[item.kind], Math.min(MAX_SEATS[item.kind], seats));
            return { ...item, seats: s, ...tableSize(item.kind, s) };
          }),
        })),

      seatGuest: (tableId, guestId) =>
        set((state) => ({
          items: state.items.map((item) => {
            const without = item.guestIds.filter((id) => id !== guestId);
            if (item.id === tableId) return { ...item, guestIds: [...without, guestId] };
            return without.length === item.guestIds.length ? item : { ...item, guestIds: without };
          }),
        })),

      unseatGuest: (guestId) =>
        set((state) => ({
          items: state.items.map((item) =>
            item.guestIds.includes(guestId)
              ? { ...item, guestIds: item.guestIds.filter((id) => id !== guestId) }
              : item,
          ),
        })),

      clearGuests: () =>
        set((state) => ({ items: state.items.map((item) => ({ ...item, guestIds: [] })) })),

      reset: () => set({ room: null, items: [] }),
    }),
    {
      name: 'everly-seating',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ room: state.room, items: state.items }),
    },
  ),
);

// DEV ONLY: a crowd of fake guests to try the seating chart with (the demo
// wedding in devSeed.ts has only 22). Every seeded guest carries TEST_NOTE, so
// they can be wiped without touching real ones. Wired to the seating map's
// menu behind __DEV__ only.
import { useGuestsStore, type AgeGroup, type Guest, type MenuChoice } from '../zustand/guests';
import { useSeatingStore } from '../zustand/seating';

export const TEST_NOTE = '[teste]';

const FIRST = [
  'Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fábio', 'Gabriela', 'Heitor', 'Isabela', 'João',
  'Kátia', 'Leonardo', 'Marina', 'Nicolas', 'Olívia', 'Paulo', 'Rafaela', 'Samuel', 'Tatiana', 'Vinícius',
  'Beatriz', 'Caio', 'Débora', 'Eduardo', 'Fernanda', 'Gustavo', 'Helena', 'Igor', 'Juliana', 'Lucas',
];
const LAST = [
  'Souza', 'Lima', 'Alves', 'Rocha', 'Costa', 'Pereira', 'Oliveira', 'Santos', 'Ferreira', 'Ribeiro',
  'Carvalho', 'Gomes', 'Martins', 'Barbosa', 'Araújo', 'Melo', 'Teixeira', 'Moreira',
];
const MENUS: MenuChoice[] = ['adult', 'adult', 'adult', 'vegetarian', 'vegan', 'gluten_free', 'unset'];

const generateId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** Adds `count` fake guests spread over the existing groups (not the couple's). */
export function seedTestGuests(count = 80): number {
  if (!__DEV__) return 0;
  const { groups, guests } = useGuestsStore.getState();
  const groupIds = groups.map((g) => g.id).filter((id) => id !== 'couple');
  if (!groupIds.length) return 0;

  // Deterministic but varied; each group gets a run, like a real list.
  let seed = guests.length + 7;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];

  const now = Date.now();
  const added: Guest[] = [];
  for (let i = 0; i < count; i++) {
    const groupId = groupIds[Math.floor((i / count) * groupIds.length)];
    const age: AgeGroup = rand() < 0.1 ? 'child' : rand() < 0.04 ? 'baby' : 'adult';
    added.push({
      id: generateId() + i,
      name: `${pick(FIRST)} ${pick(LAST)}`,
      groupId,
      status: rand() < 0.65 ? 'attending' : 'waiting',
      plusOne: age === 'adult' && rand() < 0.2,
      note: TEST_NOTE,
      createdAt: now + i,
      age,
      phone: '',
      email: '',
      address: '',
      menu: age === 'adult' ? pick(MENUS) : 'kids',
      coupleSlot: null,
    });
  }
  useGuestsStore.setState({ guests: [...guests, ...added] });
  return added.length;
}

/** Removes every seeded guest (and their seats). Real guests stay. */
export function clearTestGuests(): number {
  const { guests } = useGuestsStore.getState();
  const test = new Set(guests.filter((g) => g.note === TEST_NOTE).map((g) => g.id));
  if (!test.size) return 0;
  useGuestsStore.setState({ guests: guests.filter((g) => !test.has(g.id)) });
  const seating = useSeatingStore.getState();
  seating.setItems(
    seating.items.map((item) => ({ ...item, guestIds: item.guestIds.filter((id) => !test.has(id)) })),
  );
  return test.size;
}

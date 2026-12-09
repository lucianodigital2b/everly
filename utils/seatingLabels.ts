import { t } from '../i18n';
import type { ItemKind, SeatingItem } from '../zustand/seating';

export const KIND_LABEL = (kind: ItemKind): string => t(`seating.kinds.${kind}`);

/** "Table 3", "Couple's table", "Dance floor", or the custom name. */
export function itemTitle(item: SeatingItem, numbers: Map<string, number>): string {
  if (item.label.trim()) return item.label.trim();
  const n = numbers.get(item.id);
  if (n) return t('seating.tableN', { n });
  return KIND_LABEL(item.kind);
}

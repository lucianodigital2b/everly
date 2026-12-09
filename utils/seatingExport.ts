// Seating chart export: the floor plan as an SVG plus the guest list per table,
// in a printable page (PDF share / AirPrint) to hand to the venue.
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { t } from '../i18n';
import type { Guest } from '../zustand/guests';
import {
  chairPositions,
  CHAIR_SIZE,
  seatedHeads,
  tableNumbers,
  type Room,
  type SeatingItem,
} from '../zustand/seating';
import { itemTitle } from './seatingLabels';

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const FILL: Record<string, string> = {
  table: '#FFFFFF',
  dance: '#F4CED5',
  zone: '#F5EDEA',
};

function planSvg(room: Room, items: SeatingItem[], byId: Map<string, Guest>): string {
  const S = 40; // px per meter in the SVG's own units; it scales to the page.
  const W = room.width * S;
  const H = room.length * S;
  const numbers = tableNumbers(items);
  const parts: string[] = [];

  // 1 m grid
  for (let x = 1; x < room.width; x++) {
    parts.push(`<line x1="${x * S}" y1="0" x2="${x * S}" y2="${H}" stroke="#E4E4E7" stroke-width="1"/>`);
  }
  for (let y = 1; y < room.length; y++) {
    parts.push(`<line x1="0" y1="${y * S}" x2="${W}" y2="${y * S}" stroke="#E4E4E7" stroke-width="1"/>`);
  }

  for (const item of items) {
    const g: string[] = [];
    const w = item.w * S;
    const h = item.h * S;
    const isTableKind = item.kind === 'round' || item.kind === 'rect' || item.kind === 'couple';
    if (isTableKind) {
      const taken = seatedHeads(item, byId);
      chairPositions(item).forEach((c, i) => {
        g.push(
          `<circle cx="${c.x * S}" cy="${c.y * S}" r="${(CHAIR_SIZE / 2) * S}" fill="${i < taken ? '#E6A9B4' : '#FFFFFF'}" stroke="#C77E8D" stroke-width="1.5"/>`,
        );
      });
    }
    if (item.kind === 'round' || item.kind === 'cake') {
      g.push(`<circle cx="0" cy="0" r="${w / 2}" fill="${FILL.table}" stroke="#A1A1AA" stroke-width="1.5"/>`);
    } else {
      const fill = isTableKind ? FILL.table : item.kind === 'dance' ? FILL.dance : FILL.zone;
      const dash = item.kind === 'dance' || item.kind === 'kids' || item.kind === 'lounge' ? ' stroke-dasharray="6 4"' : '';
      g.push(
        `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="4" fill="${fill}" stroke="#A1A1AA" stroke-width="1.5"${dash}/>`,
      );
    }
    const n = numbers.get(item.id);
    const text = n && !item.label ? String(n) : itemTitle(item, numbers);
    const size = item.kind === 'couple' ? 11 : isTableKind ? Math.min(16, Math.max(10, w / 3)) : 12;
    // The door strip is too thin to hold its name: write it just inside the room.
    const ty = item.kind === 'entrance' ? -h / 2 - 10 : 0;
    // Keep text upright whatever the rotation.
    g.push(
      `<text x="0" y="${ty}" transform="rotate(${-item.rotation})" text-anchor="middle" dominant-baseline="central" font-family="Helvetica, Arial" font-size="${size}" font-weight="700" fill="#52525B">${escapeHtml(text)}</text>`,
    );
    parts.push(`<g transform="translate(${item.x * S} ${item.y * S}) rotate(${item.rotation})">${g.join('')}</g>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${W + 8} ${H + 8}" width="100%">
    <rect x="0" y="0" width="${W}" height="${H}" fill="#FFFFFF" stroke="#71717A" stroke-width="2"/>
    ${parts.join('\n')}
  </svg>`;
}

export function seatingHtml(room: Room, items: SeatingItem[], guests: Guest[], coupleTitle: string): string {
  const byId = new Map(guests.map((g) => [g.id, g]));
  const numbers = tableNumbers(items);
  const tables = items.filter((i) => i.kind === 'round' || i.kind === 'rect' || i.kind === 'couple');
  const coupleFirst = [...tables].sort((a, b) => (a.kind === 'couple' ? -1 : 0) - (b.kind === 'couple' ? -1 : 0));

  const lists = coupleFirst
    .map((table) => {
      const people = table.guestIds
        .map((id) => byId.get(id))
        .filter((g): g is Guest => !!g)
        .map((g) => `<li>${escapeHtml(g.name)}${g.plusOne ? ' <em>+1</em>' : ''}</li>`)
        .join('');
      return `<div class="table">
        <h3>${escapeHtml(itemTitle(table, numbers))} <span>${seatedHeads(table, byId)}/${table.seats}</span></h3>
        <ul>${people || `<li class="empty">${escapeHtml(t('seating.export.noGuests'))}</li>`}</ul>
      </div>`;
    })
    .join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
  <style>
    body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #2E2429; margin: 28px; }
    h1 { font-size: 22px; margin: 0 0 4px; }
    .sub { color: #8B7C82; font-size: 12px; margin-bottom: 16px; }
    .plan { border-radius: 8px; page-break-after: always; }
    .tables { columns: 3; column-gap: 18px; }
    .table { break-inside: avoid; margin-bottom: 14px; }
    h3 { font-size: 13px; margin: 0 0 4px; border-bottom: 1px solid #E6A9B4; padding-bottom: 3px; }
    h3 span { color: #8B7C82; font-weight: 400; float: right; }
    ul { margin: 0; padding-left: 16px; font-size: 11px; line-height: 1.5; }
    li.empty { color: #B9AAB0; list-style: none; margin-left: -16px; }
    em { color: #C77E8D; font-style: normal; }
  </style></head><body>
    <h1>${escapeHtml(t('seating.export.title'))} · ${escapeHtml(coupleTitle)}</h1>
    <div class="sub">${escapeHtml(t('seating.export.roomSize', { width: room.width, length: room.length }))}</div>
    <div class="plan">${planSvg(room, items, byId)}</div>
    <h1>${escapeHtml(t('seating.export.byTable'))}</h1>
    <div class="sub">&nbsp;</div>
    <div class="tables">${lists}</div>
  </body></html>`;
}

export async function shareSeatingPdf(room: Room, items: SeatingItem[], guests: Guest[], coupleTitle: string) {
  const { uri } = await Print.printToFileAsync({ html: seatingHtml(room, items, guests, coupleTitle) });
  const file = new File(Paths.cache, `seating-chart-${Date.now()}.pdf`);
  new File(uri).move(file);
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: t('seating.export.title'),
  });
}

export async function printSeating(room: Room, items: SeatingItem[], guests: Guest[], coupleTitle: string) {
  await Print.printAsync({ html: seatingHtml(room, items, guests, coupleTitle) });
}

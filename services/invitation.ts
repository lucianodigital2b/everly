import i18n from 'i18next';
import { VIBE_COLORS, vibeOption } from '../data/weddingVibe';
import { usePlannerStore } from '../zustand/planner';
import {
  buildInvitationDetails,
  useInvitationStore,
} from '../zustand/invitation';
import { invitationApi, type InvitationBody } from './api';

let lastKey: string | null = null;
let lastUrl: string | null = null;

function footerText(vibe: { style: string | null; season: string | null }): string | null {
  const style = vibeOption('style', vibe.style)?.label;
  const season = vibeOption('season', vibe.season)?.label;

  if (style && season) return `${style} · ${season}`;

  return style ?? season ?? null;
}

function buildBody(): InvitationBody {
  const state = usePlannerStore.getState();
  const invitation = useInvitationStore.getState();
  const partnerA = state.partnerA.trim();
  const partnerB = state.partnerB.trim();

  return {
    partner_a: partnerA,
    partner_b: partnerB,
    wedding_date: state.weddingDate,
    date_estimated: state.dateEstimated,
    color_hex: VIBE_COLORS.find((c) => c.id === state.vibe.color)?.hex ?? null,
    footer: footerText(state.vibe),
    // The invitation page has only en/pt copy for now: Spanish invites go out in English.
    locale: i18n.language?.startsWith('pt') ? 'pt' : 'en',
    theme: invitation.theme,
    details: buildInvitationDetails(invitation),
  };
}

async function upsertInvitation(force: boolean): Promise<string | null> {
  const body = buildBody();
  const key = JSON.stringify(body);

  if (!force && key === lastKey && lastUrl) return lastUrl;

  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error('Invitation link timeout')), 6000);
  });

  try {
    const response = await Promise.race([invitationApi.upsert(body), timeout]);
    clearTimeout(timeoutId);

    lastKey = key;
    lastUrl = response.url;

    return response.url;
  } catch (error) {
    clearTimeout(timeoutId);

    if (__DEV__) console.warn('Failed to get invitation link', error);

    return null;
  }
}

export async function getInvitationLink(): Promise<string | null> {
  const state = usePlannerStore.getState();

  if (!state.partnerA.trim() || !state.partnerB.trim()) return null;

  return upsertInvitation(false);
}

export async function saveInvitation(): Promise<string | null> {
  const state = usePlannerStore.getState();

  if (!state.partnerA.trim() || !state.partnerB.trim()) return null;

  return upsertInvitation(true);
}

export function invalidateInvitationLink(): void {
  lastKey = null;
  lastUrl = null;
}

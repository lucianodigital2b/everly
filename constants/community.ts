import type { AppLanguage } from '../i18n';

// Free WhatsApp community, offered in the onboarding wizard and in Settings. One invite link
// per app language (chat.whatsapp.com/...). A language with no link skips the
// step, so the screen stays hidden until a link is filled in here.
export const WHATSAPP_COMMUNITY: Partial<Record<AppLanguage, string>> = {
  pt: 'https://chat.whatsapp.com/CGVfhWfnToJ3x7QzFgQc3X', // "Everly BR - 001"
  en: '',
  es: '',
};

export function communityLinkFor(language: AppLanguage): string | null {
  const url = WHATSAPP_COMMUNITY[language]?.trim();
  return url ? url : null;
}

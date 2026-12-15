export type PaywallTestimonial = {
  quote: string;
  name: string;
  detail?: string;
};

// Only real testimonials with the person's permission may go here.
export const PAYWALL_TESTIMONIALS: Record<'pt' | 'en', PaywallTestimonial[]> = {
  pt: [],
  en: [],
};

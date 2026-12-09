import PostHog from 'posthog-react-native';

// Everly project (804452, org "Everly"), apart from DailyHair since 09/12/2026.
export const POSTHOG_API_KEY = "phc_m5gezV6FPN7YKHKqGjLd6MG5GCjdBxNjFH4eShwQFS5z";

export const posthog = new PostHog(POSTHOG_API_KEY, {
  host: 'https://us.i.posthog.com',
  // Crashes and unhandled promise rejections land in PostHog Error Tracking.
  // The project's "exception autocapture" setting can switch this off remotely.
  errorTracking: {
    autocapture: { uncaughtExceptions: true, unhandledRejections: true },
  },
});

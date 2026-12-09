import PostHog from 'posthog-react-native';

// TODO: Everly's own PostHog project key.
export const POSTHOG_API_KEY = "phc_JqPDRS6CSbUKx1UCw2ov870xYvU6R4ySMJGfWVDm3zt";

export const posthog = new PostHog(POSTHOG_API_KEY, {
  host: 'https://us.i.posthog.com',
  // Crashes and unhandled promise rejections land in PostHog Error Tracking.
  // The project's "exception autocapture" setting can switch this off remotely.
  errorTracking: {
    autocapture: { uncaughtExceptions: true, unhandledRejections: true },
  },
});

import * as Sentry from "@sentry/astro"

Sentry.init({
  // Needs the PUBLIC_ prefix to reach the browser; without a DSN nothing is sent
  dsn: import.meta.env.PUBLIC_SENTRY_DSN,
  enabled: import.meta.env.PROD,

  // Performance Monitoring
  tracesSampleRate: 1.0, // Adjust this value in production
  
  // Session Replay
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,
  
  integrations: [
    Sentry.replayIntegration(),
  ],
})

"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";

/**
 * Only the page path goes to Vercel Analytics: query strings (statement date
 * ranges, category filters) and fragments are dropped before anything is sent.
 */
export function withoutQuery(event: BeforeSendEvent): BeforeSendEvent {
  return { ...event, url: event.url.split(/[?#]/)[0] };
}

export function PageAnalytics() {
  return <Analytics beforeSend={withoutQuery} />;
}

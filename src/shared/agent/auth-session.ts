/** Fixed lifetime of a parent login; status checks never extend it. */
export const PARENT_SESSION_MAX_MS = 8 * 60 * 60 * 1000;
/** Conservative fallback while a previous server without a TTL is still running. */
export const LEGACY_PARENT_SESSION_MS = 5 * 60 * 1000;

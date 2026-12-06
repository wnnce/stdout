/**
 * Sent on every request to GitHub, whose API refuses requests without a User-Agent (403). Bun's
 * fetch adds one by itself; the Workers runtime does not.
 */
export const USER_AGENT = "stdout-studio";

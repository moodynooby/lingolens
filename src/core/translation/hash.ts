export async function hashText(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Cache identity for one translated string.
 *
 * `SchedulerWithCache` does not include the engine in its cache interface, so
 * engine, direction, and a content hash must all be part of the stored key.
 */
export function makeCacheKey(engine: string, from: string, to: string, hash: string): string {
  return `${engine}|${from}|${to}|${hash}`;
}

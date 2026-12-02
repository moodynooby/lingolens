declare module 'virtual:locales' {
  /** Locale code -> flattened `dotted.key` -> translated string. Built by scripts/vite-plugin-locales.mjs. */
  const messages: Record<string, Record<string, string>>;
  export default messages;
}

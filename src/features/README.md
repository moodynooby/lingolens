# Features

Feature modules own browser- and DOM-facing behavior. Planned modules:

- `page-translation/` — DOM walking, batching, restore, mutation observer
- `selection-translation/` — selection detection and shadow-root popover
- `site-rules/` — never/always translate matching

Keep domain logic in `src/core/` and shared UI in `src/ui/`.

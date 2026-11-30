export const MAX_SELECTION_LENGTH = 1500;

export interface AnchorRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PopoverPosition {
  left: number;
  top: number;
  placement: 'above' | 'below';
}

/** Collapse page whitespace so line breaks do not reach the provider. */
export function normalizeSelectionText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function isValidSelection(text: string): boolean {
  if (text.length < 2 || text.length > MAX_SELECTION_LENGTH) return false;
  if (!/\p{L}/u.test(text)) return false;
  if (/^https?:\/\/\S+$/i.test(text)) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return false;
  return true;
}

export function getSelectionText(selection: Selection | null): string {
  return normalizeSelectionText(selection?.toString() ?? '');
}

export function getSelectionRect(selection: Selection | null): AnchorRect | null {
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;

  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  if (rect.width > 0 || rect.height > 0) {
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  }

  const first = range.getClientRects()[0];
  return first
    ? { left: first.left, top: first.top, width: first.width, height: first.height }
    : null;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  return target.isContentEditable;
}

export function isExtensionUi(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('[data-ll-ui]'));
}

export function computePopoverPosition(
  anchor: AnchorRect,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  gap = 8,
  margin = 8,
): PopoverPosition {
  const maxLeft = Math.max(margin, viewport.width - size.width - margin);
  const left = Math.min(Math.max(anchor.left, margin), maxLeft);

  const belowTop = anchor.top + anchor.height + gap;
  const aboveTop = anchor.top - size.height - gap;

  const fitsBelow = belowTop + size.height <= viewport.height - margin;
  const placement: 'above' | 'below' = fitsBelow ? 'below' : 'above';
  const top = placement === 'below' ? belowTop : Math.max(margin, aboveTop);

  return { left, top, placement };
}

import { createNodesFilter } from 'domtranslator/utils/nodes';

/**
 * Elements whose text must never be translated.
 *
 * Form controls are excluded as well: rewriting an input's text would alter
 * the user's data, and their labels are covered by the attribute list below.
 */
export const ignoredSelectors = [
  'script',
  'style',
  'noscript',
  'template',
  'code',
  'pre',
  'kbd',
  'samp',
  'textarea',
  'input',
  'select',
  'option',
  'svg',
  'math',
  'canvas',
  'iframe',
  'object',
  'embed',
  'video',
  'audio',
  '[contenteditable="true"]',
  '[translate="no"]',
  '.notranslate',
  '[data-ll-ui]',
  '#lingolens-selection-popover',
];

/** Attributes that carry user-visible text. Never include `value`. */
export const translatedAttributes = ['title', 'alt', 'placeholder', 'aria-label', 'label'];

const URL_PATTERN = /^https?:\/\/\S+$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LETTER_PATTERN = /\p{L}/u;

/**
 * Cheap heuristic for text nodes that are worth a provider call.
 *
 * Numbers, punctuation, URLs, and e-mail addresses are left untouched:
 * translating them wastes quota and often corrupts copyable data.
 */
export function shouldTranslateText(raw: string): boolean {
  const text = raw.trim();
  if (text.length < 2) return false;
  if (!LETTER_PATTERN.test(text)) return false;
  if (URL_PATTERN.test(text)) return false;
  if (EMAIL_PATTERN.test(text)) return false;
  return true;
}

/** Build the node filter shared by the controller and its tests. */
export function createPageFilter(): (node: Node) => boolean {
  const base = createNodesFilter({
    ignoredSelectors,
    attributesList: translatedAttributes,
  });

  return (node) => {
    if (!base(node)) return false;
    if (node.nodeType === Node.TEXT_NODE) {
      return shouldTranslateText(node.nodeValue ?? '');
    }
    return true;
  };
}

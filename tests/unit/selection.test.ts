// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import {
  computePopoverPosition,
  isEditableTarget,
  isExtensionUi,
  isValidSelection,
  MAX_SELECTION_LENGTH,
  normalizeSelectionText,
} from '@/features/selection-translation/selection';

describe('normalizeSelectionText', () => {
  it('collapses runs of whitespace and trims the edges', () => {
    expect(normalizeSelectionText('  Hello\n\tworld  again ')).toBe('Hello world again');
  });

  it('returns an empty string for whitespace-only input', () => {
    expect(normalizeSelectionText(' \n\t ')).toBe('');
  });
});

describe('isValidSelection', () => {
  it('accepts short sentences and CJK text', () => {
    expect(isValidSelection('Hello there')).toBe(true);
    expect(isValidSelection('你好世界')).toBe(true);
  });

  it('rejects empty and one-character selections', () => {
    expect(isValidSelection('')).toBe(false);
    expect(isValidSelection('a')).toBe(false);
  });

  it('rejects selections above the length limit', () => {
    expect(isValidSelection('a'.repeat(MAX_SELECTION_LENGTH))).toBe(true);
    expect(isValidSelection('a'.repeat(MAX_SELECTION_LENGTH + 1))).toBe(false);
  });

  it('rejects text without letters', () => {
    expect(isValidSelection('12345')).toBe(false);
    expect(isValidSelection('!!! ???')).toBe(false);
  });

  it('rejects plain URLs and email addresses', () => {
    expect(isValidSelection('https://example.com/page')).toBe(false);
    expect(isValidSelection('someone@example.com')).toBe(false);
  });
});

describe('computePopoverPosition', () => {
  const size = { width: 360, height: 180 };
  const viewport = { width: 800, height: 600 };

  it('places the popover below an anchor with room', () => {
    expect(
      computePopoverPosition({ left: 100, top: 100, width: 60, height: 20 }, size, viewport),
    ).toEqual({
      left: 100,
      top: 128,
      placement: 'below',
    });
  });

  it('clamps the left edge to the margin', () => {
    const position = computePopoverPosition(
      { left: 2, top: 100, width: 20, height: 20 },
      size,
      viewport,
    );
    expect(position.left).toBe(8);
  });

  it('clamps the right edge inside the viewport', () => {
    const position = computePopoverPosition(
      { left: 780, top: 100, width: 20, height: 20 },
      size,
      viewport,
    );
    expect(position.left).toBe(viewport.width - size.width - 8);
  });

  it('flips above when there is no room below', () => {
    const position = computePopoverPosition(
      { left: 100, top: 500, width: 60, height: 20 },
      size,
      viewport,
    );
    expect(position.placement).toBe('above');
    expect(position.top).toBe(312);
  });

  it('never returns a negative top', () => {
    const position = computePopoverPosition({ left: 100, top: 10, width: 60, height: 20 }, size, {
      width: 800,
      height: 100,
    });
    expect(position.placement).toBe('above');
    expect(position.top).toBe(8);
  });
});

describe('isEditableTarget', () => {
  it('accepts form fields and contenteditable elements', () => {
    expect(isEditableTarget(document.createElement('input'))).toBe(true);
    expect(isEditableTarget(document.createElement('textarea'))).toBe(true);
    expect(isEditableTarget(document.createElement('select'))).toBe(true);

    const editable = document.createElement('div');
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    expect(isEditableTarget(editable)).toBe(true);
  });

  it('rejects ordinary elements and null', () => {
    expect(isEditableTarget(document.createElement('p'))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});

describe('isExtensionUi', () => {
  it('detects descendants of extension UI hosts', () => {
    const host = document.createElement('div');
    host.setAttribute('data-ll-ui', '');
    const child = document.createElement('span');
    host.append(child);

    expect(isExtensionUi(host)).toBe(true);
    expect(isExtensionUi(child)).toBe(true);
  });

  it('rejects page elements', () => {
    expect(isExtensionUi(document.createElement('div'))).toBe(false);
    expect(isExtensionUi(null)).toBe(false);
  });
});

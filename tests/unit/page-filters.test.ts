// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { createPageFilter, shouldTranslateText } from '@/features/page-translation/filters';

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('shouldTranslateText', () => {
  it('accepts sentences, CJK, and mixed text', () => {
    expect(shouldTranslateText('Hello world')).toBe(true);
    expect(shouldTranslateText('你好世界')).toBe(true);
    expect(shouldTranslateText('Hello 世界')).toBe(true);
    expect(shouldTranslateText('  Bonjour  ')).toBe(true);
  });

  it('rejects text without words', () => {
    expect(shouldTranslateText('')).toBe(false);
    expect(shouldTranslateText('   ')).toBe(false);
    expect(shouldTranslateText('a')).toBe(false);
    expect(shouldTranslateText('12345')).toBe(false);
    expect(shouldTranslateText('?!...')).toBe(false);
  });

  it('rejects URLs and e-mail addresses', () => {
    expect(shouldTranslateText('https://example.com/page')).toBe(false);
    expect(shouldTranslateText('mail@example.com')).toBe(false);
  });
});

describe('createPageFilter', () => {
  function textNode(selector: string): Node {
    const element = document.querySelector(selector);
    if (!element?.firstChild) throw new Error(`Missing text node for ${selector}`);
    return element.firstChild;
  }

  it('translates normal paragraphs', () => {
    document.body.innerHTML = '<article><p id="normal">Normal paragraph</p></article>';
    expect(createPageFilter()(textNode('#normal'))).toBe(true);
  });

  it('skips scripts, styles, code, pre, and form controls', () => {
    document.body.innerHTML = [
      '<article>',
      '<script id="script">alert(1)</script>',
      '<style id="style">.x { color: red }</style>',
      '<code id="code">const x = 1</code>',
      '<pre id="pre">preformatted</pre>',
      '<textarea id="textarea">user input</textarea>',
      '<div contenteditable="true" id="editable">editable</div>',
      '<p data-ll-ui id="ui">UI text</p>',
      '<p translate="no" id="no">Brand name</p>',
      '<p class="notranslate" id="class-no">Brand name</p>',
      '<p id="normal">Translate me</p>',
      '</article>',
    ].join('');

    const filter = createPageFilter();
    for (const selector of [
      '#script',
      '#style',
      '#code',
      '#pre',
      '#textarea',
      '#editable',
      '#ui',
      '#no',
      '#class-no',
    ]) {
      expect(filter(textNode(selector)), selector).toBe(false);
    }
    expect(filter(textNode('#normal'))).toBe(true);
  });

  it('translates safe attributes and ignores the rest', () => {
    document.body.innerHTML = '<img id="image" alt="A cat" title="A cat photo" src="cat.png">';
    const image = document.querySelector('#image');
    if (!image) throw new Error('Missing fixture image');

    const filter = createPageFilter();
    expect(filter(image.getAttributeNode('alt') as Attr)).toBe(true);
    expect(filter(image.getAttributeNode('title') as Attr)).toBe(true);
    expect(filter(image.getAttributeNode('src') as Attr)).toBe(false);
  });
});

import { mount, unmount } from 'svelte';
import { get, type Readable, writable } from 'svelte/store';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import {
  createShadowRootUi,
  type ShadowRootContentScriptUi,
} from 'wxt/utils/content-script-ui/shadow-root';
import { getLocaleDirection, getResolvedLocale, t } from '@/core/i18n';
import type {
  SelectionTranslateResponse,
  TranslationBatchRequest,
  TranslationBatchResponse,
} from '@/core/messaging/contracts';
import type { Settings, ThemePreference } from '@/core/settings/schema';
import { TranslationError, toErrorPayload } from '@/core/translation/errors';
import { applyTheme } from '@/ui/theme/apply-theme';
import Popover from './Popover.svelte';
import {
  type AnchorRect,
  computePopoverPosition,
  getSelectionRect,
  getSelectionText,
  isEditableTarget,
  isExtensionUi,
  isValidSelection,
  MAX_SELECTION_LENGTH,
  normalizeSelectionText,
} from './selection';

export interface PopoverState {
  visible: boolean;
  original: string;
  translation: string;
  loading: boolean;
  error: string;
  left: number;
  top: number;
  placement: 'above' | 'below';
  copied: boolean;
}

export type SelectionTranslationSettings = Pick<
  Settings,
  'sourceLanguage' | 'targetLanguage' | 'engine' | 'selectionTranslation' | 'theme'
>;

export interface SelectionTranslationControllerOptions {
  getSettings: () => Promise<SelectionTranslationSettings>;
  sendBatch: (request: TranslationBatchRequest) => Promise<TranslationBatchResponse>;
  /** Optional: abort background work for a superseded or dismissed request. */
  sendCancel?: (context: string) => Promise<unknown>;
}

const POPOVER_SIZE = { width: 360, height: 180 };
const POPOVER_Z_INDEX = 2147483000;
const SELECTION_DEBOUNCE_MS = 120;
const COPY_FEEDBACK_MS = 1200;
const SELECTION_KEYS = new Set([
  'Shift',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
]);

function initialState(): PopoverState {
  return {
    visible: false,
    original: '',
    translation: '',
    loading: false,
    error: '',
    left: 0,
    top: 0,
    placement: 'below',
    copied: false,
  };
}

function createContextId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function abortedResponse(): SelectionTranslateResponse {
  return { ok: false, error: { code: 'aborted', message: 'Superseded.' } };
}

/**
 * Owns the selection popover and its automatic triggers.
 *
 * The controller is framework-free apart from mounting the Svelte component.
 * Translation always goes through `sendBatch` so tests can inject a fake and
 * the content script never contacts a provider directly.
 */
export class SelectionTranslationController {
  private readonly getSettings: SelectionTranslationControllerOptions['getSettings'];
  private readonly sendBatch: SelectionTranslationControllerOptions['sendBatch'];
  private readonly sendCancel: SelectionTranslationControllerOptions['sendCancel'];
  private readonly state = writable<PopoverState>(initialState());

  private ctx: ContentScriptContext | null = null;
  private ui: ShadowRootContentScriptUi<Record<string, unknown>> | null = null;
  private uiPromise: Promise<void> | null = null;
  private theme: ThemePreference = 'system';
  private currentRequest: string | null = null;
  private last: { text: string; anchor: AnchorRect | null } | null = null;
  private selectionTimer: ReturnType<typeof setTimeout> | null = null;
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: SelectionTranslationControllerOptions) {
    this.getSettings = options.getSettings;
    this.sendBatch = options.sendBatch;
    this.sendCancel = options.sendCancel;
  }

  /** Register automatic triggers. Safe to call once per content script. */
  init(ctx: ContentScriptContext): void {
    if (this.ctx) return;
    this.ctx = ctx;

    ctx.addEventListener(document, 'mousedown', this.handleMouseDown, { capture: true });
    ctx.addEventListener(document, 'mouseup', this.handleMouseUp, { capture: true });
    ctx.addEventListener(document, 'keyup', this.handleKeyUp, { capture: true });
    ctx.addEventListener(document, 'keydown', this.handleKeyDown, { capture: true });
    ctx.addEventListener(document, 'selectionchange', this.handleSelectionChange, {
      capture: true,
    });
    ctx.addEventListener(window, 'scroll', this.handleScroll, { capture: true });
    ctx.onInvalidated(() => this.destroy());
  }

  async showAt(anchor: AnchorRect | null, text?: string): Promise<SelectionTranslateResponse> {
    const selection = window.getSelection();
    const raw = text && text.length > 0 ? text : getSelectionText(selection);
    const selected = normalizeSelectionText(raw);
    const rect = anchor ?? getSelectionRect(selection);
    this.last = { text: selected, anchor: rect };

    if (!selected) return this.showLocalError(t('selection.empty'), rect);
    if (selected.length > MAX_SELECTION_LENGTH) {
      return this.showLocalError(t('selection.tooLong'), rect);
    }
    if (!isValidSelection(selected)) return this.showLocalError(t('selection.empty'), rect);

    let settings: SelectionTranslationSettings;
    try {
      settings = await this.getSettings();
    } catch (error) {
      return { ok: false, error: toErrorPayload(error) };
    }

    this.theme = settings.theme;
    try {
      await this.ensureUi();
    } catch (error) {
      return { ok: false, error: toErrorPayload(error) };
    }

    this.applyTheme();
    const position = computePopoverPosition(
      rect ?? { left: window.innerWidth / 2, top: window.innerHeight / 2, width: 0, height: 0 },
      POPOVER_SIZE,
      { width: window.innerWidth, height: window.innerHeight },
    );

    this.cancelCurrent();
    this.setState({
      visible: true,
      original: selected,
      translation: '',
      loading: true,
      error: '',
      copied: false,
      ...position,
    });

    const context = `selection:${createContextId()}`;
    this.currentRequest = context;

    try {
      const response = await this.sendBatch({
        texts: [selected],
        from: settings.sourceLanguage,
        to: settings.targetLanguage,
        engine: settings.engine,
        context,
      });

      if (this.currentRequest !== context) return abortedResponse();

      if (!response.ok) {
        this.setState({ loading: false, error: response.error.message });
        return response;
      }

      const translation = response.texts[0] ?? '';
      if (!translation) {
        const message = t('selection.error');
        this.setState({ loading: false, error: message });
        return { ok: false, error: { code: 'invalid_response', message } };
      }

      this.setState({ loading: false, translation });
      return {
        ok: true,
        original: selected,
        translation,
        ...(response.detectedSourceLanguage !== undefined
          ? { detectedSourceLanguage: response.detectedSourceLanguage }
          : {}),
      };
    } catch (error) {
      const payload = toErrorPayload(error);
      if (this.currentRequest === context) {
        this.setState({ loading: false, error: payload.message });
      }
      return { ok: false, error: payload };
    }
  }

  hide(): void {
    this.cancelCurrent();
    this.state.update((current) => (current.visible ? { ...current, visible: false } : current));
  }

  getState(): PopoverState {
    return get(this.state);
  }

  destroy(): void {
    this.clearSelectionTimer();
    this.clearCopiedTimer();
    this.cancelCurrent();
    this.hide();
    this.ui?.remove();
    this.ui = null;
    this.uiPromise = null;
    this.ctx = null;
  }

  private readonly handleMouseDown = (event: MouseEvent): void => {
    if (isExtensionUi(event.target)) return;
    this.hide();
  };

  private readonly handleMouseUp = (event: MouseEvent): void => {
    if (event.button !== 0) return;
    if (isEditableTarget(event.target) || isExtensionUi(event.target)) return;
    this.scheduleSelectionCheck();
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    if (!SELECTION_KEYS.has(event.key)) return;
    if (isEditableTarget(event.target) || isExtensionUi(event.target)) return;
    this.scheduleSelectionCheck();
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') this.hide();
  };

  private readonly handleSelectionChange = (): void => {
    this.clearSelectionTimer();
    this.selectionTimer = setTimeout(() => {
      this.selectionTimer = null;
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed) this.hide();
    }, SELECTION_DEBOUNCE_MS);
  };

  private readonly handleScroll = (event: Event): void => {
    if (isExtensionUi(event.target)) return;
    this.hide();
  };

  private scheduleSelectionCheck(): void {
    this.clearSelectionTimer();
    this.selectionTimer = setTimeout(() => {
      this.selectionTimer = null;
      void this.showForCurrentSelection();
    }, 0);
  }

  private async showForCurrentSelection(): Promise<void> {
    const selection = window.getSelection();
    const text = getSelectionText(selection);
    if (!text) return;
    if (text.length <= MAX_SELECTION_LENGTH && !isValidSelection(text)) return;

    let settings: SelectionTranslationSettings;
    try {
      settings = await this.getSettings();
    } catch {
      return;
    }
    if (!settings.selectionTranslation) return;

    await this.showAt(getSelectionRect(selection), text);
  }

  private async showLocalError(
    message: string,
    anchor: AnchorRect | null,
  ): Promise<SelectionTranslateResponse> {
    try {
      await this.ensureUi();
    } catch {
      return { ok: false, error: { code: 'invalid_response', message } };
    }

    this.applyTheme();
    const position = computePopoverPosition(
      anchor ?? { left: window.innerWidth / 2, top: window.innerHeight / 2, width: 0, height: 0 },
      POPOVER_SIZE,
      { width: window.innerWidth, height: window.innerHeight },
    );

    this.setState({
      visible: true,
      original: '',
      translation: '',
      loading: false,
      error: message,
      copied: false,
      ...position,
    });

    return { ok: false, error: { code: 'invalid_response', message } };
  }

  private ensureUi(): Promise<void> {
    if (this.ui) return Promise.resolve();
    if (this.uiPromise) return this.uiPromise;

    const ctx = this.ctx;
    if (!ctx) {
      return Promise.reject(new TranslationError('invalid_response', t('selection.error')));
    }

    this.uiPromise = this.createUi(ctx)
      .then((ui) => {
        this.ui = ui;
        this.applyTheme();
      })
      .finally(() => {
        this.uiPromise = null;
      });

    return this.uiPromise;
  }

  private async createUi(
    ctx: ContentScriptContext,
  ): Promise<ShadowRootContentScriptUi<Record<string, unknown>>> {
    const ui = await createShadowRootUi<Record<string, unknown>>(ctx, {
      name: 'lingolens-selection-popover',
      position: 'overlay',
      anchor: () => document.body ?? document.documentElement,
      zIndex: POPOVER_Z_INDEX,
      isolateEvents: ['keydown', 'keyup', 'keypress'],
      onMount: (container, _shadow, host) => {
        host.setAttribute('data-ll-ui', '');
        host.style.pointerEvents = 'none';
        const app = mount(Popover, {
          target: container,
          props: {
            state: this.state as Readable<PopoverState>,
            onClose: () => this.hide(),
            onCopy: () => void this.copy(),
            onRetry: () => void this.retry(),
          },
        });
        return app as unknown as Record<string, unknown>;
      },
      onRemove: (app) => {
        if (app) void unmount(app as never);
      },
    });

    ui.mount();
    return ui;
  }

  private applyTheme(): void {
    if (!this.ui) return;
    applyTheme(this.theme, this.ui.shadowHost);
    applyTheme(this.theme, this.ui.uiContainer);
    this.ui.uiContainer.style.colorScheme = this.theme === 'system' ? 'light dark' : this.theme;
    const direction = getLocaleDirection(getResolvedLocale());
    this.ui.shadowHost.dir = direction;
    this.ui.uiContainer.dir = direction;
  }

  private async copy(): Promise<void> {
    const translation = get(this.state).translation;
    if (!translation) return;

    try {
      await navigator.clipboard.writeText(translation);
    } catch {
      this.setState({ error: t('selection.copyError') });
      return;
    }

    this.clearCopiedTimer();
    this.setState({ copied: true });
    this.copiedTimer = setTimeout(() => {
      this.copiedTimer = null;
      this.setState({ copied: false });
    }, COPY_FEEDBACK_MS);
  }

  private async retry(): Promise<void> {
    const last = this.last;
    if (!last) return;
    await this.showAt(last.anchor, last.text);
  }

  private setState(patch: Partial<PopoverState>): void {
    this.state.update((current) => ({ ...current, ...patch }));
  }

  private cancelCurrent(): void {
    const context = this.currentRequest;
    this.currentRequest = null;
    if (!context || !this.sendCancel) return;
    void this.sendCancel(context).catch(() => undefined);
  }

  private clearSelectionTimer(): void {
    if (this.selectionTimer === null) return;
    clearTimeout(this.selectionTimer);
    this.selectionTimer = null;
  }

  private clearCopiedTimer(): void {
    if (this.copiedTimer === null) return;
    clearTimeout(this.copiedTimer);
    this.copiedTimer = null;
  }
}

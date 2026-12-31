export const PIANO_STAGE_SELECTOR = '[data-piano-stage="true"]';

export const MODAL_SELECTOR = [
  '[role="dialog"]',
  '[aria-modal="true"]',
  'dialog[open]',
  '[data-modal-open="true"]',
].join(', ');

export const OPEN_MENU_SELECTOR = ['[data-menu-open="true"]', '[role="listbox"]'].join(', ');

const TEXT_INPUT_TYPES: ReadonlySet<string> = new Set([
  'text',
  'search',
  'email',
  'url',
  'password',
  'tel',
  'number',
]);

const INTERACTIVE_CONTROL_SELECTOR = [
  'button',
  'select',
  'input[type="range"]',
  'input[type="checkbox"]',
  'input[type="radio"]',
  '[role="tab"]',
  '[role="switch"]',
  '[role="slider"]',
  '[role="button"]',
].join(', ');

export type InputModality = 'pointer' | 'keyboard';
export type QwertyBlockReason = 'modal' | 'menu' | 'text-input' | null;

export interface QwertyBlockState {
  readonly blocked: boolean;
  readonly reason: QwertyBlockReason;
}

export type QwertyBlockListener = (state: QwertyBlockState) => void;

export interface StageFocusDocumentLike {
  readonly body: Node | null;
  readonly activeElement: EventTarget | null;
  querySelector(selector: string): object | null;
  addEventListener(type: string, listener: EventListener, capture?: boolean): void;
  removeEventListener(type: string, listener: EventListener, capture?: boolean): void;
}

export interface StageFocusWindowLike {
  addEventListener(type: string, listener: EventListener, capture?: boolean): void;
  removeEventListener(type: string, listener: EventListener, capture?: boolean): void;
}

export interface StageFocusGuardAttachOptions {
  onQwertyBlocked?: () => void;
  win?: StageFocusWindowLike;
  doc?: StageFocusDocumentLike;
}

function readStringProperty(value: object, key: string): string | null {
  const property: unknown = Reflect.get(value, key);
  return typeof property === 'string' ? property : null;
}

function callClosest(target: object, selector: string): Element | null {
  const closest: unknown = Reflect.get(target, 'closest');
  if (typeof closest !== 'function') {
    return null;
  }
  const match: unknown = Reflect.apply(closest, target, [selector]);
  return match && typeof match === 'object' ? (match as Element) : null;
}

export function isTextInputElement(target: EventTarget | null): boolean {
  if (target === null || typeof target !== 'object') {
    return false;
  }

  const tagName = readStringProperty(target, 'tagName')?.toUpperCase() ?? null;
  if (tagName === 'TEXTAREA') {
    return true;
  }
  if (tagName === 'INPUT') {
    const rawType = readStringProperty(target, 'type');
    const normalizedType = rawType ? rawType.trim().toLowerCase() : 'text';
    return TEXT_INPUT_TYPES.has(normalizedType);
  }
  if (Reflect.get(target, 'isContentEditable') === true) {
    return true;
  }
  const contentEditable = readStringProperty(target, 'contentEditable');
  if (contentEditable === 'true' || contentEditable === '') {
    return true;
  }
  const role = readStringProperty(target, 'role') ?? callClosest(target, '[role="textbox"]') !== null;
  if (role === 'textbox' || role === true) {
    return true;
  }

  return callClosest(target, '[contenteditable=""], [contenteditable="true"]') !== null;
}

export function isInteractiveControlElement(target: EventTarget | null): boolean {
  if (target === null || typeof target !== 'object') {
    return false;
  }

  const tagName = readStringProperty(target, 'tagName')?.toUpperCase() ?? null;
  if (tagName === 'BUTTON' || tagName === 'SELECT') {
    return true;
  }
  if (tagName === 'INPUT') {
    const rawType = readStringProperty(target, 'type');
    const normalizedType = rawType ? rawType.trim().toLowerCase() : 'text';
    if (
      normalizedType === 'range' ||
      normalizedType === 'checkbox' ||
      normalizedType === 'radio'
    ) {
      return true;
    }
  }

  const role = readStringProperty(target, 'role');
  if (
    role === 'tab' ||
    role === 'switch' ||
    role === 'slider' ||
    role === 'button'
  ) {
    return true;
  }

  return callClosest(target, INTERACTIVE_CONTROL_SELECTOR) !== null;
}

export function isQwertyBlockedContext(doc?: StageFocusDocumentLike): QwertyBlockState {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (!targetDoc) {
    return { blocked: false, reason: null };
  }

  if (targetDoc.querySelector(MODAL_SELECTOR) !== null) {
    return { blocked: true, reason: 'modal' };
  }
  if (targetDoc.querySelector(OPEN_MENU_SELECTOR) !== null) {
    return { blocked: true, reason: 'menu' };
  }
  if (isTextInputElement(targetDoc.activeElement)) {
    return { blocked: true, reason: 'text-input' };
  }

  return { blocked: false, reason: null };
}

export function returnFocusToStage(doc?: StageFocusDocumentLike): boolean {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (!targetDoc) {
    return false;
  }

  const stage = targetDoc.querySelector(PIANO_STAGE_SELECTOR);
  if (!stage) {
    return false;
  }
  const focusFn: unknown = Reflect.get(stage, 'focus');
  if (typeof focusFn !== 'function') {
    return false;
  }

  Reflect.apply(focusFn, stage, [{ preventScroll: true }]);
  return true;
}

export class StageFocusGuard {
  private lastModality: InputModality = 'pointer';
  private blockState: QwertyBlockState = { blocked: false, reason: null };
  private readonly listeners = new Set<QwertyBlockListener>();
  private attachedDoc: StageFocusDocumentLike | undefined;
  private onQwertyBlockedCallback: (() => void) | undefined;

  getModality(): InputModality {
    return this.lastModality;
  }

  getBlockState(): QwertyBlockState {
    return this.blockState;
  }

  subscribe(listener: QwertyBlockListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  refresh(doc?: StageFocusDocumentLike): void {
    this.recomputeBlockState(doc ?? this.attachedDoc);
  }

  attach(options: StageFocusGuardAttachOptions = {}): () => void {
    const targetWin: StageFocusWindowLike | undefined =
      options.win ?? (typeof window !== 'undefined' ? window : undefined);
    const targetDoc: StageFocusDocumentLike | undefined =
      options.doc ?? (typeof document !== 'undefined' ? document : undefined);

    if (!targetWin || !targetDoc) {
      return () => undefined;
    }

    this.attachedDoc = targetDoc;
    this.onQwertyBlockedCallback = options.onQwertyBlocked;
    this.recomputeBlockState(targetDoc);

    const handlePointerDown = (): void => {
      this.lastModality = 'pointer';
    };

    const handleKeyDownCapture: EventListener = (event: Event): void => {
      const key = readStringProperty(event, 'key');
      if (key === 'Tab') {
        this.lastModality = 'keyboard';
        return;
      }

      if (key === 'Escape') {
        const hasModal = targetDoc.querySelector(MODAL_SELECTOR) !== null;
        const hasOpenMenu = targetDoc.querySelector(OPEN_MENU_SELECTOR) !== null;
        if (!hasModal && !hasOpenMenu) {
          returnFocusToStage(targetDoc);
          this.recomputeBlockState(targetDoc);
        }
      }
    };

    const scheduleReturnToStage = (event: Event): void => {
      if (this.lastModality !== 'pointer') {
        return;
      }
      const target = event.target;
      if (!isInteractiveControlElement(target) || isTextInputElement(target)) {
        return;
      }
      if (target && typeof target === 'object') {
        if (callClosest(target, MODAL_SELECTOR) !== null) {
          return;
        }
        if (callClosest(target, OPEN_MENU_SELECTOR) !== null) {
          return;
        }
        const control = callClosest(target, '[aria-expanded]');
        if (control && control.getAttribute('aria-expanded') === 'true') {
          return;
        }
      }

      queueMicrotask(() => {
        if (
          targetDoc.querySelector(MODAL_SELECTOR) === null &&
          targetDoc.querySelector(OPEN_MENU_SELECTOR) === null
        ) {
          returnFocusToStage(targetDoc);
          this.recomputeBlockState(targetDoc);
        }
      });
    };

    const handleFocusChange = (): void => {
      this.recomputeBlockState(targetDoc);
    };

    targetDoc.addEventListener('pointerdown', handlePointerDown, true);
    targetWin.addEventListener('keydown', handleKeyDownCapture, true);
    targetDoc.addEventListener('click', scheduleReturnToStage, false);
    targetDoc.addEventListener('change', scheduleReturnToStage, false);
    targetDoc.addEventListener('focusin', handleFocusChange, true);
    targetDoc.addEventListener('focusout', handleFocusChange, true);

    let observer: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined' && targetDoc.body) {
      observer = new MutationObserver(() => {
        this.recomputeBlockState(targetDoc);
      });
      observer.observe(targetDoc.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['data-menu-open', 'aria-modal', 'open', 'role'],
      });
    }

    return () => {
      targetDoc.removeEventListener('pointerdown', handlePointerDown, true);
      targetWin.removeEventListener('keydown', handleKeyDownCapture, true);
      targetDoc.removeEventListener('click', scheduleReturnToStage, false);
      targetDoc.removeEventListener('change', scheduleReturnToStage, false);
      targetDoc.removeEventListener('focusin', handleFocusChange, true);
      targetDoc.removeEventListener('focusout', handleFocusChange, true);
      observer?.disconnect();
      if (this.attachedDoc === targetDoc) {
        this.attachedDoc = undefined;
      }
      this.onQwertyBlockedCallback = undefined;
    };
  }

  private recomputeBlockState(doc?: StageFocusDocumentLike): void {
    const prev = this.blockState;
    const next = isQwertyBlockedContext(doc);
    if (prev.blocked === next.blocked && prev.reason === next.reason) {
      return;
    }

    this.blockState = next;
    if (!prev.blocked && next.blocked) {
      this.onQwertyBlockedCallback?.();
    }
    for (const listener of this.listeners) {
      listener(next);
    }
  }
}

export const stageFocusGuard = new StageFocusGuard();

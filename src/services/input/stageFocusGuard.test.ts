import { describe, expect, it, vi } from 'vitest';
import {
  MODAL_SELECTOR,
  OPEN_MENU_SELECTOR,
  StageFocusGuard,
  type StageFocusDocumentLike,
  type StageFocusWindowLike,
  isInteractiveControlElement,
  isQwertyBlockedContext,
  isTextInputElement,
} from './stageFocusGuard';

class FakeControl extends EventTarget {
  readonly tagName: string;
  readonly type: string | undefined;
  readonly role: string | undefined;
  contentEditable: string | undefined;
  isContentEditable = false;
  private readonly attrs = new Map<string, string>();
  private readonly matchesMap: Record<string, Element | null>;

  constructor(
    tagName: string,
    options?: {
      type?: string;
      role?: string;
      attrs?: Record<string, string>;
      matches?: Record<string, Element | null>;
    },
  ) {
    super();
    this.tagName = tagName;
    this.type = options?.type;
    this.role = options?.role;
    this.matchesMap = options?.matches ?? {};
    if (options?.attrs) {
      for (const [key, value] of Object.entries(options.attrs)) {
        this.attrs.set(key, value);
      }
    }
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }

  closest(selector: string): Element | null {
    return this.matchesMap[selector] ?? null;
  }
}

function createTargetEvent(type: string, target: EventTarget): Event {
  const event = new Event(type);
  Object.defineProperty(event, 'target', { value: target, configurable: true });
  return event;
}

function createKeyEvent(key: string): Event {
  const event = new Event('keydown');
  Object.defineProperty(event, 'key', { value: key, configurable: true });
  return event;
}

function createFakeDocument(options?: {
  modalOpen?: boolean;
  menuOpen?: boolean;
  activeElement?: EventTarget | null;
}) {
  const stageFocus = vi.fn();
  const state = {
    modalOpen: options?.modalOpen ?? false,
    menuOpen: options?.menuOpen ?? false,
    activeElement: options?.activeElement ?? null,
  };
  const listeners = new Map<string, Set<EventListener>>();

  const doc: StageFocusDocumentLike & { dispatch(type: string, event: Event): void } = {
    body: null,
    get activeElement() {
      return state.activeElement;
    },
    querySelector(selector: string) {
      if (selector === '[data-piano-stage="true"]') {
        return { focus: stageFocus };
      }
      if (selector === MODAL_SELECTOR) {
        return state.modalOpen ? {} : null;
      }
      if (selector === OPEN_MENU_SELECTOR) {
        return state.menuOpen ? {} : null;
      }
      return null;
    },
    addEventListener(type: string, listener: EventListener) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
    },
    removeEventListener(type: string, listener: EventListener) {
      listeners.get(type)?.delete(listener);
    },
    dispatch(type: string, event: Event) {
      const set = listeners.get(type);
      if (!set) {
        return;
      }
      for (const listener of set) {
        listener(event);
      }
    },
  };

  return { doc, docControl: doc, state, stageFocus };
}

function createFakeWindow() {
  const listeners = new Map<string, Set<EventListener>>();
  const win: StageFocusWindowLike & { dispatch(type: string, event: Event): void } = {
    addEventListener(type: string, listener: EventListener) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
    },
    removeEventListener(type: string, listener: EventListener) {
      listeners.get(type)?.delete(listener);
    },
    dispatch(type: string, event: Event) {
      const set = listeners.get(type);
      if (!set) {
        return;
      }
      for (const listener of set) {
        listener(event);
      }
    },
  };
  return { win, winControl: win };
}

describe('stageFocusGuard helpers', () => {
  it('distinguishes text inputs from non-text interactive controls', () => {
    expect(isTextInputElement(new FakeControl('TEXTAREA'))).toBe(true);
    expect(isTextInputElement(new FakeControl('INPUT', { type: 'text' }))).toBe(true);
    expect(isTextInputElement(new FakeControl('INPUT', { type: 'search' }))).toBe(true);
    expect(isTextInputElement(new FakeControl('INPUT', { type: 'number' }))).toBe(true);
    expect(isTextInputElement(new FakeControl('INPUT', { type: 'range' }))).toBe(false);
    expect(isTextInputElement(new FakeControl('INPUT', { type: 'checkbox' }))).toBe(false);
    expect(isTextInputElement(new FakeControl('BUTTON'))).toBe(false);
    expect(isTextInputElement(new FakeControl('DIV'))).toBe(false);

    expect(isInteractiveControlElement(new FakeControl('BUTTON'))).toBe(true);
    expect(isInteractiveControlElement(new FakeControl('SELECT'))).toBe(true);
    expect(isInteractiveControlElement(new FakeControl('INPUT', { type: 'range' }))).toBe(true);
    expect(isInteractiveControlElement(new FakeControl('INPUT', { type: 'checkbox' }))).toBe(true);
    expect(isInteractiveControlElement(new FakeControl('INPUT', { type: 'text' }))).toBe(false);
    expect(isInteractiveControlElement(new FakeControl('DIV', { role: 'tab' }))).toBe(true);
  });

  it('reports modal, menu, and text-input block reasons in priority order', () => {
    const search = new FakeControl('INPUT', { type: 'search' });
    const modal = createFakeDocument({ modalOpen: true, menuOpen: true, activeElement: search });
    expect(isQwertyBlockedContext(modal.doc)).toEqual({ blocked: true, reason: 'modal' });

    const menu = createFakeDocument({ menuOpen: true, activeElement: search });
    expect(isQwertyBlockedContext(menu.doc)).toEqual({ blocked: true, reason: 'menu' });

    const text = createFakeDocument({ activeElement: search });
    expect(isQwertyBlockedContext(text.doc)).toEqual({ blocked: true, reason: 'text-input' });

    const free = createFakeDocument({ activeElement: new FakeControl('DIV') });
    expect(isQwertyBlockedContext(free.doc)).toEqual({ blocked: false, reason: null });
  });
});

describe('StageFocusGuard lifecycle', () => {
  it('returns focus to stage after pointer clicks on non-text controls but preserves Tab focus', async () => {
    const guard = new StageFocusGuard();
    const { doc, docControl, stageFocus } = createFakeDocument();
    const { win, winControl } = createFakeWindow();
    const detach = guard.attach({ win, doc });

    docControl.dispatch('pointerdown', createTargetEvent('pointerdown', new FakeControl('BUTTON')));
    docControl.dispatch('click', createTargetEvent('click', new FakeControl('BUTTON')));
    await Promise.resolve();
    expect(guard.getModality()).toBe('pointer');
    expect(stageFocus).toHaveBeenCalledTimes(1);

    winControl.dispatch('keydown', createKeyEvent('Tab'));
    docControl.dispatch('click', createTargetEvent('click', new FakeControl('BUTTON')));
    await Promise.resolve();
    expect(guard.getModality()).toBe('keyboard');
    expect(stageFocus).toHaveBeenCalledTimes(1);

    // Escape returns focus to stage when no modal or menu is open
    winControl.dispatch('keydown', createKeyEvent('Escape'));
    expect(stageFocus).toHaveBeenCalledTimes(2);

    detach();
  });

  it('calls onQwertyBlocked when transitioning into a blocked state', () => {
    const guard = new StageFocusGuard();
    const onQwertyBlocked = vi.fn();
    const listener = vi.fn();
    const { doc, docControl, state } = createFakeDocument();
    const { win } = createFakeWindow();

    guard.subscribe(listener);
    const detach = guard.attach({ win, doc, onQwertyBlocked });

    state.menuOpen = true;
    docControl.dispatch('focusin', new Event('focusin'));

    expect(onQwertyBlocked).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({ blocked: true, reason: 'menu' });

    state.menuOpen = false;
    docControl.dispatch('focusout', new Event('focusout'));
    expect(listener).toHaveBeenLastCalledWith({ blocked: false, reason: null });

    detach();
  });
});

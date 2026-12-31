import { Check, ChevronDown } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  isTextInputElement,
  returnFocusToStage,
  stageFocusGuard,
} from '../../../services/input/stageFocusGuard';

export interface DropdownSelectOption {
  readonly value: string;
  readonly label: string;
  readonly group?: string;
  readonly indicator?: string;
  readonly disabled?: boolean;
}

export interface DropdownFooterAction {
  readonly label: string;
  readonly onClick: () => void;
}

export interface DropdownSelectProps {
  id: string;
  value: string;
  options: readonly DropdownSelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  disabled?: boolean;
  title?: string;
  placeholder?: string;
  triggerClassName?: string;
  menuAlign?: 'left' | 'right';
  menuWidthClassName?: string;
  footerAction?: DropdownFooterAction;
  inModal?: boolean;
}

interface MenuPosition {
  top: number;
  left: number;
  minWidth: number;
  maxHeight: number;
}

const VIEWPORT_MARGIN = 8;
const MENU_OFFSET = 4;
const PREFERRED_MAX_HEIGHT = 280;

export function DropdownSelect({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  ariaLabelledBy,
  disabled = false,
  title,
  placeholder,
  triggerClassName = '',
  menuAlign = 'left',
  menuWidthClassName = 'min-w-[180px]',
  footerAction,
  inModal,
}: DropdownSelectProps) {
  const { t } = useTranslation('common');
  const resolvedPlaceholder = placeholder ?? t('actions.selectPlaceholder');
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const portalWrapperRef = useRef<HTMLDivElement | null>(null);
  const listboxRef = useRef<HTMLDivElement | null>(null);
  const generatedId = useId();
  const listboxId = `${generatedId}-listbox`;

  const isInsideModal = useCallback((): boolean => {
    if (inModal === true) {
      return true;
    }
    return triggerRef.current?.closest('[role="dialog"]') !== null &&
      triggerRef.current?.closest('[role="dialog"]') !== undefined;
  }, [inModal]);

  const selectedOption = useMemo(
    () => options.find((option) => option.value === value),
    [options, value],
  );

  const groupedSections = useMemo(() => {
    const sections: { label: string | null; items: { option: DropdownSelectOption; index: number }[] }[] = [];
    const sectionByLabel = new Map<string | null, { label: string | null; items: { option: DropdownSelectOption; index: number }[] }>();

    options.forEach((option, index) => {
      const groupLabel = option.group ?? null;
      let section = sectionByLabel.get(groupLabel);
      if (!section) {
        section = { label: groupLabel, items: [] };
        sectionByLabel.set(groupLabel, section);
        sections.push(section);
      }
      section.items.push({ option, index });
    });

    return sections;
  }, [options]);

  const closeMenu = useCallback(
    (focusTarget: 'stage' | 'trigger' | 'none') => {
      const resolvedTarget =
        focusTarget === 'stage' && isInsideModal() ? 'trigger' : focusTarget;
      setIsOpen(false);
      setMenuPosition(null);

      queueMicrotask(() => {
        if (resolvedTarget === 'stage') {
          returnFocusToStage();
        } else if (resolvedTarget === 'trigger') {
          triggerRef.current?.focus({ preventScroll: true });
        }
        stageFocusGuard.refresh();
      });
    },
    [isInsideModal],
  );

  const openMenu = useCallback(() => {
    if (disabled || options.length === 0) {
      return;
    }
    const currentIndex = options.findIndex((option) => option.value === value && !option.disabled);
    const firstEnabledIndex = options.findIndex((option) => !option.disabled);
    setActiveIndex(currentIndex >= 0 ? currentIndex : Math.max(0, firstEnabledIndex));
    setIsOpen(true);
    queueMicrotask(() => {
      stageFocusGuard.refresh();
    });
  }, [disabled, options, value]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) {
      return;
    }

    const rect = trigger.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const minWidth = Math.max(120, Math.round(rect.width));
    const estimatedMenuWidth = Math.min(
      viewportWidth - VIEWPORT_MARGIN * 2,
      Math.max(minWidth, listboxRef.current?.offsetWidth ?? minWidth),
    );

    const spaceBelow = viewportHeight - rect.bottom - VIEWPORT_MARGIN - MENU_OFFSET;
    const spaceAbove = rect.top - VIEWPORT_MARGIN - MENU_OFFSET;
    const openUpward = spaceBelow < 160 && spaceAbove > spaceBelow;

    const maxHeight = Math.max(
      110,
      Math.min(PREFERRED_MAX_HEIGHT, openUpward ? spaceAbove : spaceBelow),
    );
    const rawLeft =
      menuAlign === 'right' ? rect.right - estimatedMenuWidth : rect.left;
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rawLeft, viewportWidth - estimatedMenuWidth - VIEWPORT_MARGIN),
    );
    const renderedHeight = Math.min(maxHeight, listboxRef.current?.scrollHeight ?? maxHeight);
    const top = openUpward
      ? Math.max(VIEWPORT_MARGIN, rect.top - renderedHeight - MENU_OFFSET)
      : Math.min(viewportHeight - VIEWPORT_MARGIN - 40, rect.bottom + MENU_OFFSET);

    setMenuPosition({
      top: Math.round(top),
      left: Math.round(left),
      minWidth,
      maxHeight: Math.round(maxHeight),
    });
  }, [menuAlign]);

  useLayoutEffect(() => {
    if (!isOpen) {
      return;
    }
    updatePosition();
  }, [isOpen, options.length, updatePosition]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleResizeOrScroll = (): void => {
      updatePosition();
    };

    const handlePointerDownOutside = (event: PointerEvent): void => {
      const target = event.target;
      if (target instanceof Node) {
        if (
          triggerRef.current?.contains(target) ||
          portalWrapperRef.current?.contains(target)
        ) {
          return;
        }
      }
      if (isTextInputElement(target)) {
        closeMenu('none');
        return;
      }
      closeMenu(isInsideModal() ? 'none' : 'stage');
    };

    window.addEventListener('resize', handleResizeOrScroll);
    window.addEventListener('scroll', handleResizeOrScroll, true);
    document.addEventListener('pointerdown', handlePointerDownOutside, true);

    return () => {
      window.removeEventListener('resize', handleResizeOrScroll);
      window.removeEventListener('scroll', handleResizeOrScroll, true);
      document.removeEventListener('pointerdown', handlePointerDownOutside, true);
    };
  }, [isOpen, closeMenu, isInsideModal, updatePosition]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    listboxRef.current?.focus({ preventScroll: true });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const activeEl = listboxRef.current?.querySelector<HTMLElement>(
      `[data-option-index="${String(activeIndex)}"]`,
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, activeIndex]);

  const moveActiveIndex = (direction: 1 | -1): void => {
    if (options.length === 0) {
      return;
    }
    let next = activeIndex;
    for (let step = 0; step < options.length; step += 1) {
      next = (next + direction + options.length) % options.length;
      if (!options[next]?.disabled) {
        setActiveIndex(next);
        return;
      }
    }
  };

  const selectOption = (option: DropdownSelectOption, viaKeyboard: boolean): void => {
    if (option.disabled) {
      return;
    }
    if (option.value !== value) {
      onChange(option.value);
    }
    const focusTarget =
      viaKeyboard && stageFocusGuard.getModality() === 'keyboard' ? 'trigger' : 'stage';
    closeMenu(focusTarget);
  };

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (disabled) {
      return;
    }
    if (
      event.key === 'ArrowDown' ||
      event.key === 'ArrowUp' ||
      event.key === 'Enter' ||
      event.key === ' '
    ) {
      event.preventDefault();
      openMenu();
    }
  };

  const handleListboxKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        event.stopPropagation();
        moveActiveIndex(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        event.stopPropagation();
        moveActiveIndex(-1);
        break;
      case 'Home': {
        event.preventDefault();
        event.stopPropagation();
        const first = options.findIndex((option) => !option.disabled);
        if (first >= 0) {
          setActiveIndex(first);
        }
        break;
      }
      case 'End': {
        event.preventDefault();
        event.stopPropagation();
        for (let i = options.length - 1; i >= 0; i -= 1) {
          if (!options[i]?.disabled) {
            setActiveIndex(i);
            break;
          }
        }
        break;
      }
      case 'Enter':
      case ' ': {
        event.preventDefault();
        event.stopPropagation();
        const option = options[activeIndex];
        if (option) {
          selectOption(option, true);
        }
        break;
      }
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        closeMenu('stage');
        break;
      case 'Tab':
        closeMenu('none');
        break;
      default:
        break;
    }
  };

  const activeOptionId = isOpen ? `${listboxId}-opt-${String(activeIndex)}` : undefined;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        disabled={disabled}
        title={title}
        onClick={() => {
          if (isOpen) {
            closeMenu('stage');
          } else {
            openMenu();
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`inline-flex items-center justify-between gap-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-h-brand disabled:opacity-60 ${triggerClassName}`}
      >
        <span className="min-w-0 truncate">
          {selectedOption ? selectedOption.label : resolvedPlaceholder}
        </span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={`flex-shrink-0 text-h-muted transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={portalWrapperRef}
            data-menu-open="true"
            style={{
              position: 'fixed',
              top: menuPosition?.top ?? -9999,
              left: menuPosition?.left ?? -9999,
              minWidth: menuPosition?.minWidth ?? 160,
            }}
            className={`${
              isInsideModal() ? 'z-[60]' : 'z-30'
            } rounded-xl border border-h-border bg-h-surface p-1 text-xs text-h-text shadow-2xl ${menuWidthClassName}`}
          >
            <div
              ref={listboxRef}
              id={listboxId}
              role="listbox"
              tabIndex={-1}
              aria-label={ariaLabel}
              aria-labelledby={ariaLabelledBy}
              aria-activedescendant={activeOptionId}
              onKeyDown={handleListboxKeyDown}
              style={{
                maxHeight: menuPosition?.maxHeight ?? PREFERRED_MAX_HEIGHT,
              }}
              className="overflow-y-auto focus:outline-none"
            >
              {groupedSections.map((section, sectionIndex) => {
                const groupId = `${listboxId}-group-${String(sectionIndex)}`;
                const items = section.items.map(({ option, index }) => {
                  const isSelected = option.value === value;
                  const isActive = index === activeIndex;
                  return (
                    <div
                      key={`${option.value}-${String(index)}`}
                      id={`${listboxId}-opt-${String(index)}`}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={option.disabled || undefined}
                      data-option-index={index}
                      onMouseEnter={() => {
                        if (!option.disabled) {
                          setActiveIndex(index);
                        }
                      }}
                      onClick={() => selectOption(option, false)}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 select-none ${
                        option.disabled
                          ? 'cursor-not-allowed opacity-50'
                          : isSelected
                            ? 'bg-h-brand font-semibold text-h-bg'
                            : isActive
                              ? 'bg-h-elevated text-h-text'
                              : 'text-h-text hover:bg-h-elevated'
                      }`}
                    >
                      <span className="min-w-0 truncate">{option.label}</span>
                      <span className="flex flex-shrink-0 items-center gap-1">
                        {option.indicator && (
                          <span className="font-mono text-[11px]">{option.indicator}</span>
                        )}
                        {isSelected && !option.indicator && (
                          <Check size={13} aria-hidden="true" />
                        )}
                      </span>
                    </div>
                  );
                });

                if (section.label === null) {
                  return <div key={groupId}>{items}</div>;
                }

                return (
                  <div
                    key={groupId}
                    role="group"
                    aria-labelledby={`${groupId}-label`}
                    className={sectionIndex > 0 ? 'mt-1 border-t border-h-border pt-1' : ''}
                  >
                    <div
                      id={`${groupId}-label`}
                      className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-h-muted"
                    >
                      {section.label}
                    </div>
                    {items}
                  </div>
                );
              })}
            </div>
            {footerAction && (
              <div className="mt-1 border-t border-h-border pt-1">
                <button
                  type="button"
                  onClick={() => {
                    closeMenu('none');
                    footerAction.onClick();
                  }}
                  className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left font-medium text-h-brand transition-colors hover:bg-h-elevated focus-visible:outline-2 focus-visible:outline-h-brand"
                >
                  {footerAction.label}
                </button>
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

import {
  useNotationStore,
  type NotationStandard,
} from '../../stores/useNotationStore';
import { DropdownSelect } from '../common/DropdownSelect/DropdownSelect';

export function NotationSelector() {
  const standard = useNotationStore((state) => state.standard);
  const setStandard = useNotationStore((state) => state.setStandard);

  return (
    <div className="flex items-center justify-between gap-2">
      <span id="notation-select-label" className="font-semibold text-h-text">
        Standard zápisu
      </span>
      <DropdownSelect
        id="notation-select"
        ariaLabelledBy="notation-select-label"
        value={standard}
        options={[
          { value: 'jazz', label: 'Jazz (C, Am)' },
          { value: 'classical', label: 'Klasická (CM, Am)' },
        ]}
        onChange={(nextValue) => setStandard(nextValue as NotationStandard)}
        menuAlign="right"
        menuWidthClassName="min-w-[160px]"
        triggerClassName="h-7 rounded-lg border border-h-border bg-h-bg px-2 text-xs text-h-text hover:border-h-brand"
      />
    </div>
  );
}

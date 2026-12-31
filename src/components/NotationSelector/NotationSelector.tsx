import type { AccidentalPreference } from '../../services/score/schemas/notation.schema';
import {
  useNotationStore,
  type NotationStandard,
} from '../../stores/useNotationStore';
import { DropdownSelect } from '../common/DropdownSelect/DropdownSelect';

export function NotationSelector() {
  const standard = useNotationStore((state) => state.standard);
  const accidentalPreference = useNotationStore((state) => state.accidentalPreference);
  const setStandard = useNotationStore((state) => state.setStandard);
  const setAccidentalPreference = useNotationStore((state) => state.setAccidentalPreference);

  return (
    <div className="space-y-2.5">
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

      <div className="flex items-center justify-between gap-2">
        <span id="accidental-select-label" className="text-h-muted">
          Posuvky
        </span>
        <DropdownSelect
          id="accidental-select"
          ariaLabelledBy="accidental-select-label"
          value={accidentalPreference}
          options={[
            { value: 'auto', label: 'Chytré (C#, Eb, F#, Ab, Bb)' },
            { value: 'sharp', label: 'Křížky (#)' },
            { value: 'flat', label: 'Béčka (♭)' },
          ]}
          onChange={(nextValue) =>
            setAccidentalPreference(nextValue as AccidentalPreference)
          }
          menuAlign="right"
          menuWidthClassName="min-w-[195px]"
          triggerClassName="h-7 rounded-lg border border-h-border bg-h-bg px-2 text-xs text-h-text hover:border-h-brand"
        />
      </div>
    </div>
  );
}

import { useTranslation } from 'react-i18next';
import type { AccidentalPreference } from '../../services/score/schemas/notation.schema';
import {
  useNotationStore,
  type NotationStandard,
} from '../../stores/useNotationStore';
import { DropdownSelect } from '../common/DropdownSelect/DropdownSelect';

export function NotationSelector() {
  const { t } = useTranslation('modals');
  const standard = useNotationStore((state) => state.standard);
  const accidentalPreference = useNotationStore((state) => state.accidentalPreference);
  const setStandard = useNotationStore((state) => state.setStandard);
  const setAccidentalPreference = useNotationStore((state) => state.setAccidentalPreference);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span id="notation-select-label" className="font-semibold text-h-text">
          {t('notation.standardLabel')}
        </span>
        <DropdownSelect
          id="notation-select"
          ariaLabelledBy="notation-select-label"
          value={standard}
          options={[
            { value: 'jazz', label: t('notation.standardJazz') },
            { value: 'classical', label: t('notation.standardClassical') },
          ]}
          onChange={(nextValue) => setStandard(nextValue as NotationStandard)}
          menuAlign="right"
          menuWidthClassName="min-w-[160px]"
          triggerClassName="h-7 rounded-lg border border-h-border bg-h-bg px-2 text-xs text-h-text hover:border-h-brand"
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <span id="accidental-select-label" className="text-h-muted">
          {t('notation.accidentalLabel')}
        </span>
        <DropdownSelect
          id="accidental-select"
          ariaLabelledBy="accidental-select-label"
          value={accidentalPreference}
          options={[
            { value: 'auto', label: t('notation.accidentalAuto') },
            { value: 'sharp', label: t('notation.accidentalSharp') },
            { value: 'flat', label: t('notation.accidentalFlat') },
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

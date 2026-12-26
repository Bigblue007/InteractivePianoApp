import {
  useNotationStore,
  type NotationStandard,
} from '../../stores/useNotationStore';

export function NotationSelector() {
  const standard = useNotationStore((state) => state.standard);
  const setStandard = useNotationStore((state) => state.setStandard);

  return (
    <div className="flex items-center justify-between gap-2">
      <label htmlFor="notation-select" className="font-semibold text-h-text">
        Standard zápisu
      </label>
      <select
        id="notation-select"
        value={standard}
        onChange={(event) => setStandard(event.target.value as NotationStandard)}
        className="h-7 rounded-lg border border-h-border bg-h-bg px-2 text-xs text-h-text focus-visible:outline-2 focus-visible:outline-h-brand"
      >
        <option value="jazz">Jazz (C, Am)</option>
        <option value="classical">Klasická (CM, Am)</option>
      </select>
    </div>
  );
}

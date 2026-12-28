export type SegmentedControlProps<Value extends string | number> = {
  legend: string;
  /** Groups the radio buttons, so it has to be unique on the page. */
  name: string;
  options: ReadonlyArray<{ value: Value; label: string }>;
  value: Value;
  onChange: (value: Value) => void;
};

/** A choice between a few options shown side by side; built on radio buttons to keep keyboard support. */
export function SegmentedControl<Value extends string | number>({
  legend,
  name,
  options,
  value,
  onChange,
}: SegmentedControlProps<Value>) {
  return (
    <fieldset className="choice-fieldset">
      <legend>{legend}</legend>
      <div className="segmented-control">
        {options.map((option) => (
          <label className={option.value === value ? 'is-active' : ''} key={option.value}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

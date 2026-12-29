import { Help } from "./Help";
import { useId, useState, type CSSProperties } from "react";
export const progressStyle = (value: number, min: number, max: number) =>
  ({
    "--fill": (max > min ? (100 * (value - min)) / (max - min) : 0) + "%",
  }) as CSSProperties;
export function Choice<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly T[];
  value: T | undefined;
  onChange: (v: T) => void;
}) {
  return (
    <div className="choices">
      {options.map((item) => (
        <button
          key={item}
          aria-pressed={item === value}
          onClick={() => onChange(item)}
        >
          {item}
        </button>
      ))}
    </div>
  );
}
export function Field({
  label,
  value,
  set,
  min = 0,
  max,
  step = 1,
  slider = false,
  unit = "",
}: {
  label: string;
  value: number;
  set: (v: number) => void;
  min?: number;
  max: number;
  step?: number;
  slider?: boolean;
  unit?: string;
}) {
  const id = useId();
  const [draft, edit] = useState<string | null>(null);
  return (
    <div className={slider ? "slider" : "numeric"}>
      <div className="field" data-help={label}>
        <span className="withHelp">
          <label htmlFor={id}>{label}</label>
          <Help name={label} />
        </span>
        <input
          id={id}
          type="number"
          min={min}
          max={max}
          step={step}
          value={draft ?? value}
          onChange={(e) => {
            edit(e.target.value);
            if (e.target.validity.valid && e.target.value) set(+e.target.value);
          }}
          onBlur={(e) => {
            const field = e.currentTarget;
            if (
              field.value &&
              (field.validity.rangeOverflow || field.validity.rangeUnderflow)
            )
              set(Math.min(max, Math.max(min, +field.value)));
            edit(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
        {unit}
      </div>
      {slider && (
        <input
          type="range"
          aria-label={label === "Zoom" ? "Magnification" : label + " slider"}
          {...{ min, max, step, value }}
          style={progressStyle(value, min, max)}
          onChange={(e) => set(+e.target.value)}
        />
      )}
    </div>
  );
}
export function Toggle({
  label,
  value,
  set,
}: {
  label: string;
  value: boolean;
  set: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="toggle" data-help={label}>
      <span className="withHelp">
        <label htmlFor={id}>{label}</label>
        <Help name={label} />
      </span>
      <input
        id={id}
        type="checkbox"
        checked={value}
        onChange={() => set(!value)}
      />
    </div>
  );
}

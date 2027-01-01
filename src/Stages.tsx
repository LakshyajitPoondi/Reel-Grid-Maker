import { useRef, useState, type PointerEvent } from "react";
// One pill for the steps of an editor. Tap a name, or drag the white thumb
// across. The stage changes on release, so a drag never opens one in passing.
export function Stages<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  const bar = useRef<HTMLDivElement>(null),
    press = useRef<number | undefined>(undefined);
  const [drag, setDrag] = useState<number>();
  const index = options.indexOf(value),
    at = drag ?? index,
    last = options.length - 1;
  const place = (x: number) => {
    const { left, width } = bar.current!.getBoundingClientRect();
    return Math.max(
      0,
      Math.min(last, ((x - left) / width) * options.length - 0.5),
    );
  };
  function move(e: PointerEvent) {
    if (press.current === undefined || !e.buttons) return;
    if (drag === undefined) {
      if (Math.abs(e.clientX - press.current) < 6) return;
      // Capture only a real drag. A plain tap must still reach its button.
      bar.current!.setPointerCapture(e.pointerId);
    }
    setDrag(place(e.clientX));
  }
  function stop() {
    press.current = undefined;
    setDrag(undefined);
  }
  return (
    <div
      className="stages"
      role="tablist"
      aria-label={label}
      ref={bar}
      data-dragging={drag !== undefined || undefined}
      onPointerDown={(e) => (press.current = e.clientX)}
      onPointerMove={move}
      onPointerUp={(e) => {
        if (drag !== undefined) onChange(options[Math.round(place(e.clientX))]);
        stop();
      }}
      onPointerCancel={stop}
      onKeyDown={(e) => {
        const next =
          e.key === "ArrowRight"
            ? index + 1
            : e.key === "ArrowLeft"
              ? index - 1
              : e.key === "Home"
                ? 0
                : e.key === "End"
                  ? last
                  : -1;
        if (!options[next]) return;
        e.preventDefault();
        onChange(options[next]);
        bar.current!.querySelectorAll("button")[next].focus();
      }}
    >
      <span
        aria-hidden
        style={{
          width: `calc((100% - 6px) / ${options.length})`,
          transform: `translateX(${at * 100}%)`,
        }}
      />
      {options.map((name, i) => (
        <button
          key={name}
          role="tab"
          aria-selected={name === value}
          tabIndex={name === value ? 0 : -1}
          data-lit={Math.round(at) === i || undefined}
          onClick={() => onChange(name)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

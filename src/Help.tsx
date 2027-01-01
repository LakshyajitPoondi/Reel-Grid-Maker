import { CircleHelp } from "lucide-react";
import { useEffect } from "react";

const notes: Record<string, string> = {
  "Perspective camera":
    "The camera moves between fixed planes. Near memories grow and cross the frame faster than distant ones.",
  "Camera speed":
    "Increase the distance travelled during the flight to pass more cards.",
  "Depth range": "A longer range brings distant layers into view sooner.",
  "Field of view (°)":
    "A wide lens shows more surrounding memories. A narrow lens enlarges nearby details.",
  "Memory density":
    "Choose how many of your ordered memories appear during flight. Vertical ones always appear when the slideshow is horizontal only.",
  "Photo frame size (%)":
    "Make every floating photo larger or smaller. Large frames overlap more when you add many memories.",
  "Central exclusion":
    "Increase the radius around the optical axis to leave space for a face or title.",
  "Overlap allowance":
    "Reduce the card size budget in crowded layers to reveal more of each image.",
  "Hero background":
    "Choose a steady, wide shot with the main subject near the centre.",
  "Beat drop (s)": "Place the first montage cut at the musical drop.",
  "Montage start (s)": "Line up the first rapid cut with the musical drop.",
  "Card entrance": "Choose how memories appear as the camera moves.",
  "Photo flashes":
    "Add brief white highlights to new memories and allow Flash transitions in the montage.",
  "Large montage title":
    "Keep the year on screen through the slideshow, grown to fill the frame. Turn it off to fade the title out as the slideshow begins.",
  "Closing montage":
    "Switch from floating cards to beat-matched full-screen or split-screen cuts.",
  "Horizontal photos only":
    "Keep vertical and square memories in the opening flight and out of the slideshow. Turn it off to let every shape fill the frame.",
  "Export framing":
    "Centre the landscape scene in a vertical reel with black bands. Viewer controls never appear in exports.",
  Standard:
    "Fit the viewer to the frame for a closer look at your chosen format.",
  Phone: "Check the full composition on a tall 9:19.5 phone screen.",
  "Insta UI":
    "Shows an approximate social-media overlay so you can check whether important details might be covered. Only your composition is exported.",
  "Auto Arrange":
    "Groups similar colours and textures for smoother cuts. Use Undo to restore your order.",
  BPM: "Beats per minute sets the tempo. Match it to the track if transitions drift.",
  "Beat offset (ms)":
    "Shift the beat grid if the tempo is right but each transition lands early or late.",
  "Custom tiles per beat":
    "Reveal more tiles on each pulse for faster movement in dense grids.",
  "Beats per photo":
    "Use whole beats for a steady pulse or fractions for subdivisions between beats.",
  "Grid density":
    "Sets rows and columns together. Fine grids create intricate transitions with smaller tiles, especially useful for detailed photographs.",
  Rows: "Divide the frame vertically. More rows create shorter tiles for finer horizontal bands.",
  Columns:
    "Divide the frame across its width. More columns create narrower tiles for finer sweeps.",
  "Lock square tiles": "Keep tile width and height equal for a regular mosaic.",
  "Horizontal gap":
    "Separate adjacent columns to give vertical edges more definition.",
  "Vertical gap": "Separate adjacent rows to accentuate horizontal bands.",
  Padding: "Inset the grid from the edges for a framed composition.",
  "Line opacity":
    "Reduce the visibility of grid lines for a softer division between tiles.",
  "Creative preset":
    "Set reveal order, timing and grouping together. Choose Classic patterns for directional waves.",
  "Animation pattern":
    "Choose which tiles change first to guide the eye across a photo.",
  "Randomize transitions":
    "Generate a new tile sequence to try a different rhythm without moving photos.",
  "Photo duration":
    "Allow more beats for detailed photos or use fewer for faster cuts.",
  "Film grain":
    "Adds photographic texture. Higher strengths may require higher export bitrates to preserve detail.",
  Size: "Increase the grain size for coarser texture or reduce it for a finer finish.",
  Quality:
    "Higher bitrates preserve grain and fine detail. Lower settings reduce file size.",
  Steps: "Increase the number of reveal groups for a more gradual transition.",
  "Transition ratio":
    "Set the share of each photo spent in motion. Lower it for a longer still hold.",
  "Spatial coherence":
    "Group nearby tiles for smoother motion or reduce grouping for more scatter.",
  "Analog Editorial":
    "Adaptive reveals with 3 or 5 steps, 82% spatial coherence and an 80% transition ratio.",
  "Dramatic Contrast":
    "Alternates bright and dark first with 90% spatial coherence and 8% shuffle.",
  Rhythmic:
    "Auto reveals with 47% shuffle and 58% spatial coherence for more variation.",
  Minimal:
    "Three adaptive steps with 6% shuffle and a 65% transition ratio for a longer hold.",
  Classic:
    "Use directional patterns and classic speed controls instead of adaptive reveals.",
  Adaptive:
    "Mix brightness and local contrast to follow the structure of the next image.",
  "Bright First": "Lead with lighter tiles to draw attention to highlights.",
  "Dark First": "Bring in shadows first to outline silhouettes.",
  Difference:
    "Prioritize changes between images to emphasize contrasting areas.",
  Auto: "Choose a reveal based on the image pair for variety across a reel.",
  "Auto mix": "Cycle through waves, spirals and ripples for varied movement.",
  "Horizontal wave":
    "Replaces photo tiles across the frame. Works well with horizons and wide landscapes.",
  "Vertical wave":
    "Sweep through rows for tall buildings and vertical subjects.",
  Spiral:
    "Transitions through tiles in a rotating sequence, creating a more organic visual rhythm.",
  Ripple:
    "Transitions outward or inward from the centre, naturally emphasizing a central subject.",
  "Diagonal wave":
    "Creates a sweeping transition across opposite corners of the composition.",
  Random:
    "Changes tiles in a scattered but deterministic sequence for a more energetic effect.",
  Checkerboard: "Alternate neighboring tiles for a graphic two-part reveal.",
  Sequential: "Follow the grid in reading order for measured motion.",
  Custom: "Use the tile order drawn in the advanced editor.",
};
const aliases: Record<string, string> = {
  "Manual BPM": "BPM",
  "Beats per transition": "Beats per photo",
  "Transition pattern": "Animation pattern",
  "Reveal mode": "Animation pattern",
  Pattern: "Animation pattern",
  Opacity: "Line opacity",
  Intensity: "Film grain",
  "Seconds per photo": "Photo duration",
  "Seeded random": "Random",
  "Centre out": "Ripple",
  "Outside in": "Ripple",
};
export function describe(name: string) {
  return (
    notes[aliases[name] ?? name] ??
    (/spiral/i.test(name)
      ? notes.Spiral
      : /ripple/i.test(name)
        ? notes.Ripple
        : /[↘↙↗↖]/.test(name)
          ? notes["Diagonal wave"]
          : /to (right|left)/.test(name)
            ? notes["Horizontal wave"]
            : /to (top|bottom)/.test(name)
              ? notes["Vertical wave"]
              : undefined)
  );
}
export function Help({ name }: { name: string }) {
  return describe(name) ? (
    <button
      type="button"
      className="hint"
      data-help={name}
      aria-label="Show tip"
      aria-description={name}
    >
      <CircleHelp aria-hidden />
    </button>
  ) : null;
}
// A single floating description also works inside modal dialogs.
export function TooltipLayer() {
  useEffect(() => {
    const tip = document.createElement("div");
    tip.id = "studio-description";
    tip.setAttribute("role", "tooltip");
    let active: HTMLElement | null = null,
      timer = 0;
    function close() {
      clearTimeout(timer);
      active?.removeAttribute("aria-describedby");
      active = null;
      tip.remove();
    }
    function show(e: Event) {
      const anchor = (e.target as Element)?.closest?.<HTMLElement>(
        "[data-help]",
      );
      if (!anchor || anchor === active) return;
      const selected = anchor.closest(".withHelp")?.nextElementSibling;
      const option =
        selected instanceof HTMLSelectElement
          ? selected.selectedOptions[0]
          : null;
      const note = option?.dataset.note
        ? option.text + " — " + option.dataset.note
        : describe(anchor.dataset.help!);
      if (!note) return;
      close();
      active = anchor;
      tip.textContent = note;
      anchor.setAttribute("aria-describedby", tip.id);
      timer = window.setTimeout(() => {
        if (!anchor.isConnected) return close();
        (anchor.closest("dialog") ?? document.body).append(tip);
        const rect = anchor.getBoundingClientRect();
        tip.style.left =
          Math.max(
            8,
            Math.min(
              innerWidth - tip.offsetWidth - 8,
              rect.left + rect.width / 2 - tip.offsetWidth / 2,
            ),
          ) + "px";
        tip.style.top =
          (rect.top > tip.offsetHeight + 14
            ? rect.top - tip.offsetHeight - 9
            : rect.bottom + 9) + "px";
      }, 160);
    }
    function leave(e: Event) {
      if (
        active?.contains(e.target as Node) &&
        (!(e instanceof MouseEvent || e instanceof FocusEvent) ||
          !(e.relatedTarget instanceof Node) ||
          !active.contains(e.relatedTarget))
      )
        close();
    }
    function press(e: Event) {
      const hint = (e.target as Element).closest(".hint");
      if (!hint) close();
      else show(e);
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    const events = {
      pointerover: show,
      pointerout: leave,
      focusin: show,
      focusout: leave,
      click: press,
      // Focusing a control can scroll it into view before its tip appears.
      scroll: () => tip.isConnected && close(),
      resize: close,
    };
    for (const [name, fn] of Object.entries(events))
      window.addEventListener(name, fn, true);
    window.addEventListener("keydown", key);
    return () => {
      close();
      for (const [name, fn] of Object.entries(events))
        window.removeEventListener(name, fn, true);
      window.removeEventListener("keydown", key);
    };
  }, []);
  return null;
}

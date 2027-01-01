# Template Studio design standard

Every screen in Template Studio follows this document. The tokens and components live in [`src/ui.css`](src/ui.css). Use them before writing new CSS. If a screen needs something that is not here, add it to `ui.css` and to this file in the same change.

## Principles

1. **The media is the colour.** The interface is black, white and grey, so photos and video are the only colourful thing on screen.
2. **One order.** An editor goes from adding media, to choosing a look, to exporting. Use numbered cards for a short editor. Split a longer one into Import, Edit and Export stages. Nothing important sits outside that order.
3. **Everything shares an edge.** A control lines up with the thing above it. If two things are nearly aligned, align them.
4. **One white button per card.** White means "this is the next thing to do".
5. **Say it once.** One heading, one sentence, then the controls.

## Colour

| Token | Value | Use |
| --- | --- | --- |
| `--page`, `--card` | `#000` | Page and card background. Cards are separated by a border, never a fill |
| `--input` | `#121212` | Buttons, selects, inputs, segmented controls |
| `--hover` | `#1c1c1c` | Hovered control |
| `--selected` | `#2c2c2c` | Selected segment |
| `--edge` | `#262626` | Card borders and dividers |
| `--edge-control` | `#303030` | Control borders |
| `--text` | `#fff` | Headings, labels, primary buttons |
| `--secondary` | `#a3a3a3` | Descriptions, counts, the back link |
| `--muted` | `#737373` | Disabled text only |
| `--on` | `#30b657` | The Include audio switch in the export dialog |
| `--alert` | `#ffbdae` | Errors |

Do not add accent colours, gradients, shadows or glass effects. The only gradient is the dark fade behind a home tile's label. The timeline keeps its own colours because they identify tracks.

## Type

Geist is the only interface typeface. Three weights: 400 for text, 500 for labels and buttons, 600 for headings. The extra fonts in the Year recap editor are for the exported video, not the interface.

| Token | Size | Use |
| --- | --- | --- |
| `--text-display` | 44–88px, 600, tracking −0.05em | Home headline |
| `--text-title` | 34–54px, 600, tracking −0.035em | Page title |
| `--text-heading` | 18px, 600 | Step heading |
| `--text-body` | 16px on a 25px line | Page description |
| `--text-control` | 15px | Buttons, labels, step descriptions |
| `--text-secondary` | 14px | Segments, time, the back link |
| `--text-meta` | 12px | Supported formats, badges. Nothing smaller in a quick editor |

Write in sentence case: "Grid reel maker", "Auto arrange", "Advanced editor". No all-caps labels. Keep descriptions under about 70 characters a line.

## Space and shape

- Space in steps of 4: 4, 8, 12, 16, 20, 24, 28, 48, 64.
- 8px between buttons, 12px between settings, 16px inside a card, 20px between cards, 28px between columns.
- `--radius-card` 16px for cards and the preview. `--radius-tile` 20–34px for home tiles. `--radius-control` 10px for controls. `--radius-segment` 7px inside a segmented control.
- `--control` 44px is the height of every button, select and input in a quick editor.
- Content is at most 1248px wide and centred. The home page runs to 1420px, and the advanced editors wider.

## Pages

### Home

```
Template Studio          Year recap  Grid reel maker  ❚❚
Make a reel                   Pick one and add your photos…
╭───────────────────────╮  ╭───────────────────────╮
│ moving preview        │  │ moving preview        │   24px gap, square
│ Name                  │  │ Name                  │
│ What you add          │  │ What you add          │
╰───────────────────────╯  ╰───────────────────────╯
```

- Tiles are equal rounded squares that line up with the nav and headline. On short screens they lose height so the labels stay visible. They stack at 600px.
- Each tile is one link. The whole tile opens the template.
- Each tile plays a muted loop of the real output. No stock footage or mock-ups.
- The button in the top bar pauses every preview. Previews start paused when the visitor asks for reduced motion.

### Editor

```
← All templates
Title                                      undo  redo  Advanced editor
One short paragraph.

┌─────────┐  ┌ 1. Photos ───────────────────┐
│ preview │  │ sentence, buttons, media     │
└─────────┘  └──────────────────────────────┘
Play ──●─ time  ┌ 2. Soundtrack ───────────┐
Standard|Phone  └───────────────────────────┘
```

- Use `<Header>` from `src/Header.tsx`. It always has the back link, the title and one paragraph.
- The preview's top edge lines up with the first card's top edge. The preview stays in view while the steps scroll.
- The play row, the view buttons and the Insta UI switch share the preview's left and right edges.
- Below 900px the preview sits above the steps.

### Advanced editor

Dense, single-screen layout. It uses `<Header compact>`, the same colours, borders and radii, and controls from 32px high. Small text is allowed here only.

## Components

| Component | How to build it |
| --- | --- |
| Step card | `<section>` inside `.steps`: `<h2>`, `<p>`, then content. The number is added by CSS, so never type it. Put essentials in the quick editor and the rest in the advanced one |
| Stages | `<Stages>` at the top of `.steps.staged`. A full-width pill with a white thumb that can be tapped, dragged or moved with the arrow keys. Cards inside are not numbered. End each stage with a `.next` button |
| Count or size | `<small>` inside the `<h2>`. It moves to the right edge |
| Button row | `<div className="row">`, with the `primary` button first. Words only, no icons |
| Icon button | Only for undo, redo, preview tools and actions on a thumbnail. Needs a `title` and an accessible name |
| Setting | `<label className="setting">` with a label and a select, or `<Field>`, `<Toggle>` or `<Choice>`. Label on the left, control in the shared right-hand column |
| 2–4 short options | `<Choice>` segmented control |
| 5 or more options | `<select>` |
| Number with a range | `<Field slider>` |
| Less-used settings | `<details>` at the end of the card, named "More … settings" |
| Explanation | `<Help>` next to the label, not another paragraph |
| Sample badge | The `.pill` on the preview while sample media is loaded |

## Motion

- Interface changes take 150ms, ease-out, and use only colour, opacity or a small move. No bounce and no entrance animation on page load.
- Under `prefers-reduced-motion`, all interface transitions are off and home previews wait for Play.

## Words

- Buttons start with a verb: Add photos, Import soundtrack, Export video. Keep the same name everywhere.
- Describe the result, not the technology.
- Errors say what to do next: "Add 2 more to reach 5 photos."

## Accessibility

- Every control has a visible label or an accessible name, and a visible white focus ring.
- Targets on touch screens are at least 40px.
- No page scrolls sideways at 320px.

## Adding a template

1. Add its route in `src/main.tsx` and its entry in `src/Home.tsx`.
2. Build the editor from `<Header>`, `<TemplatePreview>` and `.steps`. Start with the media step and end with Export.
3. Add the template to `scripts/previews.mjs` and run `pnpm previews` to make its loop and poster.
4. With three or more templates, change `.gallery` to three columns on wide screens. Keep the tiles square and equal.
5. Check it at 375, 768, 1360 and 2000px wide.

# Template Studio

Template Studio runs locally in the browser. Pick a template at `/`, or open Grid reel maker at `/grid` or Year recap at `/year-recap`. Use All templates at the top of an editor to switch projects without losing edits. Reloading the page clears in-memory work.

[DESIGN.md](DESIGN.md) is the standard for every screen. Read it before changing the interface. The home page previews are rendered by the real engines: run `pnpm previews` after changing how a template looks.

## Year Recap

Work through three tabs. Tap one or slide the white thumb across.

1. **Import** holds your 10–40 photos or clips and the hero background. The first batch replaces the demo memories. Auto arrange, Shuffle and the soundtrack appear once your own files are in. Choose a thumbnail to frame it or trim its clip. The optional soundtrack controls beat detection and provides the only exported audio. Background sound is a preview aid.
2. **Edit** starts with Quick settings: aspect ratio, creative preset, film grain, year text, font, large montage title and duration. Photo frame size, card entrance, title details and the ending follow.
3. **Export** shows every export setting on the page. Choose Landscape in 9:16 there for a vertical reel with black bands. A render continues if you open another tab.

Memories can be any shape. Vertical and square ones appear only in the opening flight, because the slideshow after it requires horizontal photos or clips. Auto arrange groups similar colours and spreads both shapes through the flight. Turn off Horizontal photos only under Slideshow and ending to let every shape into the slideshow.

Use Advanced editor for the camera speed and direction, memory density, card layout, timeline, montage and detailed export settings. Drag a boundary above the waveform to change phase lengths. Select a cut to seek to it. Use Ctrl+Z and Ctrl+Y or the toolbar to undo and redo. Export ranges are separate from preview loops.

Use a recent Chrome or Edge over localhost or HTTPS. Run `pnpm test:recap` for playback, then `pnpm build` and `pnpm test:recap-export` for the encoder and production UI. The tests require Playwright Core, Chrome, FFmpeg and FFprobe. The app itself uses local browser codecs. See [verification notes](RECAP-VERIFICATION.md).

## Grid Engine 2.0

Quick Mode opens with Analog Editorial. Choose 5–20 photos, drag to reorder or choose Auto arrange, then add music. Auto arrange considers colour, composition and the tonal range of the framed images. Undo restores the previous order. Randomize transitions keeps the photos in place. Shuffle in the Photos step reorders the photos themselves.

The default is two beats per photo. At 80 BPM that gives 1.5 seconds between cuts, with about 1.2 seconds of motion. A loop straddles the beginning and end of the movie with the last-to-first flip, so the opening frame can show both images. Disable Loop for a clean first and last frame. Use the soundtrack trim and beat offset to align the music. A seamless visual loop still needs an appropriate audio edit.

In the Advanced editor, choose Animation and select a pair under Apply to. Lock protects its settings from regeneration and preset changes. Global edits affect unlocked pairs. Changing the frame rate rescales flip lengths and requantizes the composition. Live diagnostics follow the playhead and stay out of the export. Photo lets you trim detected white borders. Choose Classic patterns in Quick Mode to use the earlier pattern, effect and custom sequence tools. Soundtrack's Tiles per beat option also uses the classic grouping system.

The four creative presets use different wave, scoring and timing settings. With Adaptive, smoother tile luminance percentiles, local colour contrast and a seeded spatial field determine the order. Difference compares corresponding OKLab tile colours. Automatic selection considers both images. Moving brightness bias selects a tonal or random order. Shuffle changes the contribution of the seeded field. Coherence controls how strongly nearby tiles move together. Peak shifts the middle waves in time. Wave weighting shifts the share of tiles between early and late groups. Final hit sets the share reserved for the last group. Very short cuts reduce the flip length or wave count to preserve the beat.

## Windows startup

1. Double-click `start.bat` (or `Start-GridStudio.cmd`) in this directory. The terminal should stay open.
2. Open the **Local** URL printed by Vite. Normally it is `http://127.0.0.1:5173/`; if that port is occupied, Vite selects the next free port.
3. Keep the terminal open. To stop the site, press Ctrl+C.

The script finds Node on PATH or in the standard Node/Codex installation, checks its version, and uses the existing dependencies. If missing, it installs the lockfile dependencies via pnpm or npm. If Node is not found, the launcher opens the standalone offline build and reports that no localhost server is running. Install Node.js 24 LTS with npm for Vite development. If you have a standard Node install, from PowerShell:

```powershell
cd 'C:\Users\laksh\Documents\ChatGPT\reel grid maker'
npm.cmd run dev
```

If npm is unavailable but Node and dependencies are present:

```powershell
node node_modules/vite/bin/vite.js --open
```

A Vite ready message alone does not guarantee that the browser can reach the server. Check the URL in the same Windows environment; an isolated automation sandbox may have a separate loopback scope. Do not use a stale URL from another run.

## Checks and build

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:browser
npm.cmd run test:export
npm.cmd run build
npm.cmd run preview
```

`test:export` requires Chrome and local FFmpeg/FFprobe on PATH. The static Vercel deployment uses the Vite preset, pnpm lockfile, `npm run build`, and `dist` output. Only browser assets are served; encoding and analysis are performed locally with WebCodecs and workers. See `EXPORT.md` for limits and browser support.

If a local server cannot be reached, `GridStudio.html` is a standalone offline build (regenerate via `node offline.mjs`). Open it in Chrome or Edge; file-origin support for workers/encoders varies by browser. The normal Vite URL is preferred.


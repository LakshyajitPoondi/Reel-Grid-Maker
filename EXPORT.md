# Template Studio local exports

The quick export defaults to 1080-class H.264, 30 FPS and High quality. A loaded, unmuted soundtrack is included by default. Use Export settings in the advanced editor for custom dimensions, video bitrate, audio quality, filename, format and a start/end region. Both dimensions must be even and exactly match the composition ratio.

For Grid Engine 2.0, changing the frame rate in Export also updates the preview and frame stepping. The other dialog controls remain local to the export. With a loop enabled, the last-to-first transition crosses the movie boundary. Export the whole composition to preserve that wrap.

The preview samples the final framing at a fixed analysis resolution. The export worker receives the resulting small tile statistics with the project snapshot and builds the same seeded wave schedules. It decodes the original files separately for image quality. Film grain, overlays and diagnostics have no effect on the analysis. Diagnostics never enter the video.

## Hosting

Import the repository root in Vercel. Keep the Vite preset, the lockfile-selected pnpm install, `npm run build` and `dist`. Use HTTPS. No functions, secrets, external assets, rewrites or cross-origin isolation headers are required. Only hashed assets receive a long immutable cache lifetime. After deployment, inspect an export in the Network panel. Check that the hashed worker returns JavaScript and that only local application assets load. The static host should never receive project media.

## Pipeline and limits

- The export worker receives a structured clone of the project and immutable file handles. It decodes at most two active photo sources, with a working long edge capped at 4096 px after decoding. It calls the preview renderer on an opaque sRGB OffscreenCanvas. Output is SDR.
- Frames cover [start, end) at start + i / fps. A partial frame rounds up. Video timestamps come from the absolute index and the movie clock uses 60000 ticks per second. Audio is copied from the selected sample range at track.start + start, with gain applied. No soundtrack looping or time stretching. Audio stops at the earlier of the song trim and export end.
- The worker bounds the video and audio encoder queues and closes each submitted frame. Cancellation terminates the worker. Compressed packets are kept in memory until the Blob is assembled. Closing the dialog revokes its URL. This permits retrying downloads without another render. Direct streaming to disk would require a different muxing and retry path.
- MP4 requires WebCodecs H.264 with length-prefixed samples, ordered output and stable AVC configuration. Audio requires AAC-LC. WebM uses VP8 and optional Opus. Unsupported configurations require an explicit setting change. No server or FFmpeg.wasm fallback is included. Both muxers are project-local and limited to these formats.
- A 500 MB estimate limit, a 512 MiB encoded video guard and a five-minute mono/stereo audio limit at 44.1 or 48 kHz reduce memory pressure. Large originals and 4K can still exhaust device memory. Try 720 or 1080 at 30 FPS first.

## Verification

Run `npm test`, `npm run test:browser` and `npm run test:export` with dependencies installed, Node 24, Chrome and local ffprobe/ffmpeg on PATH. The inspection tools are test-only. Set BROWSER_CHANNEL to msedge to run the Chromium tests on Edge. The optional `node tests/firefox.mjs` smoke test uses stock Firefox on Windows or the executable specified by FIREFOX.

For a manual release check, use a mix of portrait and landscape photos. Add a click track, trim it, move the crop, set a custom reveal and enable animated grain. Compare preview and downloaded frames near transition boundaries. Check the first, middle and last beats, then test mute and an audio-free export. Cancel during rendering, retry at a different size and use Download again. Check mobile controls and unsupported codec messages. Repeat on each intended browser and verify actual device playback before promising support.


# Year Recap verification

## Local processing

The recap worker receives a structured clone of the project, immutable File references, sample bitmaps and only the selected soundtrack PCM. Each output frame is evaluated at the selected start plus the frame index divided by FPS. Its encoding timestamps start at zero. Preview and export call the same perspective renderer. The worker loads the bundled Geist font and uses the shared Grid WebCodecs encoder, audio preparation and MP4 or WebM muxer.

Mediabunny reads source presentation timestamps. The worker keeps up to four input streams, closes preceding samples, reuses drawing surfaces and seeks again for discontinuities. A controlled native seek handles unsupported inputs. The compositor releases its temporary bitmap before resolving the next layer. Still textures have a 100 MiB cache budget. The video encoder applies backpressure at four queued frames. Encoded packets stay in memory until muxing, with a 512 MiB video payload ceiling. Worker termination cancels the export. The main thread also aborts any native read and releases its object URL.

## Measured runs

| Run | Result |
| --- | --- |
| Chrome 159, 10 memories, silent | 4.23 s to render 6 s, 180 H.264 frames, 1920 × 1080 at 30 FPS |
| Chrome 159, same scene with music | 4.37 s, H.264 and AAC, 6.00 s per track |
| Edge 159, 40 memories with music | 14.12 s, H.264 and AAC, 180 frames, 6.00 s per track |
| Chrome production UI, landscape in a vertical reel | 1080 × 1920, 60 frames in 2 s, H.264 and AAC, black bands checked |
| Chrome production UI, explicit WebM | 720-class VP8 and Opus |

These timings cover the worker job including preparation and muxing. The tests use bundled stills and generated 480 × 270 variable-frame-rate footage with multiple file handles, a video hero, clip trim and speed changes, animated grain, camera flight, mixed montage layouts and a synthetic 120 BPM pulse track. They are repeatable functional checks. High-resolution phone originals can take much longer.

FFprobe checked stream metadata and FFmpeg decoded the landscape files. Comparing downsampled RGB frames to independent timestamp renders at 1, 2, 4 and 5 seconds gave mean absolute errors of 1.70–3.53 on a 0–255 scale. Pulse peaks were within 13 ms of the expected 0, 3 and 5.5 second positions. The production test also checked soundtrack and range offsets, cancellation followed by a successful retry, session navigation and refresh, lazy loading, viewer modes, mobile overflow and network requests. It observed only local GET requests.

The mixed 40-item playback run used up to four preview slots, 3.11 MB of cached video bitmaps and 847 decoded updates over 14 s. The maximum observed playhead deviation from the audio clock was 10.7 ms. This is not total process or GPU memory. Preview can reduce resolution or update cadence under load.

## Scope

Static production preview passed locally. Vercel rewrites cover both editor routes. No hosted deployment was made. Firefox, Safari, physical mobile devices, 4K recap output, unusually large source files and all possible native-seek fallback codecs remain unverified. Codec availability depends on browser and device. Unsupported settings show a validation message. No automatic container conversion is performed. Source clip audio is excluded from exports. History is bounded to 35 entries with a 180 MiB undo texture budget. Soundtrack replacement and removal are outside undo history.

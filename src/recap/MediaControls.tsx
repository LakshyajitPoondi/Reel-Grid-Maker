import { create } from "zustand";
import { useState, useRef } from "react";
import { Field, Toggle } from "../Fields";
import { audioAccept, decodeSound, release, type Track } from "../engine/audio";
import { analyzeBuffer } from "../engine/worker";
import { poster, type Memory, type Clip } from "./media";
import { useRecap } from "./player";
const set = useRecap.setState;
let token = 0,
  cancel = () => {};
function clear() {
  token++;
  cancel();
  const old = useRecap.getState().sound;
  set({ sound: undefined, audio: undefined });
  release(old);
}
const useStatus = create(() => "");
function patch(change: Partial<Track>) {
  set((s) => ({ audio: s.audio && { ...s.audio, ...change } }));
}
export async function loadSoundtrack(file: File) {
  const id = ++token;
  const report = (status: string) => {
    if (id === token) useStatus.setState(status);
  };
  report("Decoding…");
  try {
    if (typeof AudioContext === "undefined")
      throw Error(
        "This browser cannot decode a soundtrack. You can still export silently.",
      );
    const sound = await decodeSound(file);
    if (id !== token) return release(sound);
    const old = useRecap.getState().sound;
    cancel();
    const duration = sound.buffer.duration;
    set({
      sound,
      audio: {
        id,
        name: file.name,
        start: 0,
        end: duration,
        duration,
        volume: 1,
        muted: false,
        auto: true,
        offset: 0,
      },
      sync: "Auto",
      tempo: 1,
      offset: 0,
    });
    release(old);
    if (typeof Worker === "undefined")
      report("Beat analysis unavailable. Set BPM manually.");
    else cancel = analyzeBuffer(sound.buffer, report, patch);
  } catch (e) {
    if (id === token) report(e instanceof Error ? e.message : String(e));
  }
}
export function Music() {
  const {
    audio: a,
    bpm,
    tempo,
    sync,
    offset,
    drop,
    flight,
    end,
    montage,
  } = useRecap();
  const status = useStatus(),
    report = useStatus.setState;
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        hidden
        type="file"
        accept={audioAccept}
        ref={input}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void loadSoundtrack(f);
          e.target.value = "";
        }}
      />
      <div className="row">
        <button
          className={a ? undefined : "primary"}
          onClick={() => {
            input.current!.accept = audioAccept;
            input.current!.click();
          }}
        >
          {a ? "Replace soundtrack" : "Import soundtrack"}
        </button>
        <button
          title="Show every file type if your track is greyed out"
          onClick={() => {
            input.current!.removeAttribute("accept");
            input.current!.click();
          }}
        >
          All files
        </button>
      </div>
      <small>
        MP3, WAV, M4A, AAC, FLAC, Ogg or Opus. You can also drop it here.
      </small>
      {status && <small role="status">{status}</small>}
      {a && (
        <small>
          {a.name} · {a.detected ? a.detected.bpm + " BPM" : "Manual tempo"}
        </small>
      )}
      <details>
        <summary>Synchronization</summary>
        <div className="settings">
          {" "}
          {a && (
            <>
              {a.detected && a.detected.confidence < 0.58 && (
                <small>Low confidence. Using manual tempo.</small>
              )}
              <Field
                label="Audio start (s)"
                max={a.end - 0.01}
                step={0.01}
                value={a.start}
                set={(start) => patch({ start })}
              />
              <Field
                label="Audio end (s)"
                min={a.start + 0.01}
                max={a.duration}
                step={0.01}
                value={a.end}
                set={(end) => patch({ end })}
              />
              <Field
                slider
                label="Volume"
                max={1}
                step={0.01}
                value={a.volume}
                set={(volume) => patch({ volume })}
              />
              <Toggle
                label="Mute soundtrack"
                value={a.muted}
                set={(muted) => patch({ muted })}
              />
              <button
                onClick={() => {
                  clear();
                  report("");
                }}
              >
                Remove soundtrack
              </button>
            </>
          )}
          {montage && (
            <Field
              slider
              label="Beat drop (s)"
              value={drop}
              min={+(flight + 0.1).toFixed(3)}
              max={+(end - 0.1).toFixed(3)}
              step={0.01}
              set={(drop) => set({ drop })}
            />
          )}
          <label className="setting">
            Timing
            <select
              value={sync}
              onChange={(e) => set({ sync: e.target.value })}
            >
              {["Auto", "Manual", "Seconds"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <Field
            label="Manual BPM"
            min={30}
            max={300}
            step={0.1}
            value={bpm}
            set={(bpm) => set({ bpm, sync: "Manual" })}
          />
          <label className="setting">
            Pulse
            <select
              value={tempo}
              onChange={(e) => set({ tempo: +e.target.value })}
            >
              <option value=".5">Half-time</option>
              <option value="1">Normal</option>
              <option value="2">Double-time</option>
            </select>
          </label>
          <Field
            label="Beat offset (s)"
            min={-3}
            max={3}
            step={0.001}
            value={offset}
            set={(offset) => set({ offset })}
          />
        </div>
      </details>
    </>
  );
}
export function ClipTools({
  item,
  hero = false,
}: {
  item: Memory;
  hero?: boolean;
}) {
  const c = item.clip!;
  const [error, report] = useState("");
  const muted = useRecap((p) => !p.heroSound);
  const current = () => {
    const p = useRecap.getState();
    return hero ? p.hero : p.photos.find((m) => m.id === item.id);
  };
  function change(patch: Partial<Clip>, thumb?: string) {
    const m = current();
    if (!m || m.id !== item.id) return;
    const next = {
      ...m,
      clip: { ...m.clip!, ...patch },
      thumb: thumb ?? m.thumb,
    };
    if (hero) set({ hero: next });
    else set((p) => ({ photos: p.photos.map((v) => (v === m ? next : v)) }));
  }
  async function audio(mute: boolean) {
    report("");
    const old = useRecap.getState().heroSound;
    if (mute) {
      set({ heroSound: undefined });
      release(old);
      return;
    }
    try {
      const sound = await decodeSound(item.file!);
      if (current()?.id !== item.id || useRecap.getState().heroSound)
        return release(sound);
      set({ heroSound: sound });
    } catch {
      report("No browser-decodable audio track.");
    }
  }
  async function thumbnail() {
    try {
      const m = await poster(item.file!, c.poster);
      m.bitmap.close();
      if (current()?.clip?.poster === c.poster) change({}, m.thumb);
    } catch {
      report("Cannot decode thumbnail.");
    }
  }
  return (
    <>
      <small>
        {item.name} · {item.width} × {item.height} · {c.duration.toFixed(2)}s
      </small>
      <Field
        label="Trim start (s)"
        value={c.trimStart}
        max={Math.max(0, c.trimEnd - 0.01)}
        step={0.01}
        set={(trimStart) => change({ trimStart })}
      />
      <Field
        label="Trim end (s)"
        min={c.trimStart + 0.01}
        max={c.duration}
        value={c.trimEnd}
        step={0.01}
        set={(trimEnd) => change({ trimEnd })}
      />
      <Field
        label="Playback speed"
        min={0.1}
        max={4}
        step={0.05}
        value={c.playbackRate}
        set={(playbackRate) => change({ playbackRate })}
      />
      <label className="setting">
        Playback
        <select
          value={c.behavior}
          onChange={(e) => change({ behavior: e.target.value })}
        >
          <option>Loop</option>
          <option>Hold</option>
          <option>Freeze</option>
        </select>
      </label>
      <Field
        slider
        label="Thumbnail (s)"
        max={c.duration}
        step={0.01}
        value={c.poster}
        set={(poster) => change({ poster })}
      />
      <button onClick={thumbnail}>Update thumbnail</button>
      {hero && <Toggle label="Mute background" value={muted} set={audio} />}
      {error && <small>{error}</small>}
    </>
  );
}

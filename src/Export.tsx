import type { YearRecapProject } from "./recap/scene";
import { Help } from "./Help";
import { Toggle } from "./Fields";
import { useState, useEffect, useRef, useMemo, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useProject, update } from "./store";
import { timing } from "./engine/timing";
import { currentSound } from "./engine/audio";
import {
  size,
  valid,
  probe,
  recommend,
  frameCount,
  rates,
  qualities,
} from "./export/settings";
import { audioConfig, region } from "./export/sound";
import { run } from "./export/run";
import "./export.css";
const presets = [720, 1080, 1440, 2160];
function download(url: string, name: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
}
export default function Export({
  recap,
  advanced = false,
  inline = false,
  close = () => {},
  report,
}: {
  recap?: YearRecapProject;
  advanced?: boolean;
  // Lay the settings out in the page instead of in a dialog.
  inline?: boolean;
  close?: () => void;
  report?: (running: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    controller = useRef<AbortController | null>(null);
  const grid = useProject(),
    p = recap
      ? {
          ...recap,
          format: recap.framed ? ("9:16" as const) : recap.format,
          output: { fps: recap.fps },
          grain: { enabled: true, ...recap.grain },
        }
      : grid,
    total = recap?.duration ?? timing(grid).total;
  const [resolution, setResolution] = useState(1080),
    [custom, setCustom] = useState(size(p.format, 1080)),
    [quality, setQuality] = useState<keyof typeof qualities>("High"),
    [mbps, setMbps] = useState(""),
    [audio, setAudio] = useState(true),
    [kbps, setKbps] = useState(192),
    [webm, setWebm] = useState(false),
    [range, setRange] = useState(false),
    [from, setFrom] = useState("0"),
    [to, setTo] = useState(String(total)),
    [named, setName] = useState<string>();
  const fps = p.output.fps,
    name =
      named ??
      (recap ? "Year-Recap-" : "Grid-Studio-") + p.format.replace(":", "x");
  const [support, setSupport] = useState("Checking support…"),
    [sizes, setSizes] = useState<number[]>([]),
    [message, setMessage] = useState(""),
    [file, setFile] = useState<{ url: string; name: string; bytes: number }>(),
    [job, setJob] = useState<{
      stage: string;
      done: number;
      begin: number;
      count: number;
    }>(),
    [now, setNow] = useState(0);
  const [width, height] = resolution ? size(p.format, resolution) : custom;
  const grain =
    p.grain.enabled !== false && p.grain.animated && p.grain.intensity >= 0.1;
  const include = audio && !!p.audio && !p.audio.muted;
  const settings = useMemo(
    () => ({
      width,
      height,
      fps,
      start: range ? Number(from || NaN) : 0,
      end: range ? Number(to || NaN) : total,
      bitrate: mbps
        ? Number(mbps) * 1e6
        : recommend(width, height, fps, quality, grain),
      audioRate: include ? kbps * 1000 : 0,
      webm,
    }),
    [
      width,
      height,
      fps,
      range,
      from,
      to,
      total,
      mbps,
      quality,
      grain,
      include,
      kbps,
      webm,
    ],
  );
  const count = frameCount(settings);
  const estimate =
    ((settings.bitrate + settings.audioRate) * count) / fps / 8e6;
  const format = webm ? "WebM" : "MP4";
  useEffect(() => {
    dialog.current?.showModal();
    return () => controller.current?.abort();
  }, []);
  useEffect(
    () => () => {
      if (file) URL.revokeObjectURL(file.url);
    },
    [file],
  );
  const running = !!job;
  useEffect(() => report?.(running), [running]);
  // A finished file no longer matches once the project changes.
  useEffect(() => {
    if (inline) setFile(undefined);
  }, [recap]);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(performance.now()), 400);
    return () => clearInterval(timer);
  }, [running]);
  useEffect(() => {
    let active = true;
    setSupport("Checking support…");
    async function check() {
      if (!("download" in document.createElement("a")))
        throw Error("Local download unavailable in this browser.");
      const allowed = await Promise.all(
        presets.map(async (n) => {
          const [width, height] = size(p.format, n);
          const bitrate = mbps
            ? settings.bitrate
            : recommend(width, height, fps, quality, grain);
          return probe({ ...settings, width, height, bitrate }).then(
            () => n,
            () => 0,
          );
        }),
      );
      if (!active) return;
      setSizes(allowed);
      if (!valid(settings, p.format, total))
        throw Error(
          "Check range, bitrate (1–160 Mbps) and even dimensions matching " +
            p.format +
            ".",
        );
      if (estimate > 500)
        throw Error(
          "Estimated size exceeds 500 MB. Shorten the range or reduce quality.",
        );
      await probe(settings);
      if (include && p.audio) {
        const buffer = recap ? recap.sound?.buffer : currentSound()?.buffer;
        if (!buffer)
          throw Error("Reload the soundtrack or uncheck Include audio.");
        const { length } = region(settings, p.audio, buffer.sampleRate);
        if (
          !length ||
          length > 300 * buffer.sampleRate ||
          buffer.numberOfChannels > 2
        )
          throw Error(
            "Select up to five minutes of overlapping mono or stereo music, or uncheck Include audio.",
          );
        await audioConfig(settings, buffer.sampleRate);
      }
      if (active) setSupport("");
    }
    check().catch((e) => {
      if (active) setSupport(e.message);
    });
    return () => {
      active = false;
    };
  }, [
    settings,
    p.audio,
    p.format,
    total,
    grain,
    quality,
    mbps,
    fps,
    estimate,
    include,
  ]);
  async function start() {
    const control = (controller.current = new AbortController());
    setMessage("");
    const begin = performance.now();
    setNow(begin);
    const progress = (stage: string, done: number) =>
      setJob({ stage, done, begin, count });
    progress(include ? "Preparing audio" : "Preparing media", 0);
    try {
      const blob = recap
        ? await (
            await import("./recap/export")
          ).exportRecap(recap, settings, control.signal, progress)
        : await run(grid, settings, control.signal, progress);
      control.signal.throwIfAborted();
      const url = URL.createObjectURL(blob);
      const filename =
        (name
          .replace(/[\\/:*?"<>|]/g, "-")
          .replace(/\.(mp4|webm)$/i, "")
          .trim() || "Grid-Studio") +
        "." +
        format.toLowerCase();
      setFile({ url, name: filename, bytes: blob.size });
      download(url, filename);
    } catch (e) {
      setMessage(
        control.signal.aborted
          ? "Export cancelled."
          : (e instanceof Error ? e.message : "Export failed.") +
              " Try a lower resolution, frame rate or another format.",
      );
    } finally {
      controller.current = null;
      setJob(undefined);
    }
  }
  const seconds = job ? Math.max(0, (now - job.begin) / 1000) : 0;
  const percent = job
    ? Math.min(99, Math.floor((job.done * 100) / job.count))
    : 0;
  const field = inline ? "setting" : undefined;
  const row = (label: string, control: ReactNode) => (
    <label className={field}>
      {label}
      {control}
    </label>
  );
  const fine = (
    <>
      {row(
        "Video Mbps",
        <input
          type="number"
          placeholder={"Auto · " + settings.bitrate / 1e6}
          value={mbps}
          onChange={(e) => setMbps(e.target.value)}
        />,
      )}
      {row(
        "Range",
        <select value={+range} onChange={(e) => setRange(!!+e.target.value)}>
          <option value={0}>Full composition</option>
          <option value={1}>Selected region</option>
        </select>,
      )}
      {range && (
        <>
          {row(
            "Start (s)",
            <input
              type="number"
              step=".001"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />,
          )}
          {row(
            "End (s)",
            <input
              type="number"
              step=".001"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />,
          )}
        </>
      )}
    </>
  );
  const audioQuality =
    include &&
    row(
      "Audio quality",
      <select value={kbps} onChange={(e) => setKbps(+e.target.value)}>
        {[128, 192, 256].map((n) => (
          <option key={n} value={n}>
            {n} kbps
          </option>
        ))}
      </select>,
    );
  const full = advanced || inline;
  const body = (
    <>
      <h2 id="export-title">
        {file
          ? "Export complete"
          : job
            ? "Exporting " + format
            : "Export video"}{" "}
        {inline ? <small>{p.format}</small> : <span>{p.format}</span>}
      </h2>
      {job ? (
        <>
          <p role="status">
            {job.stage} · {percent}%
          </p>
          <progress value={percent} max={100} />
          <p>
            {job.done} / {job.count} frames · {seconds.toFixed(1)} s elapsed{" "}
            {job.done > 5 && percent < 99
              ? " · ~" +
                Math.ceil((seconds * (job.count - job.done)) / job.done) +
                " s left"
              : ""}
          </p>
          <div className={inline ? "row" : undefined}>
            <button onClick={() => controller.current?.abort()}>
              Cancel export
            </button>
          </div>
        </>
      ) : file ? (
        <>
          <p>
            {file.name} · {(file.bytes / 1e6).toFixed(2)} MB · 100%
          </p>
          <div className="row">
            <button onClick={() => (inline ? setFile(undefined) : close())}>
              {inline ? "Change settings" : "Done"}
            </button>
            <button
              className="primary"
              onClick={() => download(file.url, file.name)}
            >
              Download again
            </button>
          </div>
        </>
      ) : (
        <>
          {inline && (
            <p>Your video is made in this browser. Nothing is uploaded.</p>
          )}
          <div className={inline ? "settings" : "export-fields"}>
            {full &&
              row(
                "Filename",
                <input
                  type="text"
                  value={name}
                  maxLength={100}
                  onChange={(e) => setName(e.target.value)}
                />,
              )}
            {(full ||
              webm ||
              (support && support !== "Checking support…") ||
              message) &&
              row(
                "Format",
                <select
                  value={format}
                  onChange={(e) => setWebm(e.target.value === "WebM")}
                >
                  <option>MP4</option>
                  <option>WebM</option>
                </select>,
              )}
            {inline && recap && (
              <div className="setting">
                <span className="withHelp">
                  Export framing
                  <Help name="Export framing" />
                </span>
                <select
                  aria-label="Export framing"
                  value={+recap.framed}
                  onChange={(e) => {
                    const framed = !!+e.target.value;
                    void import("./recap/player").then(({ useRecap }) =>
                      useRecap.setState(
                        framed ? { framed, format: "16:9" } : { framed },
                      ),
                    );
                  }}
                >
                  <option value="0">Native</option>
                  <option value="1">Landscape in 9:16</option>
                </select>
              </div>
            )}
            {row(
              "Resolution",
              <select
                value={resolution}
                onChange={(e) => {
                  if (!+e.target.value) setCustom([width, height]);
                  setResolution(+e.target.value);
                }}
              >
                {presets.map((n) => (
                  <option value={n} key={n} disabled={!sizes.includes(n)}>
                    {size(p.format, n).join(" × ")}
                    {!sizes.includes(n) && sizes.length ? " (unavailable)" : ""}
                  </option>
                ))}
                {full && <option value={0}>Custom</option>}
              </select>,
            )}
            {!resolution &&
              ["Width", "Height"].map((label, i) => (
                <label key={label} className={field}>
                  {label}
                  <input
                    type="number"
                    value={custom[i] || ""}
                    onChange={(e) =>
                      setCustom(
                        custom.map((v, j) => (i === j ? +e.target.value : v)),
                      )
                    }
                  />
                </label>
              ))}
            {row(
              "Frame rate",
              <select
                value={fps}
                onChange={(e) => {
                  const fps = +e.target.value;
                  if (!recap) update({ output: { ...grid.output, fps } });
                  else
                    void import("./recap/player").then(({ useRecap }) =>
                      useRecap.setState({ fps }),
                    );
                }}
              >
                {rates.map((n) => (
                  <option key={n} value={n}>
                    {n} FPS
                  </option>
                ))}
              </select>,
            )}
            <div className={field ?? "qualityField"}>
              <span className="withHelp">
                <label htmlFor="export-quality">Quality</label>
                <Help name="Quality" />
              </span>
              <select
                id="export-quality"
                value={quality}
                disabled={!!mbps}
                onChange={(e) => setQuality(e.target.value as typeof quality)}
              >
                {Object.keys(qualities).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </div>
            {advanced && fine}
            {!inline ? (
              <label className="include">
                <input
                  type="checkbox"
                  checked={include}
                  disabled={!p.audio || p.audio.muted}
                  onChange={(e) => setAudio(e.target.checked)}
                />{" "}
                Include audio{p.audio?.muted ? " (muted)" : ""}
              </label>
            ) : p.audio && !p.audio.muted ? (
              <Toggle label="Include audio" value={audio} set={setAudio} />
            ) : (
              <small>
                {p.audio
                  ? "The soundtrack is muted, so the video will be silent."
                  : "No soundtrack yet, so the video will be silent. Add one on the Import tab."}
              </small>
            )}
            {advanced && audioQuality}
          </div>
          {inline && (
            <details>
              <summary>More export settings</summary>
              <div className="settings">
                {fine}
                {audioQuality}
              </div>
            </details>
          )}
          {advanced && (
            <p>
              WebCodecs · {webm ? "VP8" : "H.264"}
              {include ? (webm ? " + Opus" : " + AAC") : " · silent"}
            </p>
          )}
          {inline && !p.photos.length ? (
            <p role="status">Add photos on the Import tab first.</p>
          ) : support || message ? (
            <p role="status">{support || message}</p>
          ) : null}
          {!support && (
            <p>
              {(count / fps).toFixed(2)} s · Estimated {estimate.toFixed(1)} MB
            </p>
          )}
          {recap?.heroSound && (
            <small>
              Background audio is preview only. Only the soundtrack can be
              exported.
            </small>
          )}
          {!inline && (
            <small>Photos, music and video stay on this device.</small>
          )}
          <div className="row">
            {!inline && <button onClick={close}>Done</button>}
            <button
              className="primary"
              disabled={!!support || !p.photos.length}
              onClick={start}
            >
              Export {format}
            </button>
          </div>
        </>
      )}
    </>
  );
  if (inline) return <div className="exportPanel">{body}</div>;
  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby="export-title"
      className="export"
      onCancel={(e) => {
        e.preventDefault();
        if (job) controller.current?.abort();
        else close();
      }}
    >
      {body}
    </dialog>,
    document.body,
  );
}

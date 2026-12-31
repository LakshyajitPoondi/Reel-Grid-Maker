import { currentSound, type Detection } from "./audio.ts";
import { useProject } from "../store.ts";
export function analyze(id: number, status: (message: string) => void) {
  return analyzeBuffer(currentSound()!.buffer, status, (patch) => {
    const { audio, timing } = useProject.getState();
    if (audio?.id === id)
      useProject.setState({
        audio: { ...audio, ...patch },
        timing:
          patch.detected && audio.auto
            ? { ...timing, bpm: patch.detected.bpm }
            : timing,
      });
  });
}
export function analyzeBuffer(
  buffer: AudioBuffer,
  status: (s: string) => void,
  update: (patch: { peaks?: Float32Array; detected?: Detection }) => void,
) {
  const worker = new Worker(new URL("./detect.worker.ts", import.meta.url), {
    type: "module",
  });
  function send(offset: number) {
    const length = buffer.length;
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => {
      const data = new Float32Array(Math.min(262144, length - offset));
      buffer.copyFromChannel(data, i, offset);
      return data;
    });
    worker.postMessage(
      { channels, offset, length, rate: buffer.sampleRate },
      channels.map((c) => c.buffer),
    );
    status("Analyzing " + Math.floor((90 * offset) / length) + "%");
  }
  worker.onerror = () => {
    worker.terminate();
    status("Analysis failed. Set BPM manually.");
  };
  worker.onmessage = ({ data }) => {
    if (data.next) return send(data.next);
    if (data.peaks) {
      update({ peaks: data.peaks });
      status("Matching beats…");
      return;
    }
    worker.terminate();
    const detected: Detection | undefined = data.result;
    if (!detected) {
      status("No steady pulse found. Set BPM manually.");
      return;
    }
    update({ detected });
    status("");
  };
  send(0);
  return () => worker.terminate();
}

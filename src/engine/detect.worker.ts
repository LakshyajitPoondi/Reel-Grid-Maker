import { addPeaks, analyzer, detect } from "./analysis.ts";
let analysis: ReturnType<typeof analyzer>, peaks: Float32Array;
self.onmessage = ({ data }) => {
  const { rate, length, offset, channels } = data;
  if (!offset) {
    analysis = analyzer(rate, length);
    peaks = new Float32Array(Math.min(65536, Math.ceil((length / rate) * 150)));
  }
  for (const samples of channels) addPeaks(samples, peaks, offset, length);
  analysis.push(channels);
  const next = offset + channels[0].length;
  if (next < length) self.postMessage({ next });
  else {
    self.postMessage({ peaks }, { transfer: [peaks.buffer] });
    self.postMessage({ result: detect(analysis.flux) });
  }
};

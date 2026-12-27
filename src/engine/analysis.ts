export function addPeaks(
  samples: Float32Array,
  peaks: Float32Array,
  offset = 0,
  length = samples.length,
) {
  const scale = peaks.length / length;
  for (let i = 0; i < samples.length; i++) {
    const j = Math.floor((i + offset) * scale);
    peaks[j] = Math.max(peaks[j], Math.abs(samples[i]));
  }
}
import type { Detection } from "./audio.ts";

const hz = 200;
// Reduce PCM to 5 ms frames of bass, midrange and high frequency energy.
export function analyzer(rate: number, length: number) {
  const flux = new Float32Array(Math.ceil((length * hz) / rate));
  const bass = 1 - Math.exp((-2 * Math.PI * 160) / rate),
    mid = 1 - Math.exp((-2 * Math.PI * 2400) / rate);
  let low = 0,
    band = 0,
    index = 0,
    frame = 0;
  const energy = [0, 0, 0],
    last = [0, 0, 0];
  function push(channels: Float32Array[]) {
    for (let i = 0; i < channels[0].length; i++) {
      let sample = 0;
      for (let c = 0; c < channels.length; c++) sample += channels[c][i];
      sample /= channels.length;
      low += bass * (sample - low);
      band += mid * (sample - band);
      energy[0] += low * low;
      energy[1] += (band - low) ** 2;
      energy[2] += (sample - band) ** 2;
      if (++index * hz >= (frame + 1) * rate) {
        for (let k = 0; k < 3; k++) {
          const value = Math.log1p(50 * Math.sqrt((energy[k] * hz) / rate));
          flux[frame] += Math.max(0, value - last[k]) * (k === 0 ? 1.5 : 1);
          last[k] = value;
          energy[k] = 0;
        }
        frame++;
      }
    }
  }
  return { push, flux };
}
export function detect(flux: Float32Array): Detection | undefined {
  let max = 0;
  for (const v of flux) max = Math.max(max, v);
  if (max < 0.01) return;
  const peaks: number[] = [],
    pulse = new Float32Array(flux.length);
  let power = 0;
  for (let i = 0; i < flux.length; i++) {
    const v = flux[i];
    if (v < max * 0.055) continue;
    let avg = 0,
      local = true;
    for (
      let j = Math.max(0, i - 12);
      j <= Math.min(i + 12, flux.length - 1);
      j++
    ) {
      if (flux[j] > v || (flux[j] === v && j < i)) {
        local = false;
        break;
      }
      avg += flux[j];
    }
    if (!local || v < avg * 0.105) continue;
    peaks.push(i);
    const weight = Math.sqrt(v / max);
    for (let j = -5; j <= 5; j++)
      if (i + j >= 0 && i + j < pulse.length)
        pulse[i + j] = weight * (1 - Math.abs(j) / 6);
    power += weight * weight;
  }
  if (peaks.length < 4) return;
  // Sparse autocorrelation. Reward repeated periods and penalize octave errors.
  function corr(lag: number) {
    let sum = 0;
    for (const i of peaks) sum += pulse[i] * (pulse[i + lag] ?? 0);
    return sum / power;
  }
  let period = 0,
    best = -1;
  for (let lag = 50; lag <= 300; lag++) {
    const score =
      corr(lag) +
      0.36 * corr(2 * lag) +
      0.16 * corr(3 * lag) -
      0.2 * corr(Math.round(lag / 2));
    if (score > best) {
      best = score;
      period = lag;
    }
  }
  // Fit phase against nearby onsets, then track both directions through tempo variation.
  function nearest(target: number, radius: number) {
    let hit = -1,
      score = 0;
    for (
      let i = Math.max(0, Math.floor(target - radius));
      i <= Math.min(pulse.length - 1, target + radius);
      i++
    ) {
      if (
        pulse[i] <= 0 ||
        pulse[i] < (pulse[i - 1] ?? 0) ||
        pulse[i] < (pulse[i + 1] ?? 0)
      )
        continue;
      const s = pulse[i] * (1 - (0.75 * Math.abs(i - target)) / radius);
      if (s > score) {
        score = s;
        hit = i;
      }
    }
    return hit;
  }
  let anchor = peaks[0],
    alignment = -1;
  for (
    let k = 0;
    k < peaks.length;
    k += Math.max(1, Math.floor(peaks.length / 128))
  ) {
    const i = peaks[k];
    let score = 0;
    for (let b = -8; b <= 8; b++) {
      const target = i + b * period,
        j = nearest(target, 0.1 * period);
      if (j >= 0)
        score += pulse[j] * (1 - Math.abs(j - target) / (0.12 * period));
    }
    if (score > alignment) {
      alignment = score;
      anchor = i;
    }
  }
  let hits = 1,
    precision = 1;
  function trace(dir: number) {
    const times: number[] = [];
    let step = period,
      pos = anchor,
      misses = 0;
    while (true) {
      const target = pos + step * dir;
      if (
        target < peaks[0] - period * 0.2 ||
        target > peaks.at(-1)! + period * 0.2
      )
        break;
      const match = nearest(target, step * 0.19);
      if (match >= 0) {
        precision += Math.max(0, 1 - Math.abs(target - match) / (0.16 * step));
        hits++;
        if (!misses)
          step = Math.min(
            period * 1.22,
            Math.max(period * 0.78, 0.7 * step + 0.3 * Math.abs(match - pos)),
          );
        misses = 0;
        pos = match;
      } else {
        pos = target;
        if (++misses >= 3) step = period;
      }
      times.push(pos);
    }
    return times;
  }
  const frames = [...trace(-1).reverse(), anchor, ...trace(1)];
  if (frames.length < 2 || hits < 2) return;
  const coverage = hits / frames.length;
  const confidence =
    Math.min(1, best / 1.35) * coverage * 0.5 +
    (0.5 * precision) / frames.length;
  const measured = (frames.at(-1)! - frames[0]) / (frames.length - 1);
  const bpm = Math.max(
    40,
    Math.min(240, Math.round((60000 * hz) / measured) / 1000),
  );
  return {
    bpm,
    confidence: confidence * Math.min(1, hits / 8),
    markers: frames.map((t) => Math.max(0, t / hz)),
  };
}

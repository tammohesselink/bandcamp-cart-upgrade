import { describe, it, expect } from 'vitest';
import {
  WAVEFORM_SAMPLE_RATE,
  WAVEFORM_TYPICAL_HEIGHT,
  computeWaveform,
  decodeWaveform,
  encodeWaveform,
  waveformBars,
} from '../src/waveform';

// Audio made of `stretch` seconds of a sine per entry, at the waveform's
// sample rate: [frequency in Hz, RMS] (0 for silence).
const STRETCH = 0.25;
function tones(...parts: [number, number][]): Float32Array {
  const perStretch = STRETCH * WAVEFORM_SAMPLE_RATE;
  const samples = new Float32Array(parts.length * perStretch);
  parts.forEach(([frequency, rms], part) => {
    for (let i = 0; i < perStretch; i++) {
      const t = (part * perStretch + i) / WAVEFORM_SAMPLE_RATE;
      samples[part * perStretch + i] = rms * Math.SQRT2 * Math.sin(2 * Math.PI * frequency * t);
    }
  });
  return samples;
}

// A waveform with one peak per part of `tones`.
function waveformOf(channels: Float32Array[]) {
  const parts = Math.round(channels[0]!.length / (STRETCH * WAVEFORM_SAMPLE_RATE));
  return computeWaveform(channels, WAVEFORM_SAMPLE_RATE, parts);
}

describe('computeWaveform', () => {
  it('scales so the loudest stretch is 1 and the typical one sits at the typical height', () => {
    // RMS 0.5, 0.25, 0.25, 0.125, 0.25 -> median 0.25.
    const samples = tones([1000, 0.5], [1000, 0.25], [1000, 0.25], [1000, 0.125], [1000, 0.25]);
    const { peaks, seconds } = waveformOf([samples]);
    expect(peaks[0]).toBeCloseTo(1, 2);
    expect(peaks[1]).toBeCloseTo(WAVEFORM_TYPICAL_HEIGHT, 2);
    expect(peaks[3]!).toBeLessThan(peaks[1]!);
    expect(seconds).toBeCloseTo(5 * STRETCH);
  });

  it('draws a bassline lower than mid-range sound of the same energy', () => {
    // Equal RMS: a 50 Hz bassline, and sound at 1 kHz, where the ear hears best.
    const { peaks } = waveformOf([tones([50, 0.5], [1000, 0.5], [1000, 0.5])]);
    expect(peaks[1]).toBeCloseTo(1, 2);
    expect(peaks[0]!).toBeLessThan(0.2);
  });

  it('stretches out small differences in a track of near equal loudness', () => {
    const { peaks } = waveformOf([tones([1000, 0.5], [1000, 0.45], [1000, 0.45], [1000, 0.45])]);
    expect(peaks[0]).toBeCloseTo(1, 2);
    expect(peaks[1]!).toBeLessThan(0.75);
  });

  it('lifts the quiet parts of a dynamic track', () => {
    // RMS 0.5, then 0.05 for most of it: drawn as power or RMS, 0.05 barely shows.
    const { peaks } = waveformOf([tones([1000, 0.5], [1000, 0.05], [1000, 0.05], [1000, 0.05])]);
    expect(peaks[1]!).toBeGreaterThan(0.3);
  });

  it('shows a quieter stretch lower even when its loudest samples are as loud', () => {
    // Both stretches hit full scale once; the second is otherwise much quieter.
    const samples = tones([1000, 0.5], [1000, 0.05]);
    samples[samples.length - 100] = 1;
    const { peaks } = waveformOf([samples]);
    expect(peaks[0]).toBe(1);
    expect(peaks[1]!).toBeLessThan(0.6);
  });

  it('takes all channels into account', () => {
    const left = tones([1000, 0.25], [1000, 0]);
    const right = tones([1000, 0], [1000, 0.5]);
    const { peaks } = waveformOf([left, right]);
    expect(peaks[1]).toBe(1);
    expect(peaks[0]!).toBeGreaterThan(0.1);
    expect(peaks[0]!).toBeLessThan(1);
  });

  it('lifts a quiet track with one loud moment instead of flattening it', () => {
    // One stretch at full scale, the other nine at 0.03 of it.
    const parts: [number, number][] = Array.from({ length: 10 }, () => [1000, 0.015]);
    parts[0] = [1000, 0.5];
    const { peaks } = waveformOf([tones(...parts)]);
    expect(peaks[0]).toBeCloseTo(1, 2);
    expect(peaks[5]!).toBeGreaterThan(0.1);
  });

  it('draws the levels as they are when most of the track is at the loudest level', () => {
    const { peaks } = waveformOf([tones([1000, 0.5], [1000, 0.5], [1000, 0.5], [1000, 0.45])]);
    expect(peaks[3]).toBeCloseTo(0.9, 2);
  });

  it('leaves silent intros out of the typical loudness', () => {
    // A silent half, then a loud stretch and three at half its RMS.
    const samples = tones(
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [1000, 0.5],
      [1000, 0.25],
      [1000, 0.25],
      [1000, 0.25]
    );
    const { peaks } = waveformOf([samples]);
    expect(peaks[0]).toBe(0);
    expect(peaks[5]).toBeCloseTo(WAVEFORM_TYPICAL_HEIGHT, 2);
  });

  it('gives silence all zeros', () => {
    const { peaks } = computeWaveform([new Float32Array(100)], 10, 5);
    expect(Array.from(peaks)).toEqual([0, 0, 0, 0, 0]);
  });

  it('copes with fewer samples than peaks', () => {
    const { peaks } = computeWaveform([new Float32Array([0.5, -1])], WAVEFORM_SAMPLE_RATE, 4);
    expect(peaks.length).toBe(4);
    expect(Math.max(...peaks)).toBe(1);
  });

  it('covers no time for no audio', () => {
    expect(computeWaveform([new Float32Array(0)], 8000).seconds).toBe(0);
  });
});

describe('waveformBars', () => {
  const waveform = {
    peaks: new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]),
    seconds: 8,
  };

  it('takes the loudest peak under each bar', () => {
    expect(Array.from(waveformBars(waveform, 8, 4))).toEqual([0.2, 0.4, 0.6, 0.8].map(Math.fround));
  });

  it('stretches peaks over more bars than there are peaks', () => {
    const bars = waveformBars(waveform, 8, 16);
    expect(bars[0]).toBeCloseTo(0.1);
    expect(bars[15]).toBeCloseTo(0.8);
  });

  it('leaves the part of a track past the downloaded audio flat', () => {
    // Only the first 8 s of a 16 s track was downloaded.
    const bars = Array.from(waveformBars(waveform, 16, 4));
    expect(bars[0]).toBeCloseTo(0.4);
    expect(bars[1]).toBeCloseTo(0.8);
    expect(bars.slice(2)).toEqual([0, 0]);
  });

  it('spreads over the audio when the listed length is shorter or unknown', () => {
    expect(Array.from(waveformBars(waveform, 7, 2))).toEqual(
      Array.from(waveformBars(waveform, 8, 2))
    );
    expect(Array.from(waveformBars(waveform, NaN, 2))).toEqual(
      Array.from(waveformBars(waveform, 8, 2))
    );
  });
});

describe('encodeWaveform / decodeWaveform', () => {
  it('round-trips to within a byte of precision', () => {
    const waveform = { peaks: new Float32Array([0, 0.25, 0.5, 1]), seconds: 123.4 };
    const decoded = decodeWaveform(JSON.parse(JSON.stringify(encodeWaveform(waveform))))!;
    expect(decoded.seconds).toBe(123.4);
    decoded.peaks.forEach((value, i) => expect(value).toBeCloseTo(waveform.peaks[i]!, 2));
  });

  it('rejects anything that is not a stored waveform', () => {
    expect(decodeWaveform(undefined)).toBeNull();
    expect(decodeWaveform({ peaks: 'AAAA' })).toBeNull();
    expect(decodeWaveform({ peaks: '', seconds: 10 })).toBeNull();
    expect(decodeWaveform({ peaks: '%%%', seconds: 10 })).toBeNull();
    expect(decodeWaveform({ peaks: 'AAAA', seconds: 0 })).toBeNull();
  });
});

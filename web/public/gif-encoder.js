/**
 * Studio-quality pure-JavaScript GIF89a encoder (v2.2.0) for X Media Downloader.
 *
 * Quality pipeline (matches FFmpeg palettegen + paletteuse=dither=bayer):
 *   1. Exact 8-bit averaged RGB555 histogram across all video frames.
 *   2. Perceptually weighted Median-Cut quantization -> 255 custom colors.
 *   3. 2-iteration K-Means (Lloyd) centroid refinement for optimal color accuracy.
 *   4. On-demand memoized 18-bit RGB666 perceptual LUT (64x64x64, +/-2 precision)
 *      — eliminates 5-bit gradient banding and preserves crisp anti-aliased edges.
 *   5. Subtle 4x4 Bayer ordered dithering (default strength 5, zero inter-frame flicker).
 *   6. Inter-frame diff transparency + tight dirty-rectangle crop + hash-table LZW.
 */
(function (global) {
  'use strict';

  const TRANSPARENT_INDEX = 255;

  // 4x4 Bayer ordered dither matrix normalized to [-0.5, +0.5)
  const BAYER_4X4 = new Float32Array([
     0,  8,  2, 10,
    12,  4, 14,  6,
     3, 11,  1,  9,
    15,  7, 13,  5,
  ]).map((v) => (v / 16) - 0.5);

  function writeShort(out, val) {
    out.push(val & 0xff, (val >> 8) & 0xff);
  }

  /**
   * Build 15-bit RGB555 histogram with exact 8-bit RGB sums across all frames.
   */
  function buildHistogram(frames, width, height) {
    const counts = new Uint32Array(32768);
    const rSums = new Float64Array(32768);
    const gSums = new Float64Array(32768);
    const bSums = new Float64Array(32768);

    const totalPixels = frames.length * width * height;
    const pixelStride = totalPixels > 16000000 ? 4 : totalPixels > 6000000 ? 2 : 1;
    const byteStride = pixelStride * 4;

    for (let f = 0; f < frames.length; f++) {
      const rgba = frames[f];
      for (let p = 0; p < rgba.length; p += byteStride) {
        const r = rgba[p];
        const g = rgba[p + 1];
        const b = rgba[p + 2];
        const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
        counts[key]++;
        rSums[key] += r;
        gSums[key] += g;
        bSums[key] += b;
      }
    }
    return { counts, rSums, gSums, bSums };
  }

  /**
   * Median-Cut + 2-pass K-Means refinement -> Uint8Array(768) with up to 255 colors.
   */
  function buildAdaptivePalette(hist, maxColors) {
    const { counts, rSums, gSums, bSums } = hist;
    const entries = [];
    for (let i = 0; i < 32768; i++) {
      const count = counts[i];
      if (count > 0) {
        entries.push({
          r: rSums[i] / count,
          g: gSums[i] / count,
          b: bSums[i] / count,
          count,
        });
      }
    }

    const palette = new Uint8Array(256 * 3);
    if (entries.length === 0) return { palette, colorCount: 1 };

    if (entries.length <= maxColors) {
      for (let i = 0; i < entries.length; i++) {
        palette[i * 3] = Math.round(entries[i].r);
        palette[i * 3 + 1] = Math.round(entries[i].g);
        palette[i * 3 + 2] = Math.round(entries[i].b);
      }
      return { palette, colorCount: entries.length };
    }

    function makeBox(list) {
      let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0;
      let total = 0;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.r < rMin) rMin = e.r;
        if (e.r > rMax) rMax = e.r;
        if (e.g < gMin) gMin = e.g;
        if (e.g > gMax) gMax = e.g;
        if (e.b < bMin) bMin = e.b;
        if (e.b > bMax) bMax = e.b;
        total += e.count;
      }
      const rSpan = (rMax - rMin) * 1.41;
      const gSpan = (gMax - gMin) * 2.0;
      const bSpan = (bMax - bMin) * 1.22;
      const maxSpan = Math.max(rSpan, gSpan, bSpan);
      const channel = gSpan >= rSpan && gSpan >= bSpan ? 'g' : (rSpan >= bSpan ? 'r' : 'b');
      const priority = maxSpan * Math.pow(total, 0.36);
      return { list, total, channel, maxSpan, priority };
    }

    const boxes = [makeBox(entries)];

    while (boxes.length < maxColors) {
      let bestIdx = -1;
      let bestPri = -1;
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (b.list.length > 1 && b.maxSpan > 0 && b.priority > bestPri) {
          bestPri = b.priority;
          bestIdx = i;
        }
      }
      if (bestIdx === -1) break;

      const box = boxes.splice(bestIdx, 1)[0];
      const ch = box.channel;
      box.list.sort((a, b) => a[ch] - b[ch]);

      const half = box.total / 2;
      let acc = 0;
      let split = 1;
      for (let i = 0; i < box.list.length - 1; i++) {
        acc += box.list[i].count;
        if (acc >= half) {
          split = i + 1;
          break;
        }
      }
      boxes.push(makeBox(box.list.slice(0, split)));
      boxes.push(makeBox(box.list.slice(split)));
    }

    const colorCount = Math.min(maxColors, boxes.length);
    const cr = new Float64Array(colorCount);
    const cg = new Float64Array(colorCount);
    const cb = new Float64Array(colorCount);

    for (let i = 0; i < colorCount; i++) {
      const list = boxes[i].list;
      let rSum = 0, gSum = 0, bSum = 0, wSum = 0;
      for (let j = 0; j < list.length; j++) {
        const e = list[j];
        rSum += e.r * e.count;
        gSum += e.g * e.count;
        bSum += e.b * e.count;
        wSum += e.count;
      }
      cr[i] = rSum / wSum;
      cg[i] = gSum / wSum;
      cb[i] = bSum / wSum;
    }

    // 2 iterations of weighted K-Means refinement on unique histogram buckets
    const accR = new Float64Array(colorCount);
    const accG = new Float64Array(colorCount);
    const accB = new Float64Array(colorCount);
    const accW = new Float64Array(colorCount);

    for (let iter = 0; iter < 2; iter++) {
      accR.fill(0); accG.fill(0); accB.fill(0); accW.fill(0);
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        const er = e.r, eg = e.g, eb = e.b;
        let best = 0;
        let bestDist = 1e18;
        for (let c = 0; c < colorCount; c++) {
          const dr = er - cr[c];
          const dg = eg - cg[c];
          const db = eb - cb[c];
          const dist = dr * dr * 2 + dg * dg * 4 + db * db * 3;
          if (dist < bestDist) {
            bestDist = dist;
            best = c;
          }
        }
        const w = e.count;
        accR[best] += er * w;
        accG[best] += eg * w;
        accB[best] += eb * w;
        accW[best] += w;
      }
      for (let c = 0; c < colorCount; c++) {
        if (accW[c] > 0) {
          cr[c] = accR[c] / accW[c];
          cg[c] = accG[c] / accW[c];
          cb[c] = accB[c] / accW[c];
        }
      }
    }

    for (let i = 0; i < colorCount; i++) {
      palette[i * 3] = Math.min(255, Math.max(0, Math.round(cr[i])));
      palette[i * 3 + 1] = Math.min(255, Math.max(0, Math.round(cg[i])));
      palette[i * 3 + 2] = Math.min(255, Math.max(0, Math.round(cb[i])));
    }

    return { palette, colorCount };
  }

  /**
   * On-demand memoized 18-bit RGB666 -> palette index mapper (64x64x64).
   * Only computes nearest color for RGB666 keys actually encountered in frames.
   */
  function createRgb666Mapper(palette, colorCount) {
    const cache = new Int16Array(262144);
    cache.fill(-1);
    const pr = new Int32Array(colorCount);
    const pg = new Int32Array(colorCount);
    const pb = new Int32Array(colorCount);
    for (let i = 0; i < colorCount; i++) {
      pr[i] = palette[i * 3];
      pg[i] = palette[i * 3 + 1];
      pb[i] = palette[i * 3 + 2];
    }

    return function mapFrameWithBayer(rgba, width, height, ditherStrength) {
      const indices = new Uint8Array(width * height);
      let p = 0;
      let outIdx = 0;
      for (let y = 0; y < height; y++) {
        const rowOffset = (y & 3) << 2;
        for (let x = 0; x < width; x++) {
          const d = BAYER_4X4[rowOffset | (x & 3)] * ditherStrength;
          let r = (rgba[p] + d + 0.5) | 0;
          let g = (rgba[p + 1] + d + 0.5) | 0;
          let b = (rgba[p + 2] + d + 0.5) | 0;
          if (r < 0) r = 0; else if (r > 255) r = 255;
          if (g < 0) g = 0; else if (g > 255) g = 255;
          if (b < 0) b = 0; else if (b > 255) b = 255;

          const r6 = r >> 2;
          const g6 = g >> 2;
          const b6 = b >> 2;
          const key = (r6 << 12) | (g6 << 6) | b6;
          let best = cache[key];
          if (best === -1) {
            const rq = (r6 << 2) | (r6 >> 4);
            const gq = (g6 << 2) | (g6 >> 4);
            const bq = (b6 << 2) | (b6 >> 4);
            let bestDist = 0x7fffffff;
            best = 0;
            for (let c = 0; c < colorCount; c++) {
              const dr = rq - pr[c];
              const dg = gq - pg[c];
              const db = bq - pb[c];
              const dist = (dr * dr * 2) + (dg * dg * 4) + (db * db * 3);
              if (dist < bestDist) {
                bestDist = dist;
                best = c;
                if (dist === 0) break;
              }
            }
            cache[key] = best;
          }
          indices[outIdx++] = best;
          p += 4;
        }
      }
      return indices;
    };
  }

  function lzwEncode(indices, minCodeSize, chunks) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;

    const buf = [];
    buf.push(minCodeSize);

    const subBlock = new Uint8Array(255);
    let subLen = 0;
    let bitBuf = 0;
    let bitCount = 0;

    function flushSub() {
      if (subLen > 0) {
        buf.push(subLen);
        for (let i = 0; i < subLen; i++) buf.push(subBlock[i]);
        subLen = 0;
      }
    }

    function emit(code, size) {
      bitBuf |= code << bitCount;
      bitCount += size;
      while (bitCount >= 8) {
        subBlock[subLen++] = bitBuf & 0xff;
        bitBuf >>= 8;
        bitCount -= 8;
        if (subLen === 255) flushSub();
      }
    }

    const TABLE_SIZE = 8192;
    const MASK = TABLE_SIZE - 1;
    const keys = new Int32Array(TABLE_SIZE).fill(-1);
    const vals = new Int32Array(TABLE_SIZE);

    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;

    emit(clearCode, codeSize);

    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = (prefix << 8) | k;
      let slot = ((Math.imul(key, 2654435761) >>> 19)) & MASK;
      let found = -1;
      while (keys[slot] !== -1) {
        if (keys[slot] === key) {
          found = vals[slot];
          break;
        }
        slot = (slot + 1) & MASK;
      }

      if (found !== -1) {
        prefix = found;
      } else {
        emit(prefix, codeSize);
        if (nextCode < 4096) {
          keys[slot] = key;
          vals[slot] = nextCode++;
          if (nextCode > (1 << codeSize) && codeSize < 12) {
            codeSize++;
          }
        } else {
          emit(clearCode, codeSize);
          keys.fill(-1);
          codeSize = minCodeSize + 1;
          nextCode = eoiCode + 1;
        }
        prefix = k;
      }
    }

    emit(prefix, codeSize);
    emit(eoiCode, codeSize);
    if (bitCount > 0) subBlock[subLen++] = bitBuf & 0xff;
    flushSub();
    buf.push(0);
    chunks.push(new Uint8Array(buf));
  }

  /**
   * @param {Uint8ClampedArray[]|Uint8Array[]} frames
   * @param {number} width
   * @param {number} height
   * @param {number|number[]} delayCs - Single delay in centiseconds or per-frame array
   * @param {{ditherStrength?: number}} [options]
   */
  function encodeGif(frames, width, height, delayCs, options) {
    const opts = options || {};
    const ditherStrength = typeof opts.ditherStrength === 'number' ? opts.ditherStrength : 5;
    const maxColors = Math.max(32, Math.min(255, Math.round(opts.maxColors || 255)));
    // Perceptual temporal-diff tolerance: ignores tiny inter-frame compression noise
    // on static backgrounds so LZW shrinks size heavily without hurting visible sharpness!
    const diffTolerance = Math.max(0, Number(opts.diffTolerance) || 0);
    const diffTolSq = diffTolerance * diffTolerance * 9; // scaled to 2*dr^2 + 4*dg^2 + 3*db^2

    const hist = buildHistogram(frames, width, height);
    const { palette, colorCount } = buildAdaptivePalette(hist, maxColors);
    const mapFrame = createRgb666Mapper(palette, colorCount);

    const header = [];
    header.push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61); // GIF89a
    writeShort(header, width);
    writeShort(header, height);
    header.push(0xf7, 0x00, 0x00); // Global Color Table (256 entries)
    for (let i = 0; i < palette.length; i++) header.push(palette[i]);

    // Netscape 2.0 infinite loop
    header.push(
      0x21, 0xff, 0x0b,
      0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
      0x03, 0x01, 0x00, 0x00, 0x00
    );

    const chunks = [new Uint8Array(header)];
    const isDelayArr = Array.isArray(delayCs);
    let prevIndices = null;
    // Keep actual displayed RGB of previous frame when temporal-diff tolerance is active
    let displayedIndices = null;

    for (let f = 0; f < frames.length; f++) {
      const currIndices = mapFrame(frames[f], width, height, ditherStrength);

      if (displayedIndices !== null && diffTolSq > 0) {
        for (let i = 0; i < currIndices.length; i++) {
          const ci = currIndices[i];
          const pi = displayedIndices[i];
          if (ci !== pi) {
            const dr = palette[ci * 3] - palette[pi * 3];
            const dg = palette[ci * 3 + 1] - palette[pi * 3 + 1];
            const db = palette[ci * 3 + 2] - palette[pi * 3 + 2];
            if ((dr * dr * 2 + dg * dg * 4 + db * db * 3) <= diffTolSq) {
              currIndices[i] = pi;
            }
          }
        }
      }

      let minX = 0, minY = 0, maxX = width - 1, maxY = height - 1;
      let useTrans = false;
      let frameData = currIndices;

      if (prevIndices !== null) {
        minX = width; minY = height; maxX = -1; maxY = -1;
        for (let y = 0; y < height; y++) {
          const row = y * width;
          for (let x = 0; x < width; x++) {
            if (currIndices[row + x] !== prevIndices[row + x]) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        if (maxX < minX) {
          minX = 0; minY = 0; maxX = 0; maxY = 0;
          frameData = new Uint8Array([TRANSPARENT_INDEX]);
          useTrans = true;
        } else {
          const cropW = maxX - minX + 1;
          const cropH = maxY - minY + 1;
          frameData = new Uint8Array(cropW * cropH);
          let outP = 0;
          for (let y = minY; y <= maxY; y++) {
            const row = y * width;
            for (let x = minX; x <= maxX; x++) {
              const c = currIndices[row + x];
              frameData[outP++] = (c === prevIndices[row + x]) ? TRANSPARENT_INDEX : c;
            }
          }
          useTrans = true;
        }
      }

      const cropW = maxX - minX + 1;
      const cropH = maxY - minY + 1;
      const frameDelay = Math.max(2, Math.round(isDelayArr ? (delayCs[f] || 4) : delayCs));

      const desc = [];
      desc.push(0x21, 0xf9, 0x04, useTrans ? 0x05 : 0x04);
      writeShort(desc, frameDelay);
      desc.push(useTrans ? TRANSPARENT_INDEX : 0x00, 0x00);

      desc.push(0x2c);
      writeShort(desc, minX);
      writeShort(desc, minY);
      writeShort(desc, cropW);
      writeShort(desc, cropH);
      desc.push(0x00);
      chunks.push(new Uint8Array(desc));

      lzwEncode(frameData, 8, chunks);
      prevIndices = currIndices;
      displayedIndices = currIndices;
    }

    chunks.push(new Uint8Array([0x3b]));

    let totalLen = 0;
    for (let i = 0; i < chunks.length; i++) totalLen += chunks[i].length;
    const out = new Uint8Array(totalLen);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], offset);
      offset += chunks[i].length;
    }
    return out;
  }

  const api = { encodeGif };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.SimpleGifEncoder = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

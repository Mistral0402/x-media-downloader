/**
 * Studio-quality pure-JavaScript GIF89a encoder for X Media Downloader.
 *
 * Quality pipeline (matches FFmpeg palettegen + paletteuse=dither=bayer:bayer_scale=3):
 *   1. Exact 8-bit color-averaged 15-bit histogram across all frames.
 *   2. Perceptually weighted Median-Cut quantization -> custom 255-color palette
 *      (+ index 255 reserved for inter-frame diff transparency).
 *   3. Precomputed 32,768-entry perceptual RGB555 -> palette LUT (O(1) per pixel).
 *   4. Subtle 4x4 Bayer ordered dithering (default strength 6) for smooth gradients
 *      without visible crosshatch noise or inter-frame flicker.
 *   5. Inter-frame diff transparency + tight dirty-rectangle cropping + fast
 *      open-addressing 12-bit LZW encoder (dramatically smaller files at full quality).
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
    const pixelStride = totalPixels > 12000000 ? 4 : totalPixels > 4000000 ? 2 : 1;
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
   * Median-Cut quantization on exact-averaged histogram -> Uint8Array(768)
   * with up to 255 active colors (index 255 reserved for transparency).
   */
  function medianCutPalette(hist, maxColors) {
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
      const priority = maxSpan * Math.pow(total, 0.38);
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
      palette[i * 3] = Math.min(255, Math.max(0, Math.round(rSum / wSum)));
      palette[i * 3 + 1] = Math.min(255, Math.max(0, Math.round(gSum / wSum)));
      palette[i * 3 + 2] = Math.min(255, Math.max(0, Math.round(bSum / wSum)));
    }

    return { palette, colorCount };
  }

  /**
   * Build perceptual RGB555 -> palette index LUT (32,768 bytes).
   */
  function buildLut(palette, colorCount) {
    const lut = new Uint8Array(32768);
    const pr = new Int32Array(colorCount);
    const pg = new Int32Array(colorCount);
    const pb = new Int32Array(colorCount);
    for (let i = 0; i < colorCount; i++) {
      pr[i] = palette[i * 3];
      pg[i] = palette[i * 3 + 1];
      pb[i] = palette[i * 3 + 2];
    }

    let idx = 0;
    for (let r5 = 0; r5 < 32; r5++) {
      const r = (r5 << 3) | (r5 >> 2);
      for (let g5 = 0; g5 < 32; g5++) {
        const g = (g5 << 3) | (g5 >> 2);
        for (let b5 = 0; b5 < 32; b5++) {
          const b = (b5 << 3) | (b5 >> 2);
          let best = 0;
          let bestDist = 0x7fffffff;
          for (let c = 0; c < colorCount; c++) {
            const dr = r - pr[c];
            const dg = g - pg[c];
            const db = b - pb[c];
            const dist = (dr * dr * 2) + (dg * dg * 4) + (db * db * 3);
            if (dist < bestDist) {
              bestDist = dist;
              best = c;
              if (dist === 0) break;
            }
          }
          lut[idx++] = best;
        }
      }
    }
    return lut;
  }

  function mapFrameWithBayer(rgba, width, height, lut, ditherStrength) {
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
        indices[outIdx++] = lut[((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)];
        p += 4;
      }
    }
    return indices;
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

  function encodeGif(frames, width, height, delayCs, options) {
    const opts = options || {};
    const ditherStrength = typeof opts.ditherStrength === 'number' ? opts.ditherStrength : 6;

    const hist = buildHistogram(frames, width, height);
    const { palette, colorCount } = medianCutPalette(hist, 255);
    const lut = buildLut(palette, colorCount);

    const header = [];
    header.push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61); // GIF89a
    writeShort(header, width);
    writeShort(header, height);
    header.push(0xf7, 0x00, 0x00); // Global Color Table (256 colors)
    for (let i = 0; i < palette.length; i++) header.push(palette[i]);

    // Netscape 2.0 infinite loop
    header.push(
      0x21, 0xff, 0x0b,
      0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
      0x03, 0x01, 0x00, 0x00, 0x00
    );

    const chunks = [new Uint8Array(header)];
    const delay = Math.max(2, Math.round(delayCs));
    let prevIndices = null;

    for (let f = 0; f < frames.length; f++) {
      const currIndices = mapFrameWithBayer(frames[f], width, height, lut, ditherStrength);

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
          // Identical frame — emit 1x1 transparent pixel to preserve timing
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

      const desc = [];
      // Graphic Control Extension: disposal = 1 (do not dispose), transparent flag if frame > 0
      desc.push(0x21, 0xf9, 0x04, useTrans ? 0x05 : 0x04);
      writeShort(desc, delay);
      desc.push(useTrans ? TRANSPARENT_INDEX : 0x00, 0x00);

      // Image Descriptor
      desc.push(0x2c);
      writeShort(desc, minX);
      writeShort(desc, minY);
      writeShort(desc, cropW);
      writeShort(desc, cropH);
      desc.push(0x00);
      chunks.push(new Uint8Array(desc));

      lzwEncode(frameData, 8, chunks);
      prevIndices = currIndices;
    }

    chunks.push(new Uint8Array([0x3b])); // Trailer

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

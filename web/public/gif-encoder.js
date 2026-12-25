/**
 * Minimal pure-JavaScript GIF89a encoder for Static/GitHub-Pages fallback mode.
 * Uses a fast 3-3-2 / popularity adaptive 256-color palette + LZW compression.
 * Zero external dependencies and zero SharedArrayBuffer/COOP requirements.
 */
(function (global) {
  'use strict';

  function writeShort(out, val) {
    out.push(val & 0xff, (val >> 8) & 0xff);
  }

  function buildPalette(rgba) {
    // 6x6x6 web-safe uniform cube (216) + 40 grayscale shades = 256 colors (fast & zero-flicker)
    const palette = new Uint8Array(256 * 3);
    let idx = 0;
    for (let r = 0; r < 6; r++) {
      for (let g = 0; g < 6; g++) {
        for (let b = 0; b < 6; b++) {
          palette[idx++] = Math.round((r * 255) / 5);
          palette[idx++] = Math.round((g * 255) / 5);
          palette[idx++] = Math.round((b * 255) / 5);
        }
      }
    }
    for (let i = 0; i < 40; i++) {
      const v = Math.round((i * 255) / 39);
      palette[idx++] = v;
      palette[idx++] = v;
      palette[idx++] = v;
    }
    return palette;
  }

  function mapFrameToIndices(rgba, width, height) {
    const indices = new Uint8Array(width * height);
    for (let i = 0, p = 0; i < indices.length; i++, p += 4) {
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      // Check near-grayscale for smooth neutral tones
      const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
      if (maxC - minC < 12) {
        const gray = Math.round((r * 0.299 + g * 0.587 + b * 0.114) * 39 / 255);
        indices[i] = 216 + gray;
      } else {
        const ri = Math.round((r * 5) / 255);
        const gi = Math.round((g * 5) / 255);
        const bi = Math.round((b * 5) / 255);
        indices[i] = ri * 36 + gi * 6 + bi;
      }
    }
    return indices;
  }

  function lzwEncode(indices, minCodeSize) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    const out = [minCodeSize];
    const subBlock = [];

    let bitBuf = 0;
    let bitCount = 0;

    function emit(code, size) {
      bitBuf |= code << bitCount;
      bitCount += size;
      while (bitCount >= 8) {
        subBlock.push(bitBuf & 0xff);
        bitBuf >>= 8;
        bitCount -= 8;
        if (subBlock.length === 255) {
          out.push(255, ...subBlock);
          subBlock.length = 0;
        }
      }
    }

    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;
    let dict = new Map();

    emit(clearCode, codeSize);

    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = (prefix << 8) | k;
      const found = dict.get(key);
      if (found !== undefined) {
        prefix = found;
      } else {
        emit(prefix, codeSize);
        if (nextCode < 4096) {
          dict.set(key, nextCode++);
          if (nextCode > (1 << codeSize) && codeSize < 12) {
            codeSize++;
          }
        } else {
          emit(clearCode, codeSize);
          dict.clear();
          codeSize = minCodeSize + 1;
          nextCode = eoiCode + 1;
        }
        prefix = k;
      }
    }
    emit(prefix, codeSize);
    emit(eoiCode, codeSize);

    if (bitCount > 0) subBlock.push(bitBuf & 0xff);
    if (subBlock.length > 0) out.push(subBlock.length, ...subBlock);
    out.push(0); // block terminator
    return out;
  }

  function encodeGif(frames, width, height, delayCs) {
    const out = [];
    // Header: GIF89a
    out.push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61);
    // Logical Screen Descriptor
    writeShort(out, width);
    writeShort(out, height);
    out.push(0xf7, 0x00, 0x00); // Global Color Table (256 colors)

    const palette = buildPalette();
    for (let i = 0; i < palette.length; i++) out.push(palette[i]);

    // Netscape 2.0 loop forever extension
    out.push(
      0x21, 0xff, 0x0b,
      0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
      0x03, 0x01, 0x00, 0x00, 0x00
    );

    const delay = Math.max(2, Math.round(delayCs));
    for (const rgba of frames) {
      // Graphic Control Extension
      out.push(0x21, 0xf9, 0x04, 0x04);
      writeShort(out, delay);
      out.push(0x00, 0x00);

      // Image Descriptor
      out.push(0x2c);
      writeShort(out, 0);
      writeShort(out, 0);
      writeShort(out, width);
      writeShort(out, height);
      out.push(0x00);

      const indices = mapFrameToIndices(rgba, width, height);
      const lzw = lzwEncode(indices, 8);
      for (let i = 0; i < lzw.length; i++) out.push(lzw[i]);
    }

    out.push(0x3b); // Trailer
    return new Uint8Array(out);
  }

  global.SimpleGifEncoder = { encodeGif };
})(window);

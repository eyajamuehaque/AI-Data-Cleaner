/**
 * Small, dependency-free encoders for formats browsers cannot encode natively.
 * Both write uncompressed, lossless files that contain no metadata at all.
 */

/** RGBA → BMP. 24-bit when fully opaque, otherwise 32-bit BGRA (BITMAPV4HEADER with alpha mask). */
export function encodeBmp(rgba: Uint8ClampedArray, width: number, height: number, keepAlpha: boolean): Uint8Array {
  const withAlpha = keepAlpha && hasTransparency(rgba);
  const bpp = withAlpha ? 32 : 24;
  const rowSize = Math.ceil((bpp * width) / 32) * 4;
  const dibSize = withAlpha ? 108 : 40;
  const pixelOffset = 14 + dibSize;
  const fileSize = pixelOffset + rowSize * height;
  const out = new Uint8Array(fileSize);
  const dv = new DataView(out.buffer);
  out[0] = 0x42;
  out[1] = 0x4d;
  dv.setUint32(2, fileSize, true);
  dv.setUint32(10, pixelOffset, true);
  dv.setUint32(14, dibSize, true);
  dv.setInt32(18, width, true);
  dv.setInt32(22, -height, true); // top-down rows
  dv.setUint16(26, 1, true);
  dv.setUint16(28, bpp, true);
  dv.setUint32(30, withAlpha ? 3 : 0, true); // BI_BITFIELDS : BI_RGB
  dv.setUint32(34, rowSize * height, true);
  dv.setInt32(38, 2835, true); // 72 DPI
  dv.setInt32(42, 2835, true);
  if (withAlpha) {
    dv.setUint32(54, 0x00ff0000, true); // R
    dv.setUint32(58, 0x0000ff00, true); // G
    dv.setUint32(62, 0x000000ff, true); // B
    dv.setUint32(66, 0xff000000, true); // A
    dv.setUint32(70, 0x73524742, true); // 'sRGB'
  }
  for (let y = 0; y < height; y++) {
    let o = pixelOffset + y * rowSize;
    let s = y * width * 4;
    for (let x = 0; x < width; x++, s += 4) {
      out[o++] = rgba[s + 2];
      out[o++] = rgba[s + 1];
      out[o++] = rgba[s];
      if (withAlpha) out[o++] = rgba[s + 3];
    }
  }
  return out;
}

/** RGBA → baseline uncompressed TIFF (RGB or RGBA with unassociated alpha). */
export function encodeTiff(rgba: Uint8ClampedArray, width: number, height: number, keepAlpha: boolean): Uint8Array {
  const withAlpha = keepAlpha && hasTransparency(rgba);
  const spp = withAlpha ? 4 : 3;
  const pixelBytes = width * height * spp;
  type Tag = [tag: number, type: number, count: number, value: number | number[]];
  const tags: Tag[] = [
    [256, 4, 1, width],
    [257, 4, 1, height],
    [258, 3, spp, Array(spp).fill(8)],
    [259, 3, 1, 1], // no compression
    [262, 3, 1, 2], // RGB
    [273, 4, 1, 0], // StripOffsets (patched)
    [277, 3, 1, spp],
    [278, 4, 1, height],
    [279, 4, 1, pixelBytes],
    [284, 3, 1, 1], // chunky
  ];
  if (withAlpha) tags.push([338, 3, 1, 2]); // ExtraSamples: unassociated alpha
  const ifdOffset = 8;
  const ifdSize = 2 + tags.length * 12 + 4;
  const extraOffset = ifdOffset + ifdSize;
  const bitsPerSampleBytes = spp > 2 ? spp * 2 : 0;
  const pixelOffset = extraOffset + bitsPerSampleBytes + ((extraOffset + bitsPerSampleBytes) & 1);
  const out = new Uint8Array(pixelOffset + pixelBytes);
  const dv = new DataView(out.buffer);
  out[0] = 0x49;
  out[1] = 0x49;
  dv.setUint16(2, 42, true);
  dv.setUint32(4, ifdOffset, true);
  dv.setUint16(ifdOffset, tags.length, true);
  tags.forEach(([tag, type, count, value], i) => {
    const p = ifdOffset + 2 + i * 12;
    dv.setUint16(p, tag, true);
    dv.setUint16(p + 2, type, true);
    dv.setUint32(p + 4, count, true);
    if (tag === 273) dv.setUint32(p + 8, pixelOffset, true);
    else if (Array.isArray(value)) {
      if (value.length * 2 <= 4) value.forEach((v, k) => dv.setUint16(p + 8 + k * 2, v, true));
      else {
        dv.setUint32(p + 8, extraOffset, true);
        value.forEach((v, k) => dv.setUint16(extraOffset + k * 2, v, true));
      }
    } else if (type === 3) dv.setUint16(p + 8, value, true);
    else dv.setUint32(p + 8, value, true);
  });
  dv.setUint32(ifdOffset + 2 + tags.length * 12, 0, true);
  let o = pixelOffset;
  for (let s = 0; s < rgba.length; s += 4) {
    out[o++] = rgba[s];
    out[o++] = rgba[s + 1];
    out[o++] = rgba[s + 2];
    if (withAlpha) out[o++] = rgba[s + 3];
  }
  return out;
}

export function hasTransparency(rgba: Uint8ClampedArray): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) return true;
  return false;
}

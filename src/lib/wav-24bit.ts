// Masters bounced as 32-bit float (or 32-bit integer) WAVs are a third larger than 24-bit ones
// with no audible difference, and long ones go over Storage's upload size limit. They are
// converted to 24-bit PCM with TPDF dither before upload; every other file passes through as is.

const PCM_SUBFORMAT = [0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10, 0x00, 0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71];

/** The 24-bit WAV for these bytes, or null when they are not a WAV deeper than 24 bits. */
export function wavBytesTo24Bit(bytes: Uint8Array, random: () => number = Math.random): Uint8Array<ArrayBuffer> | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.length < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  const chunks: { id: string; start: number; size: number }[] = [];
  for (let at = 12; at + 8 <= bytes.length;) {
    // Writers that stream may leave a placeholder size; never read past the end of the file.
    const size = Math.min(view.getUint32(at + 4, true), bytes.length - at - 8);
    chunks.push({ id: tag(at), start: at + 8, size });
    at += 8 + size + (size & 1);
  }
  const fmt = chunks.find(chunk => chunk.id === "fmt ");
  const data = chunks.find(chunk => chunk.id === "data");
  if (!fmt || !data || fmt.size < 16) return null;
  const extensible = view.getUint16(fmt.start, true) === 0xfffe && fmt.size >= 40;
  const format = view.getUint16(fmt.start + (extensible ? 24 : 0), true);
  const channels = view.getUint16(fmt.start + 2, true);
  const rate = view.getUint32(fmt.start + 4, true);
  const bits = view.getUint16(fmt.start + 14, true);
  const float = format === 3 && (bits === 32 || bits === 64);
  if (!channels || !(float || (format === 1 && bits === 32))) return null;

  const width = bits / 8;
  const samples = Math.floor(data.size / (width * channels)) * channels;
  const read = !float ? (at: number) => view.getInt32(at, true) / 2147483648
    : bits === 64 ? (at: number) => view.getFloat64(at, true) : (at: number) => view.getFloat32(at, true);
  const pcm = new Uint8Array(samples * 3);
  for (let i = 0, at = data.start, out = 0; i < samples; i++, at += width, out += 3) {
    // Triangular dither of ±1 LSB, then round; anything past full scale is clipped, NaN is silence.
    let value = Math.round((read(at) || 0) * 8388608 + random() - random());
    value = value > 8388607 ? 8388607 : value < -8388608 ? -8388608 : value;
    pcm[out] = value & 255; pcm[out + 1] = (value >> 8) & 255; pcm[out + 2] = (value >> 16) & 255;
  }

  const format24 = new Uint8Array(extensible ? 40 : 16);
  const header = new DataView(format24.buffer);
  header.setUint16(0, extensible ? 0xfffe : 1, true);
  header.setUint16(2, channels, true);
  header.setUint32(4, rate, true);
  header.setUint32(8, rate * channels * 3, true);
  header.setUint16(12, channels * 3, true);
  header.setUint16(14, 24, true);
  if (extensible) {
    header.setUint16(16, 22, true);
    header.setUint16(18, 24, true);
    header.setUint32(20, view.getUint32(fmt.start + 20, true), true); // Speaker layout is kept.
    format24.set(PCM_SUBFORMAT, 24);
  }
  // Metadata chunks (tags, broadcast info, markers) are kept; "fact" only describes float data.
  const parts = chunks.filter(chunk => chunk.id !== "fact")
    .map(chunk => ({ id: chunk.id, body: chunk === fmt ? format24 : chunk === data ? pcm : bytes.subarray(chunk.start, chunk.start + chunk.size) }));
  const length = parts.reduce((sum, part) => sum + 8 + part.body.length + (part.body.length & 1), 12);
  const result = new Uint8Array(length);
  const output = new DataView(result.buffer);
  const writeTag = (at: number, id: string) => { for (let i = 0; i < 4; i++) result[at + i] = id.charCodeAt(i); };
  writeTag(0, "RIFF");
  output.setUint32(4, length - 8, true);
  writeTag(8, "WAVE");
  let at = 12;
  for (const { id, body } of parts) {
    writeTag(at, id);
    output.setUint32(at + 4, body.length, true);
    result.set(body, at + 8);
    at += 8 + body.length + (body.length & 1);
  }
  return result;
}

/** The file to upload: a 24-bit copy of a 32-bit WAV under the same name, otherwise the file itself. */
export async function wavTo24Bit(file: File, onProgress: (message: string) => void): Promise<File> {
  if (!/\.wav$/i.test(file.name)) return file;
  onProgress(`Preparing ${file.name}…`);
  const converted = wavBytesTo24Bit(new Uint8Array(await file.arrayBuffer()));
  return converted ? new File([converted], file.name, { type: "audio/wav", lastModified: file.lastModified }) : file;
}

/** Puts text files in one zip, without compressing them. */
export function zip(files: readonly { name: string; text: string }[]): Uint8Array<ArrayBuffer> {
  const encode = new TextEncoder();
  const parts: Uint8Array[] = [];
  const list: Uint8Array[] = [];
  let at = 0;
  for (const { name, text } of files) {
    const data = encode.encode(text);
    const title = encode.encode(name);
    // Version, UTF-8 names, not compressed, midnight on January 1 1980, checksum, both sizes, name length.
    const common = [[20, 2], [0x800, 2], [0, 2], [0, 2], [0x21, 2], [checksum(data), 4], [data.length, 4], [data.length, 4], [title.length, 2], [0, 2]] as const;
    parts.push(fields([[0x04034b50, 4], ...common]), title, data);
    list.push(fields([[0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]]), title);
    at += 30 + title.length + data.length;
  }
  const size = list.reduce((sum, p) => sum + p.length, 0);
  parts.push(...list, fields([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2]]));
  const whole = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let to = 0;
  for (const p of parts) { whole.set(p, to); to += p.length; }
  return whole;
}

function fields(list: readonly (readonly [number, 2 | 4])[]): Uint8Array {
  const view = new DataView(new ArrayBuffer(list.reduce((sum, [, n]) => sum + n, 0)));
  let at = 0;
  for (const [value, n] of list) {
    if (n === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += n;
  }
  return new Uint8Array(view.buffer);
}

function checksum(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

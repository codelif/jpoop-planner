// just enough cbor for planner.cbor.gz: ints, text, arrays and maps
export function decodeCbor(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = new TextDecoder("utf-8", { fatal: true });
  let at = 0;

  function length(info) {
    if (info < 24) return info;
    const size = { 24: 1, 25: 2, 26: 4 }[info];
    if (!size) throw new Error(`cbor: unsupported length ${info}`);
    const n =
      size === 1
        ? view.getUint8(at)
        : size === 2
          ? view.getUint16(at)
          : view.getUint32(at);
    at += size;
    return n;
  }

  function item() {
    const head = view.getUint8(at++);
    const type = head >> 5;
    const n = length(head & 31);
    if (type === 0) return n;
    if (type === 1) return -1 - n;
    if (type === 3) {
      if (at + n > bytes.length) throw new Error("cbor: truncated");
      at += n;
      return text.decode(bytes.subarray(at - n, at));
    }
    if (type === 4) {
      const list = [];
      for (let i = 0; i < n; i++) list.push(item());
      return list;
    }
    if (type === 5) {
      const map = {};
      for (let i = 0; i < n; i++) {
        const key = item();
        map[key] = item();
      }
      return map;
    }
    throw new Error(`cbor: unsupported type ${type}`);
  }

  const value = item();
  if (at !== bytes.length) throw new Error("cbor: trailing bytes");
  return value;
}

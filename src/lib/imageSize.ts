export interface DataUrlImage {
  base64: string;
  extension: 'png' | 'jpeg' | 'gif';
  width: number;
  height: number;
}

function bytesFromBase64(b64: string, max: number): Uint8Array {
  const chars = Math.min(b64.length, 4 * Math.ceil(max / 3));
  const bin = atob(b64.slice(0, chars - (chars % 4)));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Read type and pixel size from a PNG, JPEG or GIF data URL. Returns null for anything else. */
export function parseDataUrlImage(dataUrl: string): DataUrlImage | null {
  const m = /^data:image\/(png|jpe?g|gif);base64,(.+)$/i.exec(dataUrl);
  if (!m) return null;
  const extension = m[1].toLowerCase().startsWith('jp') ? 'jpeg' : (m[1].toLowerCase() as 'png' | 'gif');
  const base64 = m[2];
  const bytes = bytesFromBase64(base64, 256 * 1024);
  let width = 0;
  let height = 0;
  if (extension === 'png' && bytes.length > 24) {
    width = (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19];
    height = (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23];
  } else if (extension === 'gif' && bytes.length > 10) {
    width = bytes[6] | (bytes[7] << 8);
    height = bytes[8] | (bytes[9] << 8);
  } else if (extension === 'jpeg') {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) { i++; continue; }
      const marker = bytes[i + 1];
      const len = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        height = (bytes[i + 5] << 8) | bytes[i + 6];
        width = (bytes[i + 7] << 8) | bytes[i + 8];
        break;
      }
      i += 2 + len;
    }
  }
  if (!width || !height) return null;
  return { base64, extension, width, height };
}

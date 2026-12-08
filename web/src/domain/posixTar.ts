/**
 * Pure in-memory POSIX tar (USTAR, GNU LongLink, and PAX) reader and writer.
 *
 * Bridges Alpine Linux VM checkpoints (`.tar.gz` transferred over `ttyS1`) and
 * browser-side `.zip` save archives while faithfully preserving POSIX executable
 * permissions (`+x`), dotfiles, UTF-8 paths, and symbolic links.
 */

/** In-memory representation of a single regular file, directory, or symlink tar entry. */
export interface TarEntry {
  readonly name: string;
  readonly type: "file" | "dir" | "symlink";
  /** POSIX permission mode bits (e.g., `0o755`, `0o644`). */
  readonly mode: number;
  readonly content: Uint8Array;
  readonly linkTarget?: string;
}

const BLOCK_SIZE = 512;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8");

function readString(buf: Uint8Array, offset: number, length: number): string {
  let end = offset;
  const max = offset + length;
  while (end < max && buf[end] !== 0) {
    end++;
  }
  return decoder.decode(buf.subarray(offset, end));
}

function readOctal(buf: Uint8Array, offset: number, length: number): number {
  const raw = readString(buf, offset, length).trim();
  if (!raw) return 0;
  return Number.parseInt(raw, 8) || 0;
}

function writeString(buf: Uint8Array, offset: number, length: number, value: string): void {
  const encoded = encoder.encode(value);
  buf.set(encoded.subarray(0, length), offset);
}

function writeOctal(buf: Uint8Array, offset: number, length: number, value: number): void {
  const str = value.toString(8).padStart(length - 1, "0");
  writeString(buf, offset, length - 1, str);
  buf[offset + length - 1] = 0;
}

function isZeroBlock(buf: Uint8Array, offset: number): boolean {
  for (let i = 0; i < BLOCK_SIZE; i++) {
    if (buf[offset + i] !== 0) return false;
  }
  return true;
}

function normalizeTarPath(path: string): string {
  return path.replace(/^\.\//, "").replace(/\/+$/, "");
}

/** Parses POSIX PAX extended header records formatted as `<byte-length> <key>=<value>\n`. */
function parsePaxRecords(data: Uint8Array): Map<string, string> {
  const result = new Map<string, string>();
  const text = decoder.decode(data);
  let pos = 0;
  while (pos < text.length) {
    const spaceIdx = text.indexOf(" ", pos);
    if (spaceIdx === -1) break;
    const recLen = Number.parseInt(text.slice(pos, spaceIdx), 10);
    if (!Number.isFinite(recLen) || recLen <= 0) break;
    const record = text.slice(spaceIdx + 1, pos + recLen - 1);
    const eqIdx = record.indexOf("=");
    if (eqIdx !== -1) {
      result.set(record.slice(0, eqIdx), record.slice(eqIdx + 1));
    }
    pos += recLen;
  }
  return result;
}

/**
 * Parses an uncompressed POSIX tar archive (`ustar`, GNU LongName/LongLink `L`/`K`,
 * and PAX `x` extended headers) in memory, preserving POSIX permissions (`+x`),
 * hidden dotfiles, and symbolic links.
 *
 * Stops at the first all-zero 512-byte EOF block and ignores unsupported entry types.
 */
export function parsePosixTar(tarBytes: Uint8Array): TarEntry[] {
  const entries: TarEntry[] = [];
  let offset = 0;
  let pendingPax: Map<string, string> | null = null;
  let pendingLongName: string | null = null;
  let pendingLongLink: string | null = null;

  while (offset + BLOCK_SIZE <= tarBytes.byteLength) {
    if (isZeroBlock(tarBytes, offset)) {
      break;
    }

    const nameField = readString(tarBytes, offset, 100);
    const mode = readOctal(tarBytes, offset + 100, 8);
    const size = readOctal(tarBytes, offset + 124, 12);
    const typeFlag = String.fromCharCode(tarBytes[offset + 156] || 0);
    const linkNameField = readString(tarBytes, offset + 157, 100);
    const prefix = readString(tarBytes, offset + 345, 155);

    const dataStart = offset + BLOCK_SIZE;
    const dataEnd = dataStart + size;
    const data = tarBytes.slice(dataStart, dataEnd);
    const paddedSize = Math.ceil(size / BLOCK_SIZE) * BLOCK_SIZE;
    offset = dataStart + paddedSize;

    if (typeFlag === "x") {
      pendingPax = parsePaxRecords(data);
      continue;
    }
    if (typeFlag === "L") {
      pendingLongName = readString(data, 0, data.byteLength);
      continue;
    }
    if (typeFlag === "K") {
      pendingLongLink = readString(data, 0, data.byteLength);
      continue;
    }

    let fullName = prefix ? `${prefix}/${nameField}` : nameField;
    if (pendingLongName !== null) {
      fullName = pendingLongName;
      pendingLongName = null;
    }
    if (pendingPax?.has("path")) {
      fullName = pendingPax.get("path")!;
    }

    let linkTarget = linkNameField;
    if (pendingLongLink !== null) {
      linkTarget = pendingLongLink;
      pendingLongLink = null;
    }
    if (pendingPax?.has("linkpath")) {
      linkTarget = pendingPax.get("linkpath")!;
    }
    pendingPax = null;

    const cleanName = normalizeTarPath(fullName);
    if (!cleanName || cleanName === ".") continue;

    if (typeFlag === "5") {
      entries.push({
        name: cleanName,
        type: "dir",
        mode: mode || 0o755,
        content: new Uint8Array(0),
      });
    } else if (typeFlag === "2") {
      entries.push({
        name: cleanName,
        type: "symlink",
        mode: mode || 0o777,
        content: new Uint8Array(0),
        linkTarget,
      });
    } else if (typeFlag === "0" || typeFlag === "\0") {
      entries.push({
        name: cleanName,
        type: "file",
        mode: mode || 0o644,
        content: data,
      });
    }
  }

  return entries;
}

/**
 * Attempts to split `name` on a `/` boundary into USTAR `prefix` (<=155 UTF-8 bytes)
 * and `shortName` (<=100 UTF-8 bytes). Returns `null` when a PAX `path` header is required.
 */
function splitUstarName(name: string): { prefix: string; shortName: string } | null {
  const bytes = encoder.encode(name);
  if (bytes.byteLength <= 100) {
    return { prefix: "", shortName: name };
  }
  const slashPositions: number[] = [];
  for (let i = 0; i < name.length; i++) {
    if (name[i] === "/") slashPositions.push(i);
  }
  for (const idx of slashPositions) {
    const prefix = name.slice(0, idx);
    const shortName = name.slice(idx + 1);
    if (encoder.encode(prefix).byteLength <= 155 && encoder.encode(shortName).byteLength <= 100) {
      return { prefix, shortName };
    }
  }
  return null;
}

/** Encodes a 512-byte USTAR header block with UID/GID 1000 (`aventurero`) and octal checksum. */
function buildHeaderBlock(params: {
  name: string;
  prefix?: string;
  mode: number;
  size: number;
  typeFlag: string;
  linkTarget?: string;
}): Uint8Array {
  const header = new Uint8Array(BLOCK_SIZE);
  writeString(header, 0, 100, params.name);
  writeOctal(header, 100, 8, params.mode & 0o7777);
  writeOctal(header, 108, 8, 1000);
  writeOctal(header, 116, 8, 1000);
  writeOctal(header, 124, 12, params.size);
  writeOctal(header, 136, 12, Math.floor(Date.now() / 1000));
  header.fill(0x20, 148, 156); // checksum placeholder spaces
  header[156] = params.typeFlag.charCodeAt(0);
  if (params.linkTarget) {
    writeString(header, 157, 100, params.linkTarget);
  }
  writeString(header, 257, 6, "ustar");
  header[262] = 0;
  writeString(header, 263, 2, "00");
  writeString(header, 265, 32, "aventurero");
  writeString(header, 297, 32, "aventurero");
  if (params.prefix) {
    writeString(header, 345, 155, params.prefix);
  }

  let checksum = 0;
  for (let i = 0; i < BLOCK_SIZE; i++) {
    checksum += header[i]!;
  }
  const chkStr = checksum.toString(8).padStart(6, "0");
  writeString(header, 148, 6, chkStr);
  header[154] = 0;
  header[155] = 0x20;
  return header;
}

/** Builds a length-prefixed POSIX PAX record (`<len> <key>=<value>\n`) by fixed-point iteration on UTF-8 byte length. */
function buildPaxRecord(key: string, value: string): Uint8Array {
  const body = ` ${key}=${value}\n`;
  let len = encoder.encode(body).byteLength + 1;
  while (true) {
    const candidate = `${len}${body}`;
    const actualLen = encoder.encode(candidate).byteLength;
    if (actualLen === len) {
      return encoder.encode(candidate);
    }
    len = actualLen;
  }
}

/**
 * Serializes `entries` into an uncompressed POSIX tar archive (`ustar` plus PAX
 * extended headers whenever UTF-8 paths or symlink targets exceed USTAR field limits),
 * ready to be gzip-compressed and streamed to the Alpine VM over `ttyS1`.
 */
export function buildPosixTar(entries: readonly TarEntry[]): Uint8Array {
  const chunks: Uint8Array[] = [];

  for (const entry of entries) {
    const normalized = normalizeTarPath(entry.name);
    if (!normalized) continue;
    const tarPath = entry.type === "dir" ? `${normalized}/` : normalized;
    const split = splitUstarName(tarPath);
    const linkTooLong = entry.linkTarget ? encoder.encode(entry.linkTarget).byteLength > 100 : false;

    if (!split || linkTooLong) {
      const paxParts: Uint8Array[] = [];
      if (!split) paxParts.push(buildPaxRecord("path", tarPath));
      if (linkTooLong && entry.linkTarget) paxParts.push(buildPaxRecord("linkpath", entry.linkTarget));
      const paxSize = paxParts.reduce((acc, p) => acc + p.byteLength, 0);
      const paxData = new Uint8Array(paxSize);
      let pos = 0;
      for (const p of paxParts) {
        paxData.set(p, pos);
        pos += p.byteLength;
      }
      chunks.push(
        buildHeaderBlock({
          name: "PaxHeaders/entry",
          mode: 0o644,
          size: paxData.byteLength,
          typeFlag: "x",
        }),
      );
      chunks.push(paxData);
      const paxPad = (BLOCK_SIZE - (paxData.byteLength % BLOCK_SIZE)) % BLOCK_SIZE;
      if (paxPad > 0) chunks.push(new Uint8Array(paxPad));
    }

    const typeFlag = entry.type === "dir" ? "5" : entry.type === "symlink" ? "2" : "0";
    const size = entry.type === "file" ? entry.content.byteLength : 0;

    chunks.push(
      buildHeaderBlock({
        name: split ? split.shortName : tarPath.slice(0, 99),
        prefix: split ? split.prefix : "",
        mode: entry.mode,
        size,
        typeFlag,
        linkTarget: entry.type === "symlink" ? (entry.linkTarget ?? "").slice(0, 99) : undefined,
      }),
    );

    if (entry.type === "file" && entry.content.byteLength > 0) {
      chunks.push(entry.content);
      const pad = (BLOCK_SIZE - (entry.content.byteLength % BLOCK_SIZE)) % BLOCK_SIZE;
      if (pad > 0) chunks.push(new Uint8Array(pad));
    }
  }

  // Two zero-filled 512-byte blocks mark EOF in POSIX tar
  chunks.push(new Uint8Array(BLOCK_SIZE * 2));

  const totalSize = chunks.reduce((acc, c) => acc + c.byteLength, 0);
  const out = new Uint8Array(totalSize);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

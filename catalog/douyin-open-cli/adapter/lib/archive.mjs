import {
  chmodSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, normalize, resolve, sep } from "node:path";
import { inflateRawSync, gunzipSync } from "node:zlib";

const MAX_FILES = 5000;
const MAX_TOTAL_BYTES = 256 * 1024 * 1024;
const MAX_FILE_BYTES = 256 * 1024 * 1024;

/** 只允许把归档条目写到 destDir 内；拒绝绝对路径、盘符和 `..`。 */
export function safeJoin(root, relative) {
  const cleaned = String(relative).replace(/\\/g, "/").replace(/\0/g, "");
  if (!cleaned || cleaned.startsWith("/") || /^[A-Za-z]:/.test(cleaned)) {
    throw new Error(`unsafe archive path: ${relative}`);
  }
  const segments = cleaned.split("/");
  if (segments.some((segment) => segment === "..")) {
    throw new Error(`unsafe archive path: ${relative}`);
  }
  const target = resolve(root, normalize(cleaned));
  const base = resolve(root);
  if (target !== base && !target.startsWith(base + sep)) {
    throw new Error(`archive path escapes destination: ${relative}`);
  }
  return target;
}

function ensureBudget(state, size, name) {
  if (size > MAX_FILE_BYTES) {
    throw new Error(`archive entry too large: ${name}`);
  }
  state.files += 1;
  state.bytes += size;
  if (state.files > MAX_FILES) {
    throw new Error("archive contains too many files");
  }
  if (state.bytes > MAX_TOTAL_BYTES) {
    throw new Error("archive expands beyond the size limit");
  }
}

function writeEntry(destDir, name, data, mode, state) {
  const target = safeJoin(destDir, name);
  if (name.endsWith("/")) {
    mkdirSync(target, { recursive: true });
    return;
  }
  ensureBudget(state, data.length, name);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, data);
  if (mode) {
    try {
      chmodSync(target, mode & 0o777);
    } catch {
      // Windows 上 chmod 可能不生效；调用方会单独给二进制补权限。
    }
  }
}

/** 最小 ZIP 读取器：只支持 store/deflate，官方发行包足够。 */
export function extractZip(buffer, destDir) {
  if (buffer.length < 22) throw new Error("invalid zip: file is too small");
  let eocd = -1;
  const min = Math.max(0, buffer.length - 0xffff - 22);
  for (let i = buffer.length - 22; i >= min; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("invalid zip: end-of-central-directory not found");

  const entries = buffer.readUInt16LE(eocd + 10);
  const cdSize = buffer.readUInt32LE(eocd + 12);
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  if (entries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new Error("zip64 archives are not supported");
  }
  if (cdOffset + cdSize > buffer.length) throw new Error("invalid zip: central directory out of range");

  const state = { files: 0, bytes: 0 };
  let offset = cdOffset;
  for (let index = 0; index < entries; index += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error("invalid zip: bad central directory entry");
    }
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const nameStart = offset + 46;
    const name = buffer
      .subarray(nameStart, nameStart + nameLength)
      .toString(flags & 0x800 ? "utf8" : "latin1");
    offset = nameStart + nameLength + extraLength + commentLength;

    if (name.endsWith("/")) {
      writeEntry(destDir, name, Buffer.alloc(0), 0, state);
      continue;
    }
    if (localOffset + 30 > buffer.length) throw new Error(`invalid zip entry: ${name}`);
    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error(`invalid zip local header: ${name}`);
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) throw new Error(`invalid zip data range: ${name}`);
    const compressed = buffer.subarray(dataStart, dataEnd);

    let data;
    if (method === 0) {
      data = Buffer.from(compressed);
    } else if (method === 8) {
      data = inflateRawSync(compressed);
    } else {
      throw new Error(`unsupported zip compression method ${method}: ${name}`);
    }
    if (data.length !== uncompressedSize) {
      throw new Error(`zip entry size mismatch: ${name}`);
    }
    writeEntry(destDir, name, data, 0o644, state);
  }
  return state;
}

function readString(buffer, offset, length) {
  const slice = buffer.subarray(offset, offset + length);
  const end = slice.indexOf(0);
  return slice.subarray(0, end === -1 ? slice.length : end).toString("utf8");
}

function readOctal(buffer, offset, length) {
  if (buffer[offset] & 0x80) {
    // GNU base-256 扩展。
    let value = 0;
    for (let i = offset + 1; i < offset + length; i += 1) value = value * 256 + buffer[i];
    return value;
  }
  const text = readString(buffer, offset, length).trim();
  if (!text) return 0;
  if (!/^[0-7]+$/.test(text)) throw new Error(`invalid tar octal: ${text}`);
  return Number.parseInt(text, 8);
}

/** 最小 tar 读取器；处理官方 tar.gz 里的普通文件和目录。 */
export function extractTarGz(buffer, destDir) {
  const tar = gunzipSync(buffer);
  const state = { files: 0, bytes: 0 };
  let offset = 0;
  let longName;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const name = readString(header, 0, 100);
    const size = readOctal(header, 124, 12);
    const mode = readOctal(header, 100, 8);
    const type = String.fromCharCode(header[156] || 48);
    const prefix = readString(header, 345, 155);
    let fullName = prefix ? `${prefix}/${name}` : name;
    if (longName) {
      fullName = longName;
      longName = undefined;
    }
    const dataStart = offset + 512;
    const dataEnd = dataStart + size;
    if (dataEnd > tar.length) throw new Error(`invalid tar entry: ${fullName}`);
    const data = tar.subarray(dataStart, dataEnd);
    offset = dataStart + Math.ceil(size / 512) * 512;

    if (type === "L") {
      longName = readString(data, 0, data.length);
      continue;
    }
    if (type === "x" || type === "g" || type === "K") continue;
    if (type === "5" || fullName.endsWith("/")) {
      writeEntry(destDir, fullName, Buffer.alloc(0), 0, state);
      continue;
    }
    if (type === "0" || type === "\0") {
      writeEntry(destDir, fullName, data, mode, state);
      continue;
    }
    // 链接、设备等类型直接忽略；官方包不需要。
  }
  return state;
}

export function extractArchive(buffer, filename, destDir) {
  if (/\.zip$/i.test(filename)) return extractZip(buffer, destDir);
  if (/\.(tar\.gz|tgz)$/i.test(filename)) return extractTarGz(buffer, destDir);
  throw new Error(`unsupported archive type: ${filename}`);
}

export function isAbsolutePath(value) {
  return isAbsolute(value);
}

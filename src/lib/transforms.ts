import type { ColumnMap, IdMapConfig } from '../types/migration';
import { DEFAULT_UUID5_NAMESPACE } from './presets';

const TRUE_TOKENS = new Set(['1', 'true', 'yes', 'y', 't', 'si', 'sí']);
const FALSE_TOKENS = new Set(['0', 'false', 'no', 'n', 'f', '']);

/**
 * Implementación compacta de SHA-1 en TypeScript puro para generar UUIDv5
 * RFC 4122 síncrono idéntico a uuid.uuid5() de Python.
 */
function sha1Bytes(input: Uint8Array): Uint8Array {
  const ml = input.length * 8;
  const withOne = input.length + 1;
  const padLen = (64 - ((withOne + 8) % 64)) % 64;
  const padded = new Uint8Array(withOne + padLen + 8);
  padded.set(input, 0);
  padded[input.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(ml / 0x100000000), false);
  view.setUint32(padded.length - 4, ml >>> 0, false);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;

  const w = new Uint32Array(80);
  const rotl = (v: number, n: number) => ((v << n) | (v >>> (32 - n))) >>> 0;

  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 80; i++) {
      w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let i = 0; i < 80; i++) {
      let f = 0;
      let k = 0;
      if (i < 20) {
        f = ((b & c) | (~b & d)) >>> 0;
        k = 0x5a827999;
      } else if (i < 40) {
        f = (b ^ c ^ d) >>> 0;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = ((b & c) | (b & d) | (c & d)) >>> 0;
        k = 0x8f1bbcdc;
      } else {
        f = (b ^ c ^ d) >>> 0;
        k = 0xca62c1d6;
      }
      const temp = (rotl(a, 5) + f + e + k + w[i]) >>> 0;
      e = d;
      d = c;
      c = rotl(b, 30);
      b = a;
      a = temp;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  const out = new Uint8Array(20);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  return out;
}

function uuidToBytes(uuidStr: string): Uint8Array {
  const hex = uuidStr.replace(/-/g, '').trim();
  if (!/^[0-9a-fA-F]{32}$/.test(hex)) {
    throw new Error(`Namespace UUID inválido: "${uuidStr}"`);
  }
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes.slice(0, 16))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function generateUuid5(namespace: string, name: string): string {
  const nsBytes = uuidToBytes(namespace);
  const nameBytes = new TextEncoder().encode(name);
  const combined = new Uint8Array(nsBytes.length + nameBytes.length);
  combined.set(nsBytes, 0);
  combined.set(nameBytes, nsBytes.length);
  const hash = sha1Bytes(combined);
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  return bytesToUuid(hash);
}

export function generateUuid4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return bytesToUuid(bytes);
}

export interface TransformContext {
  defaultNamespace: string;
  idMaps: IdMapConfig[];
  lookupCache?: Map<string, string>;
}

export function isValidUuid(value: string): boolean {
  return /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
    value.trim()
  );
}

export function applyClientTransform(
  rawValue: unknown,
  col: ColumnMap,
  ctx: TransformContext
): unknown {
  if (!col.transform) {
    return rawValue;
  }
  const params = col.map ?? {};

  switch (col.transform) {
    case 'lower':
      return rawValue == null ? null : String(rawValue).toLowerCase();
    case 'upper':
      return rawValue == null ? null : String(rawValue).toUpperCase();
    case 'trim':
      return rawValue == null ? null : String(rawValue).trim();
    case 'int': {
      if (rawValue == null || rawValue === '') return null;
      const n = Number.parseInt(String(rawValue), 10);
      return Number.isNaN(n) ? `Error(int:${String(rawValue)})` : n;
    }
    case 'str':
      return rawValue == null ? null : String(rawValue);
    case 'bool': {
      if (rawValue == null) return null;
      if (typeof rawValue === 'boolean') return rawValue;
      if (typeof rawValue === 'number') return rawValue !== 0;
      const token = String(rawValue).trim().toLowerCase();
      if (TRUE_TOKENS.has(token)) return true;
      if (FALSE_TOKENS.has(token)) return false;
      return `Error(bool:${String(rawValue)})`;
    }
    case 'default':
      return rawValue == null || rawValue === '' ? (params.value ?? null) : rawValue;
    case 'now': {
      if (params.preserve_if_set && rawValue != null && rawValue !== '') {
        return rawValue;
      }
      return new Date().toISOString();
    }
    case 'mask': {
      if (rawValue == null) return null;
      const str = String(rawValue);
      if (str.length <= 4) return '*'.repeat(str.length);
      return `${str.slice(0, 2)}${'*'.repeat(str.length - 4)}${str.slice(-2)}`;
    }
    case 'enum_map': {
      const mapping = (params.map as Record<string, unknown> | undefined) ?? {};
      const key = rawValue == null ? '' : String(rawValue);
      if (Object.prototype.hasOwnProperty.call(mapping, key)) {
        return mapping[key];
      }
      return params.default ?? null;
    }
    case 'uuid5': {
      if (rawValue == null || rawValue === '') return null;
      const ns =
        typeof params.namespace === 'string' && isValidUuid(params.namespace)
          ? params.namespace
          : isValidUuid(ctx.defaultNamespace)
            ? ctx.defaultNamespace
            : DEFAULT_UUID5_NAMESPACE;
      const prefix = typeof params.prefix === 'string' && params.prefix ? `${params.prefix}:` : '';
      return generateUuid5(ns, `${prefix}${String(rawValue)}`);
    }
    case 'id_from_map': {
      if (rawValue == null || rawValue === '') return null;
      const mapName = typeof params.map_name === 'string' ? params.map_name : '';
      if (!mapName) return 'Error(falta map_name)';
      const cacheKey = `${mapName}:${String(rawValue)}`;
      const cached = ctx.lookupCache?.get(cacheKey);
      if (cached) return cached;
      const cfg = ctx.idMaps.find((item) => item.name === mapName);
      const strategy = cfg?.strategy ?? 'uuid5';
      let resolved: string;
      if (strategy === 'map') {
        resolved = generateUuid4();
      } else {
        const ns =
          cfg?.namespace && isValidUuid(cfg.namespace)
            ? cfg.namespace
            : isValidUuid(ctx.defaultNamespace)
              ? ctx.defaultNamespace
              : DEFAULT_UUID5_NAMESPACE;
        resolved = generateUuid5(ns, cacheKey);
      }
      ctx.lookupCache?.set(cacheKey, resolved);
      return resolved;
    }
    default:
      return rawValue;
  }
}

export function sampleValueForColumn(sourceName: string | null): unknown {
  if (!sourceName) return null;
  const lower = sourceName.toLowerCase();
  if (lower === 'id' || lower.endsWith('_id') || lower.endsWith('id')) return 1042;
  if (lower.includes('email')) return '  ANA.LOPEZ@EMPRESA.COM ';
  if (lower.includes('nombre') || lower.includes('name')) return '  Ana López  ';
  if (lower.includes('tel') || lower.includes('phone')) return '600123456';
  if (lower.includes('rol') || lower.includes('role')) return 'A';
  if (lower.includes('activ') || lower.includes('enabled')) return '1';
  if (lower.includes('total') || lower.includes('amount')) return 249.5;
  if (lower.includes('status') || lower.includes('estado')) return 1;
  if (lower.includes('updated') || lower.includes('creado') || lower.includes('date') || lower.includes('fecha'))
    return '2026-12-23T10:15:00';
  return 'ejemplo_valor';
}

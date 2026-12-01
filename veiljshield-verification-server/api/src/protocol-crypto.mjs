import { randomBytes, createCipheriv, sign } from 'node:crypto';
import { ApiError } from './security.mjs';
import { signingKey } from './database.mjs';
export function base64(value, max = 1024) {
  if (typeof value !== 'string' || value.length > max || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) throw new ApiError(400, 'Base64 数据无效');
  const buffer = Buffer.from(value, 'base64');
  if (!buffer.length) throw new ApiError(400, '空的 Base64 数据');
  return buffer;
}
function integer(value, maxBytes) {
  const bytes = base64(value, maxBytes * 2);
  if (bytes.length > maxBytes) throw new ApiError(400, '密钥交换参数过长');
  return BigInt('0x' + bytes.toString('hex'));
}
function modPow(base, exponent, modulus) {
  let value = 1n; base %= modulus;
  while (exponent) { if (exponent & 1n) value = value * base % modulus; base = base * base % modulus; exponent >>= 1n; }
  return value;
}
function bytes(value) {
  let hex = value.toString(16); if (hex.length % 2) hex = '0' + hex;
  return Buffer.from(hex, 'hex');
}
export function exchange(form) {
  const m = integer(form.m, 257), q = integer(form.q, 129), p = integer(form.p, 257);
  // The legacy client chooses a random modulus, which can be even; primality is not assumed.
  if (m < (1n << 1023n) || p < 2n || p >= m || q < 2n || q >= m) throw new ApiError(400, '密钥交换参数不合法');
  const secret = BigInt('0x' + randomBytes(32).toString('hex'));
  const shared = bytes(modPow(p, secret, m));
  if (shared.length < 32) throw new ApiError(400, '会话密钥过短，请重新登录');
  return { p: bytes(modPow(q, secret, m)).toString('base64'), key: shared.subarray(-32).toString('base64'), nonce: randomBytes(12).toString('base64'), counter: 0 };
}
// Java discards unused bytes at each encrypt()/decrypt() boundary and uses ONE counter for both directions.
export function crypt(state, input, counter) {
  const position = counter === undefined ? state.counter : counter >>> 0;
  if (!Number.isSafeInteger(position) || position < 0 || position > 0xffffff00) throw new ApiError(401, '会话计数器已耗尽，请重新登录');
  const iv = Buffer.alloc(16); iv.writeUInt32LE(position, 0); Buffer.from(state.nonce, 'base64').copy(iv, 4);
  const cipher = createCipheriv('chacha20', Buffer.from(state.key, 'base64'), iv);
  const result = Buffer.concat([cipher.update(input), cipher.final()]);
  if (counter === undefined) state.counter += Math.ceil(input.length / 64);
  return result;
}
export const signed = data => ({ data, signature: sign(null, Buffer.from(JSON.stringify(data), 'utf8'), signingKey).toString('base64') });
export function magicCounter(magic) {
  let value = 0;
  for (let i = 0; i < 16; i += 4) value ^= magic.readInt32BE(i);
  return value >>> 0;
}
export function constantBytes(constants) {
  return Buffer.concat(constants.map(value => {
    const bytes = Buffer.from(value, 'utf8');
    if (bytes.length > 32767) throw new ApiError(400, '单个云常量不能超过 32767 字节');
    const length = Buffer.alloc(2); length.writeUInt16LE(bytes.length); return Buffer.concat([length, bytes]);
  }));
}

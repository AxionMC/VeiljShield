import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual, createCipheriv, createDecipheriv } from 'node:crypto';
import { promisify } from 'node:util';
export const scrypt = promisify(scryptCallback);
export const now = () => Date.now();
export const token = (size = 32) => randomBytes(size).toString('base64url');
export const digest = value => createHash('sha256').update(value).digest('hex');
export const md5 = value => createHash('md5').update(value, 'utf8').digest('hex');
export const equal = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};
export class ApiError extends Error {
  constructor(status, message, code = 'INVALID_REQUEST') { super(message); this.status = status; this.code = code; }
}
export function string(value, name, min = 1, max = 160) {
  if (typeof value !== 'string' || value.length < min || value.length > max || value.includes('\0')) throw new ApiError(400, name + '格式不正确');
  return value;
}
export function positive(value, name = 'ID') {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) throw new ApiError(400, name + '格式不正确');
  return number;
}
export function username(value) {
  const name = string(value, '用户名', 3, 40);
  if (!/^[\p{L}\p{N}_.-]+$/u.test(name)) throw new ApiError(400, '用户名只能包含字母、数字、中文、下划线、点或短横线');
  return name;
}
export function password(value) { return string(value, '密码', 10, 128); }
export async function hashVerifier(verifier) {
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(verifier, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return 'scrypt$' + salt + '$' + key.toString('hex');
}
export async function verifyVerifier(verifier, encoded) {
  if (typeof verifier !== 'string' || verifier.length > 128) return false;
  const [, salt, hash] = String(encoded).split('$');
  if (!salt || !hash) return false;
  const key = await scrypt(verifier, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return equal(key.toString('hex'), hash);
}
export function seal(master, value) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', master, iv);
  const bytes = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64');
}
export function unseal(master, value) {
  const bytes = Buffer.from(value, 'base64');
  const cipher = createDecipheriv('aes-256-gcm', master, bytes.subarray(0, 12));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8'));
}
export function javaHash(value) {
  let result = 0;
  for (let i = 0; i < value.length; i++) result = (Math.imul(31, result) + value.charCodeAt(i)) | 0;
  return result;
}
export function json(value) { return JSON.stringify(value); }

import { pbkdf2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { requireInput } from '../books/inputs.mjs';

const derive = promisify(pbkdf2);
const rounds = 600_000;
const dummy = '00000000000000000000000000000000';
const weak = new Set(['passwordpassword', 'password123456789', '123456789012345', 'adminadminadmin',
  'qwertyqwertyqwerty', 'houzeypassword123', 'letmeinletmeinletmein', 'iloveyouiloveyou']);

export function normalPassword(input) {
  if (typeof input !== 'string' || input.length > 256) return null;
  const value = input.normalize('NFC');
  return [...value].length <= 128 ? value : null;
}

export function newPassword(input, confirmation, phone) {
  const value = normalPassword(input);
  requireInput(value && [...value].length >= 15 && value.trim(), 'Choose a password with 15 to 128 characters.');
  requireInput(value === normalPassword(confirmation), 'The passwords do not match.');
  requireInput(!weak.has(value.toLowerCase().trim()) && !/^(.)\1{14,}$/u.test(value) && !value.includes(phone),
    'Choose a less predictable password or use a password manager.');
  return value;
}

export async function passwordVerifier(value) {
  const salt = randomBytes(16);
  const hash = await derive(value, salt, rounds, 32, 'sha256');
  return `pbkdf2-sha256$${rounds}$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export async function verifyPassword(input, stored) {
  const value = normalPassword(input);
  const pattern = /^pbkdf2-sha256\$600000\$([0-9a-f]{32})\$([0-9a-f]{64})$/;
  const match = pattern.exec(stored ?? '');
  const hash = await derive(value ?? '', Buffer.from(match?.[1] ?? dummy, 'hex'), rounds, 32, 'sha256');
  const same = timingSafeEqual(hash, Buffer.from(match?.[2] ?? dummy.repeat(2), 'hex'));
  return Boolean(value && match && same);
}

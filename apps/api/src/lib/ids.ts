import { randomInt, randomUUID } from 'node:crypto';

export const newId = () => randomUUID();

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
export function friendCode(len = 6) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

export const sixDigitCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

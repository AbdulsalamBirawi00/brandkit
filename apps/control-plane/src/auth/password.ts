/** Admin passwords: argon2id, memory 64 MiB, t = 3, p = 1 (PLATFORM.md §7.2). */
import { type Algorithm, hash, verify } from "@node-rs/argon2";

/** `Algorithm.Argon2id` (an ambient const enum, so not importable as a value here). */
const ARGON2ID = 2 as Algorithm.Argon2id;

export interface PasswordCost {
  memoryCost: number;
  timeCost: number;
  parallelism: number;
}

export const PASSWORD_COST: PasswordCost = { memoryCost: 65_536, timeCost: 3, parallelism: 1 };

/** Lower cost for tests only; the stored hash records its own parameters. */
export const TEST_PASSWORD_COST: PasswordCost = { memoryCost: 1024, timeCost: 1, parallelism: 1 };

export const PASSWORD_MIN_LENGTH = 12;

export function hashPassword(password: string, cost: PasswordCost = PASSWORD_COST) {
  return hash(password, { algorithm: ARGON2ID, ...cost });
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

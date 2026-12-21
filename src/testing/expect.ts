/// <reference types="node" />
/**
 * Minimal Jest-style `expect` on top of `node:assert`, so the specs of the web
 * UI can be ported to `node --test` almost verbatim. Only for `__tests__`.
 */
import assert from 'node:assert/strict';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  );
}

/** Jest's `toEqual` ignores properties that are `undefined`. */
function normalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalize);
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) {
      if (inner !== undefined) out[key] = normalize(inner);
    }
    return out;
  }
  return value;
}

class ObjectContaining {
  constructor(sample: Record<string, unknown>) {
    this.sample = sample;
  }
  sample: Record<string, unknown>;
}

/** Recursive equality like Jest's `toEqual` (undefined props ignored, asymmetric matchers). */
function equals(actual: unknown, expected: unknown): boolean {
  if (expected instanceof ObjectContaining) return matchesObject(actual, expected.sample);
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((item, i) => equals(actual[i], item))
    );
  }
  if (isPlainObject(expected)) {
    if (!isPlainObject(actual)) return false;
    const keys = (o: Record<string, unknown>) => Object.keys(o).filter((k) => o[k] !== undefined).sort();
    const ka = keys(actual);
    const ke = keys(expected);
    return ka.length === ke.length && ke.every((k, i) => ka[i] === k && equals(actual[k], expected[k]));
  }
  if (expected instanceof Date) {
    return actual instanceof Date && actual.getTime() === expected.getTime();
  }
  if (typeof expected === 'object' && expected !== null) {
    try {
      assert.deepStrictEqual(normalize(actual), normalize(expected));
      return true;
    } catch {
      return false;
    }
  }
  return Object.is(actual, expected);
}

function matchesObject(actual: unknown, expected: unknown): boolean {
  if (expected instanceof ObjectContaining) return matchesObject(actual, expected.sample);
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((item, i) => matchesObject(actual[i], item))
    );
  }
  if (isPlainObject(expected)) {
    if (typeof actual !== 'object' || actual === null) return false;
    return Object.entries(expected).every(([key, inner]) =>
      matchesObject((actual as Record<string, unknown>)[key], inner),
    );
  }
  return equals(actual, expected);
}

export interface Matchers {
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toStrictEqual(expected: unknown): void;
  toBeNull(): void;
  toBeUndefined(): void;
  toBeDefined(): void;
  toBeTruthy(): void;
  toBeFalsy(): void;
  toHaveLength(length: number): void;
  toContain(item: unknown): void;
  toBeCloseTo(expected: number, digits?: number): void;
  toBeGreaterThan(expected: number): void;
  toBeLessThan(expected: number): void;
  toMatchObject(expected: unknown): void;
  toThrow(message?: string | RegExp): void;
  toHaveProperty(key: string, value?: unknown): void;
}

function makeMatchers(actual: unknown, negate: boolean): Matchers {
  const check = (pass: boolean, message: string) => {
    if (negate ? pass : !pass) {
      assert.fail(`${negate ? 'not ' : ''}${message}`);
    }
  };
  const show = (value: unknown) => {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  };
  return {
    toBe(expected) {
      check(Object.is(actual, expected), `expected ${show(actual)} to be ${show(expected)}`);
    },
    toEqual(expected) {
      check(equals(actual, expected), `expected ${show(actual)} to equal ${show(expected)}`);
    },
    toStrictEqual(expected) {
      let pass = true;
      try {
        assert.deepStrictEqual(actual, expected);
      } catch {
        pass = false;
      }
      check(pass, `expected ${show(actual)} to strictly equal ${show(expected)}`);
    },
    toBeNull() {
      check(actual === null, `expected ${show(actual)} to be null`);
    },
    toBeUndefined() {
      check(actual === undefined, `expected ${show(actual)} to be undefined`);
    },
    toBeDefined() {
      check(actual !== undefined, 'expected value to be defined');
    },
    toBeTruthy() {
      check(Boolean(actual), `expected ${show(actual)} to be truthy`);
    },
    toBeFalsy() {
      check(!actual, `expected ${show(actual)} to be falsy`);
    },
    toHaveLength(length) {
      const len = (actual as { length?: number } | null)?.length;
      check(len === length, `expected length ${len} to be ${length}`);
    },
    toContain(item) {
      const container = actual as { includes?: (x: unknown) => boolean } | null;
      check(Boolean(container?.includes?.(item)), `expected ${show(actual)} to contain ${show(item)}`);
    },
    toBeCloseTo(expected, digits = 2) {
      const pass = Math.abs((actual as number) - expected) < 10 ** -digits / 2;
      check(pass, `expected ${show(actual)} to be close to ${expected}`);
    },
    toBeGreaterThan(expected) {
      check((actual as number) > expected, `expected ${show(actual)} > ${expected}`);
    },
    toBeLessThan(expected) {
      check((actual as number) < expected, `expected ${show(actual)} < ${expected}`);
    },
    toMatchObject(expected) {
      check(matchesObject(actual, expected), `expected ${show(actual)} to match ${show(expected)}`);
    },
    toHaveProperty(key, ...rest: unknown[]) {
      const has =
        typeof actual === 'object' && actual !== null && Object.prototype.hasOwnProperty.call(actual, key);
      const pass =
        has && (rest.length === 0 || equals((actual as Record<string, unknown>)[key], rest[0]));
      check(pass, `expected ${show(actual)} to have property ${key}`);
    },
    toThrow(message) {
      let thrown: unknown = null;
      try {
        (actual as () => unknown)();
      } catch (error) {
        thrown = error ?? new Error('thrown');
      }
      let pass = thrown !== null;
      if (pass && message !== undefined) {
        const text = thrown instanceof Error ? thrown.message : String(thrown);
        pass = typeof message === 'string' ? text.includes(message) : message.test(text);
      }
      check(pass, 'expected function to throw');
    },
  };
}

function expectFn(actual: unknown): Matchers & { not: Matchers } {
  return Object.assign(makeMatchers(actual, false), { not: makeMatchers(actual, true) });
}

export const expect = Object.assign(expectFn, {
  objectContaining: (sample: Record<string, unknown>): unknown => new ObjectContaining(sample),
});

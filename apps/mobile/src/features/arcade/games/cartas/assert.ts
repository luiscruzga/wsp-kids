/** Tiny assert for the pure-logic checks in __checks__ (the app has no @types/node). Not used by the app. */
const fail = (msg?: string): never => {
  throw new Error(msg ?? 'assertion failed');
};
const assert = {
  ok(v: unknown, msg?: string) {
    if (!v) fail(msg);
  },
  equal(a: unknown, b: unknown, msg?: string) {
    if (a !== b) fail(`${msg ?? 'not equal'}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`);
  },
  notEqual(a: unknown, b: unknown, msg?: string) {
    if (a === b) fail(`${msg ?? 'should differ'}: ${JSON.stringify(a)}`);
  },
  deepEqual(a: unknown, b: unknown, msg?: string) {
    if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${msg ?? 'not deep equal'}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
  },
};
export default assert;

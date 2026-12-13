import assert from "node:assert/strict";
import { mock } from "node:test";
import { createHash } from "node:crypto";

export const files = new Map();
mock.module("@vercel/blob", {
  namedExports: {
    async put(path, body, options) {
      assert.match(path, /^messages\/[a-f0-9]{64}\.json$/);
      assert.equal(options.access, "private");
      assert.equal(options.addRandomSuffix, false);
      assert.equal(options.allowOverwrite, true);
      files.set(path, body);
    },
    async get(path, options) {
      assert.equal(options.access, "private");
      assert.equal(options.useCache, false);
      return files.has(path) ? { stream: new Response(files.get(path)).body } : null;
    },
  },
});
delete process.env.ALLOWED_ROOM_HASHES;
export const api = (await import("../api/messages.ts")).default;
const a = "room-1234567890123456", b = a + "2";
const call = (room, body, handler = api) => handler.fetch(new Request("http://localhost/api/messages", {
  headers: room ? { authorization: "Bearer " + encodeURIComponent(room) } : {},
  method: body === undefined ? "GET" : "POST", body,
}));
assert.equal((await call()).status, 401);
assert.equal((await call("short")).status, 400);
assert.equal((await call(a + "/../test")).status, 400);
assert.equal((await call(a, "  ")).status, 400);
assert.equal((await call(a, "한".repeat(22000))).status, 413);
assert.equal(await (await call(a)).json(), null);
assert.equal((await call(a, "first")).status, 200);
assert.equal((await (await call(a)).json()).text, "first");
assert.equal((await call(a, " 두번째\n줄 ")).status, 200);
assert.equal(files.size, 1);
assert.equal(await (await call(b)).json(), null);
assert.equal((await call(b, "other")).status, 200);
assert.equal(files.size, 2);
const fresh = (await import("../api/messages.ts?reload")).default;
const response = await call(a, undefined, fresh);
assert.match(response.headers.get("cache-control"), /no-store/);
const data = await response.json();
assert.deepEqual(data, { room_id: a, text: "두번째\n줄", created_at: new Date(data.created_at).toISOString() });
process.env.ALLOWED_ROOM_HASHES = createHash("sha256").update(a).digest("hex");
assert.equal((await call(a)).status, 200);
assert.equal((await call(b)).status, 403);
assert.equal((await call(b, "blocked")).status, 403);
delete process.env.ALLOWED_ROOM_HASHES;
console.log("Mock Blob API tests passed");

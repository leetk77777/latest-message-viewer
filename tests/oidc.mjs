import assert from "node:assert/strict";
import test from "node:test";

test("Private Blob uses automatic OIDC without a static token", async (t) => {
  // Run in an isolated test process. Only the HTTP transport is simulated.
  delete process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.ALLOWED_ROOM_HASHES;
  process.env.BLOB_STORE_ID = "store_testoidc";
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now()/1000) + 3600 })).toString("base64url");
  const token = "e30." + payload + ".test";
  process.env.VERCEL_OIDC_TOKEN = token;
  const calls = [];
  let stored;
  t.mock.module("undici", { namedExports: { fetch: async (input, init) => {
    const headers = new Headers(init.headers);
    const url = new URL(input);
    calls.push({
      method: init.method,
      authenticated: headers.get("authorization") === "Bearer " + token,
      store: headers.get("x-vercel-blob-store-id"),
      host: url.hostname,
      cache: url.searchParams.get("cache"),
    });
    if (init.method === "PUT") {
      stored = await new Response(init.body).text();
      return Response.json({ url: url.href, pathname: url.pathname, downloadUrl: url.href });
    }
    return new Response(stored);
  } }
  });
  const { default: api } = await import("../api/messages.ts");
  const request = body => api.fetch(new Request("https://viewer.test/api/messages", {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer room-test-oidc-123456" },
    body,
  }));
  for (const text of ["first", "second"]) {
    assert.equal((await request(text)).status, 200);
    assert.equal((await (await request()).json()).text, text);
  }
  assert.deepEqual(calls.map(c => c.method), ["PUT", "GET", "PUT", "GET"]);
  for (const call of calls) {
    assert.ok(call.authenticated);
    if (call.method === "PUT") assert.equal(call.store, "testoidc");
    else {
      assert.equal(call.host, "testoidc.private.blob.vercel-storage.com");
      assert.equal(call.cache, "0");
    }
  }
});

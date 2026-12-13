import { createHash } from "node:crypto";
import { get, put } from "@vercel/blob";

const limit = 64 * 1024;

function reply(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", "Vary": "Authorization" },
  });
}

async function readText(request: Request) {
  if (Number(request.headers.get("content-length")) > limit) return null;
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)).trim();
}

export default {
  async fetch(request: Request) {
    if (!["GET", "POST"].includes(request.method)) {
      return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
    }
    const auth = request.headers.get("authorization");
    if (!auth?.startsWith("Bearer ")) return reply(null, 401);
    let room: string;
    try {
      room = decodeURIComponent(auth.slice(7));
    } catch {
      return reply(null, 400);
    }
    if (room.length < 16 || room.length > 128 || room.trim() !== room ||
        /[\p{Cc}/\\]/u.test(room) || room.includes("..")) return reply(null, 400);

    // The shared room secret selects the only object this request can access.
    const hash = createHash("sha256").update(room).digest("hex");
    const allowed = process.env.ALLOWED_ROOM_HASHES;
    if (allowed !== undefined && !allowed.split(",").some(h => h.trim() === hash)) {
      return reply(null, 403);
    }
    const path = "messages/" + hash + ".json";
    try {
      if (request.method === "GET") {
        const blob = await get(path, { access: "private", useCache: false });
        if (!blob) return reply(null);
        if (!blob.stream) return reply(null, 502);
        const data = await new Response(blob.stream).json() as Record<string, unknown> | null;
        if (data?.room_id !== room || typeof data.text !== "string" ||
            typeof data.created_at !== "string") return reply(null, 502);
        return reply(data);
      }

      if (request.headers.get("content-type")?.split(";")[0] !== "text/plain") {
        return reply(null, 415);
      }
      const text = await readText(request).catch(() => "");
      if (text === null) return reply(null, 413);
      if (!text) return reply(null, 400);
      const message = { room_id: room, text, created_at: new Date().toISOString() };
      await put(path, JSON.stringify(message), {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/json",
      });
      return reply({ ok: true });
    } catch {
      return reply(null, 502);
    }
  },
};

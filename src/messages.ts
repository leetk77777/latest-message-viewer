export async function requestMessage(roomId: string, text?: string) {
  const response = await fetch("/api/messages", {
    method: text === undefined ? "GET" : "POST",
    headers: { Authorization: "Bearer " + encodeURIComponent(roomId) },
    body: text,
    cache: "no-store",
  });
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("Message API failed (" + response.status + ")");
  }
  return response.json();
}

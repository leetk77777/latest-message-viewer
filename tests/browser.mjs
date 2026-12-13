import { api } from "./messages.mjs";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const { chromium, devices } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch({ channel: "chrome" });
try {
  const base = "https://viewer.test";
  const pages = [];
  let calls = 0;
  for (const settings of [devices["Pixel 5"], {}]) {
    const page = await browser.newPage(settings);
    pages.push(page);
    page.setDefaultTimeout(5000);
    await page.route("**/*", async route => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (path === "/api/messages") {
        calls++;
        const response = await api.fetch(new Request(req.url(), {
          method: req.method(), headers: req.headers(), body: req.postData() ?? undefined,
        }));
        return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
      }
      if (path === "/") return route.fulfill({ contentType: "text/html", body: await readFile("dist/index.html") });
      if (/^\/assets\/[\w-]+\.js$/.test(path) || path === "/vite.svg") return route.fulfill({ path: "dist" + path });
      return route.abort();
    });
    await page.goto(base);
    await page.locator("input").fill("room-browser-123456789");
    await page.getByText("저장", {exact:true}).click();
    await page.goto(base + "/#/");
  }
  const [phone, pc] = pages;
  await pc.getByText(/아직 메시지/).waitFor();
  for (const message of ["첫 메시지", "새 메시지"]) {
    await phone.locator("textarea").fill(message);
    await phone.getByText("저장", {exact:true}).click();
    await phone.getByText(message, {exact:true}).waitFor();
    await pc.getByText("새로고침", {exact:true}).click();
    await pc.getByText(message, {exact:true}).waitFor();
    await phone.getByText("입력하기").click();
  }
  assert.equal(calls, 7);
  console.log("Mobile and desktop browser tests passed");
} finally {
  await browser.close();
}

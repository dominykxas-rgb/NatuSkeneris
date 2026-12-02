// Tikros (paskelbtos) Penklinės svetainės patikra, kaip vartotojo kompiuteryje:
// https, service worker, pirmas ir antras atidarymas, tikras atsisiuntimo paspaudimas.
// node scripts/test_live.mjs https://dominykxas-rgb.github.io/NatuSkeneris/ test/chula.png

import { chromium } from "playwright";
import fs from "node:fs";

const [url, image] = process.argv.slice(2);
const lines = [];
const note = (s) => { lines.push(s); console.log(s); };
let ok = true;
const fail = (s) => { ok = false; note("KLAIDA " + s); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const consoleLines = [];
page.on("console", (m) => consoleLines.push(`[${m.type()}] ${m.text()}`));
page.on("pageerror", (e) => consoleLines.push(`[pageerror] ${e.message}`));
page.on("worker", (w) => w.on("console", (m) => consoleLines.push(`[worker] ${m.text()}`)));

async function prepare(label) {
  const t0 = Date.now();
  await page.goto(url);
  const samples = [];
  const timer = setInterval(async () => {
    const txt = await page.textContent("#prep").catch(() => "?");
    samples.push(`${Math.round((Date.now() - t0) / 1000)}s:${txt || "-"}`);
  }, 15000);
  try {
    await page.waitForFunction(() => window.penkline && window.penkline.prepared, null, { timeout: 15 * 60e3 });
    note(`${label}: paruošta per ${((Date.now() - t0) / 1000).toFixed(1)} s (${samples.join(" ")})`);
  } catch {
    fail(`${label}: neparuošta per 15 min (${samples.join(" ")})`);
  } finally {
    clearInterval(timer);
  }
}

try {
  await prepare("Pirmas atidarymas");

  await page.setInputFiles("#fileInput", image);
  const t1 = Date.now();
  await page.click("#start");
  const which = await Promise.race([
    page.waitForSelector("#done:not(.hidden)", { timeout: 20 * 60e3 }).then(() => "done"),
    page.waitForSelector("#fail:not(.hidden)", { timeout: 20 * 60e3 }).then(() => "fail"),
  ]);
  if (which === "fail") {
    fail("atpažinimas: " + (await page.textContent("#errorText")));
  } else {
    note(`Atpažinimas: ${((Date.now() - t1) / 1000).toFixed(1)} s`);
    // Tikras paspaudimas iš karto, kaip vartotojas
    const href0 = await page.getAttribute("#download", "href");
    note(`Atsisiuntimo nuoroda iš karto: ${href0 ? href0.slice(0, 20) : "NĖRA"}`);
    try {
      const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 20e3 }), page.click("#download")]);
      const path = await dl.path();
      const text = fs.readFileSync(path, "utf8");
      const notes = (text.match(/<note[ >]/g) || []).length;
      if (notes > 10) note(`Atsisiuntimas: ${dl.suggestedFilename()}, ${notes} natų`);
      else fail(`atsisiųstas failas be natų: ${dl.suggestedFilename()} (${text.slice(0, 80)})`);
    } catch (e) {
      fail("atsisiuntimo paspaudimas neatsiuntė failo: " + e.message.split("\n")[0]);
    }
    await page.screenshot({ path: "test/live-rezultatas.png" });
  }

  await prepare("Antras atidarymas (iš atminties)");
} catch (e) {
  fail(e.message);
} finally {
  fs.writeFileSync("test/live-console.log", consoleLines.join("\n"));
  console.log(consoleLines.slice(-60).join("\n"));
  console.log(`::notice title=Gyva svetainė::${lines.join("%0A")}`);
  await browser.close();
}
process.exit(ok ? 0 : 1);

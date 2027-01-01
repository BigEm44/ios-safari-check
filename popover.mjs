// „Zadzwoń” z panelem numerów (natywny popover) w Safari z iOS — strona próbna z folderu page/ (dane fikcyjne).
// node popover.mjs <adres> <folder wyników>
import { mkdirSync, writeFileSync } from "node:fs";
const [base, out = "results"] = process.argv.slice(2);
const driver = "http://127.0.0.1:4444";
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const report = { base, steps: [], errors: [] };
async function call(method, url, body) {
  const response = await fetch(`${driver}${url}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await response.json();
  if (!response.ok) throw new Error(`${method} ${url}: ${JSON.stringify(json.value ?? json).slice(0, 400)}`);
  return json.value;
}
const session = await call("POST", "/session", {
  capabilities: { alwaysMatch: { browserName: "safari", platformName: "iOS", "safari:useSimulator": true, "safari:deviceUDID": process.env.SIMULATOR_UDID } },
});
report.capabilities = session.capabilities;
const s = (suffix) => `/session/${session.sessionId}${suffix}`;
const run = (script, args = []) => call("POST", s("/execute/sync"), { script, args });
const BUTTON = "header button[data-header-phone]";
const measure = () =>
  run(`const panel = document.querySelector('[data-broker-phones]'), button = document.querySelector(arguments[0]);
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
    let open = null; try { open = panel.matches(':popover-open'); } catch (error) { open = String(error); }
    return { supported: 'popover' in HTMLElement.prototype, open, innerWidth, innerHeight, scrollY, overflow: document.documentElement.scrollWidth > innerWidth,
      button: box(button), panel: box(panel), numbers: [...panel.querySelectorAll('a[href^="tel:"]')].map((a) => ({ href: a.getAttribute('href'), ...box(a) })) };`, [BUTTON]);
const step = async (name) => {
  writeFileSync(`${out}/${name}.png`, Buffer.from(await call("GET", s("/screenshot")), "base64"));
  const entry = { name, log: await run("const l = window.__log ?? []; window.__log = []; return l;"), ...(await measure()) };
  report.steps.push(entry);
  console.log(name, JSON.stringify(entry));
};
const touch = async (origin, x, y) => {
  await call("POST", s("/actions"), { actions: [{ type: "pointer", id: "finger", parameters: { pointerType: "touch" }, actions: [
    { type: "pointerMove", duration: 0, origin, x, y }, { type: "pointerDown", button: 0 }, { type: "pause", duration: 80 }, { type: "pointerUp", button: 0 } ] }] });
  await call("DELETE", s("/actions")).catch(() => {});
  await sleep(900);
};
const tapButton = async () => {
  const element = Object.values(await call("POST", s("/element"), { using: "css selector", value: BUTTON }))[0];
  await touch({ "element-6066-11e4-a52e-4f735466cecf": element }, 0, 0);
};
// Próba kontrolna: ten sam ciąg dotknięć na „Zadzwoń” i na przycisku menu (działa na żywych stronach) — zawsze na świeżo wczytanej stronie.
const MENU = 'header button[popovertarget]:not([data-header-phone])';
const load = async (hash = "") => {
  await call("POST", s("/url"), { url: "about:blank" });
  await call("POST", s("/url"), { url: base + hash });
  await sleep(2500);
  await run("window.__log = []; for (const type of ['pointerdown','click']) document.addEventListener(type, (e) => window.__log.push(type + ':' + (e.target.closest('button')?.textContent.trim() || e.target.nodeName)), true); document.addEventListener('toggle', (e) => window.__log.push('toggle:' + e.target.id + ':' + e.newState), true);");
};
const tapOn = async (selector) => {
  const element = Object.values(await call("POST", s("/element"), { using: "css selector", value: selector }))[0];
  await touch({ "element-6066-11e4-a52e-4f735466cecf": element }, 0, 0);
};
const openState = (selector) => run("const b = document.querySelector(arguments[0]); return document.getElementById(b.getAttribute('popovertarget')).matches(':popover-open')", [selector]);
const probe = async (name, selector, hash) => {
  await load(hash);
  const states = [await openState(selector)];
  for (let index = 0; index < 3; index += 1) { await tapOn(selector); states.push(await openState(selector)); await sleep(1200); }
  const entry = { name, states, scrollY: await run("return scrollY"), log: await run("return window.__log") };
  report.steps.push(entry);
  console.log(name, JSON.stringify(entry));
  writeFileSync(`${out}/${name}.png`, Buffer.from(await call("GET", s("/screenshot")), "base64"));
};
try {
  await probe("zadzwon", BUTTON);
  await probe("menu", MENU);
  await probe("zadzwon-przewiniete", BUTTON, "#lokale");
  await probe("menu-przewiniete", MENU, "#lokale");
} catch (error) {
  report.errors.push(String(error));
  console.error(error);
}
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
await call("DELETE", s("")).catch(() => {});

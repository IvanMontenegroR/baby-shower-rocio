// Prueba la página en Chrome real: recorre el paseo con clics y teclas y saca capturas.
// Uso: node probar.mjs <carpeta de salida> [desk|movil]
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
const [,, out, modo = "desk"] = process.argv;
mkdirSync(out, { recursive: true });
const url = process.env.URL_PRUEBA || new URL("./index.html", import.meta.url).href;   // URL_PRUEBA=https://… para probar la publicada
const puerto = 9333 + Math.floor(Math.random() * 500);
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${puerto}`, `--user-data-dir=${out}/chrome-cdp`, "--window-size=1280,760", "about:blank"], { stdio: "ignore" });
const espera = ms => new Promise(r => setTimeout(r, ms));
let ws, id = 0; const pend = new Map(); const errores = [];
async function conectar() {
  for (let i = 0; i < 40; i++) {
    try {
      const l = await (await fetch(`http://127.0.0.1:${puerto}/json`)).json();
      const p = l.find(x => x.type === "page");
      if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); return; }
    } catch (e) {}
    await espera(250);
  }
  throw new Error("no conecta");
}
const cmd = (method, params = {}) => new Promise(r => { const n = ++id; pend.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const js = async e => (await cmd("Runtime.evaluate", { expression: e, returnByValue: true })).result?.result?.value;
const foto = async n => { const r = await cmd("Page.captureScreenshot", { format: "png" }); writeFileSync(`${out}/${n}.png`, Buffer.from(r.result.data, "base64")); };
const tecla = async k => { for (const type of ["keyDown", "keyUp"]) await cmd("Input.dispatchKeyEvent", { type, key: k, code: k, windowsVirtualKeyCode: k === "ArrowRight" ? 39 : k === "ArrowLeft" ? 37 : 27 }); };
const clic = async (x, y) => { for (const type of ["mousePressed", "mouseReleased"]) await cmd("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); };
const centro = async sel => JSON.parse(await js(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return JSON.stringify([r.left+r.width/2,r.top+r.height/2])})()`));
try {
  await conectar();
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
    if (d.method === "Runtime.exceptionThrown") errores.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errores.push(d.params.args.map(a => a.value).join(" ")); };
  await cmd("Page.enable"); await cmd("Runtime.enable");
  const movil = modo === "movil";
  await cmd("Emulation.setDeviceMetricsOverride", movil ? { width: 390, height: 780, deviceScaleFactor: 1, mobile: true } : { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
  // Chrome sin ventana rechaza siempre la pantalla completa: se simula el permiso para probar los botones
  await cmd("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{let el=null;const avisar=()=>document.dispatchEvent(new Event("fullscreenchange"));
    Object.defineProperty(document,"fullscreenElement",{get:()=>el});
    Element.prototype.requestFullscreen=async function(){el=this;avisar()};document.exitFullscreen=async()=>{el=null;avisar()}})()` });
  await cmd("Page.navigate", { url }); await espera(1800);
  const p = movil ? "m-" : "d-";
  await foto(p + "0-portada");
  await clic(...await centro("#gato")); await espera(700); await foto(p + "0b-gato");
  const globo = await js(`document.getElementById("globo").textContent`);
  let completa = [];
  const llena = async () => completa.push(await js(`(document.fullscreenElement?"llena":"normal")+" / "+[...document.querySelectorAll(".completa")].map(b=>b.hidden?"oculto":b.textContent).join(", ")`));
  if (!movil) { await clic(...await centro(".sol .completa")); await espera(900); await llena(); await foto(p + "0c-completa"); }
  await clic(...await centro("#empezar"));
  await espera(1150); await foto(p + "1-telon");
  await espera(2600); await foto(p + "3-cartel");
  await tecla("ArrowRight"); await espera(1900); await foto(p + "5-msj1");
  await clic(movil ? 195 : 640, 300); await espera(1700); await foto(p + "6-msj2");
  await tecla("ArrowRight"); await espera(1700); await foto(p + "7-msj3");
  await tecla("ArrowLeft"); await espera(1700);
  const atras = await js(`document.getElementById("cuenta").textContent`);
  const total = await js(`tarjetas.length`);
  const cortadas = [];
  for (let i = 0; i < total - 2; i++) { await tecla("ArrowRight");
    if (await js(`!!document.querySelector(".especial:not(.sale)")`)) {   // carta especial: cuadros de la apertura
      let antes = 0; for (const ms of [1400, 2050, 2500, 2950, 3300]) { await espera(ms - antes); antes = ms; await foto(p + "sobre-" + ms); }
      await espera(1700);
    } else await espera(1900);
    await foto(p + "msj" + (i + 3));
    const c = await js(`(()=>{const m=document.querySelector("#percha > :last-child .mensaje");const t=m.parentElement.getBoundingClientRect(),y=document.getElementById("suelo").getBoundingClientRect().top;return m.style.overflow==="auto"||t.bottom>y?document.getElementById("cuenta").textContent:""})()`); if (c) cortadas.push(c); }
  // volver y entrar de nuevo: la primera flecha durante la apertura la completa, no saltea la carta
  await tecla("ArrowLeft"); await espera(900); await tecla("ArrowRight"); await espera(1200); await tecla("ArrowRight"); await espera(500);
  const apuro = await js(`document.getElementById("cuenta").textContent+" "+document.querySelector("#percha > :last-child").className`);
  await tecla("ArrowRight"); await espera(2600); await foto(p + "9-fin");
  const fin = await js(`document.getElementById("cuenta").textContent`);
  await clic(...await centro("#al-tendedero")); await espera(1600); await foto(p + "10-tendedero");
  if (!movil) { await llena(); await js(`scrollTo(0,0)`); await espera(300); await clic(...await centro(".sol .completa")); await espera(700); await llena(); await js(`document.getElementById("tendedero").scrollIntoView()`); await espera(1200); }
  const cerrada = await js(`document.getElementById("escena").hidden + " y=" + Math.round(scrollY)`);
  await js(`document.querySelector("#cuerda > :last-child").scrollIntoView({block:"center"})`); await espera(900); await foto(p + "10b-ultima"); await js(`document.getElementById("tendedero").scrollIntoView()`); await espera(700);
  await clic(...await centro("#cuerda .tarjeta")); await espera(1700);
  const desde = await js(`document.getElementById("cuenta").textContent`);
  await tecla("Escape"); await espera(300);
  const esc = await js(`document.getElementById("escena").hidden`);
  console.log(JSON.stringify({ globo, apuro, completa, cortadas, atras, fin, cerrada, desde, esc, errores }));
} catch (e) { console.log("FALLO", e.message, errores); }
chrome.kill(); process.exit(0);

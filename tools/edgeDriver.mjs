// A tiny headless-browser driver over the Chrome DevTools Protocol, with nothing to install:
// it starts the system's Edge (or Chrome) headless, opens a page, sends real key and mouse
// events, reads values from the page, collects console errors and saves screenshots.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BROWSERS = [
  process.env.BROWSER_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const KEYS = {
  KeyW: ['w', 87], KeyA: ['a', 65], KeyS: ['s', 83], KeyD: ['d', 68], KeyP: ['p', 80], KeyR: ['r', 82],
  KeyM: ['m', 77], KeyC: ['c', 67], KeyL: ['l', 76], KeyI: ['i', 73], Space: [' ', 32], ShiftLeft: ['Shift', 16], Enter: ['Enter', 13], Escape: ['Escape', 27],
  ArrowUp: ['ArrowUp', 38], ArrowDown: ['ArrowDown', 40], ArrowLeft: ['ArrowLeft', 37], ArrowRight: ['ArrowRight', 39],
  Digit1: ['1', 49], Digit2: ['2', 50], Digit3: ['3', 51],
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launchBrowser({ width = 1280, height = 720, port = 9333 } = {}) {
  const exe = BROWSERS.find((p) => existsSync(p));
  if (!exe) throw new Error('No Edge or Chrome found; set BROWSER_PATH.');
  const profile = mkdtempSync(join(tmpdir(), 'ppp-browser-'));
  const proc = spawn(exe, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required',
    'about:blank',
  ], { stdio: 'ignore' });

  let targets = null;
  for (let i = 0; i < 60 && !targets; i++) {
    await sleep(250);
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    } catch {
      targets = null;
    }
  }
  if (!targets) throw new Error('The browser did not open its debugging port.');
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  let nextId = 1;
  const pending = new Map();
  const errors = [];
  const listeners = [];
  ws.onmessage = (msg) => {
    const data = JSON.parse(msg.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(new Error(data.error.message));
      else resolve(data.result);
      return;
    }
    if (data.method === 'Runtime.exceptionThrown') errors.push(`exception: ${data.params.exceptionDetails.exception?.description ?? data.params.exceptionDetails.text}`);
    if (data.method === 'Runtime.consoleAPICalled' && data.params.type === 'error') errors.push(`console.error: ${data.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    if (data.method === 'Log.entryAdded' && data.params.entry.level === 'error') errors.push(`log: ${data.params.entry.text} ${data.params.entry.url ?? ''}`);
    for (const l of listeners) l(data);
  };

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

  const browser = {
    errors,
    send,

    async open(url) {
      const loaded = new Promise((resolve) => {
        const l = (d) => {
          if (d.method === 'Page.loadEventFired') {
            listeners.splice(listeners.indexOf(l), 1);
            resolve();
          }
        };
        listeners.push(l);
      });
      await send('Page.navigate', { url });
      await loaded;
    },

    async eval(expression) {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },

    async waitFor(expression, timeoutMs = 20000) {
      const until = Date.now() + timeoutMs;
      while (Date.now() < until) {
        const v = await browser.eval(expression).catch(() => null);
        if (v) return v;
        await sleep(100);
      }
      throw new Error(`timed out waiting for ${expression}`);
    },

    async keyDown(code) {
      const [key, vk] = KEYS[code];
      await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key, windowsVirtualKeyCode: vk, text: key.length === 1 ? key : undefined });
    },

    async keyUp(code) {
      const [key, vk] = KEYS[code];
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode: vk });
    },

    async press(code, holdMs = 60) {
      await browser.keyDown(code);
      await sleep(holdMs);
      await browser.keyUp(code);
    },

    async mouse(type, x, y, button = 'left') {
      await send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: type === 'mouseMoved' ? 0 : 1 });
    },

    async screenshot(path, { format = 'jpeg', quality = 85 } = {}) {
      const r = await send('Page.captureScreenshot', { format, quality: format === 'jpeg' ? quality : undefined });
      const bytes = Buffer.from(r.data, 'base64');
      writeFileSync(path, bytes);
      return bytes.length;
    },

    async close() {
      try {
        await send('Browser.close');
      } catch {
        // already gone
      }
      ws.close();
      await sleep(500);
      proc.kill();
      try {
        rmSync(profile, { recursive: true, force: true });
      } catch {
        // Windows may still hold a file for a moment; the temp folder is cleaned up later.
      }
    },
  };
  return browser;
}

export { sleep };

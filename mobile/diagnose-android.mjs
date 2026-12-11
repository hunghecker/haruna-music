import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('android-report', { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let socket;
for (let i = 0; i < 60 && !socket; i++) {
  socket = execFileSync('adb', ['shell', 'cat', '/proc/net/unix'], { encoding: 'utf8' }).match(/@(webview_devtools_remote_\d+)/)?.[1];
  if (!socket) await sleep(1000);
}
if (!socket) throw new Error('No debuggable WebView');
execFileSync('adb', ['forward', 'tcp:9223', `localabstract:${socket}`]);
const pages = await fetch('http://localhost:9223/json').then(r => r.json());
const page = pages.find(p => p.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pending = new Map(), events = [];
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); }
  else if (['Runtime.exceptionThrown', 'Runtime.consoleAPICalled', 'Log.entryAdded'].includes(m.method)) events.push(m);
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const n = ++id; pending.set(n, m => m.error ? reject(Error(m.error.message)) : resolve(m.result));
  ws.send(JSON.stringify({ id: n, method, params }));
});
const evaluate = async expression => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, userGesture: true, awaitPromise: true });
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const until = async expression => {
  for (let i = 0; i < 90; i++) { const value = await evaluate(`!!(${expression})`); if (value) return value; await sleep(500); }
  throw Error('Timed out: ' + expression);
};
let failure;
try {
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `${process.env.LEGACY_ABORT === '1' ? 'delete AbortSignal.any;delete AbortSignal.timeout;delete AbortSignal.prototype.throwIfAborted;' : ''}window.__audios=[];const OriginalAudio=window.Audio;window.Audio=function(...args){const audio=new OriginalAudio(...args);window.__audios.push(audio);return audio;};window.Audio.prototype=OriginalAudio.prototype;` });
  await send('Page.reload');
  await until('document.querySelector(".bottom-nav")');
  await evaluate(`[...document.querySelectorAll('.bottom-nav button')].find(b=>b.textContent.includes('Tìm kiếm')).click()`);
  await until('document.querySelector("input")');
  await evaluate(`(()=>{const input=document.querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Có công mài sắc Ngô Lan Hương');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await evaluate(`document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))`);
  await until(`[...document.querySelectorAll('button')].some(b=>b.textContent==='Videos')`);
  await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Videos').click()`);
  await until(`document.querySelector('.chips-row .active')?.textContent==='Videos' && [...document.querySelectorAll('.song-row')].some(row=>row.textContent.includes('Higo Remix'))`);
  await evaluate(`[...document.querySelectorAll('.song-row')].find(row=>row.textContent.includes('Higo Remix')).click()`);
  await sleep(20000);
  if (process.env.VERIFY_RELATED === '1') {
    await evaluate(`document.querySelector('button[aria-label^="Mở trình phát:"]').click()`);
    await evaluate(`[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')?.startsWith('Hàng đợi (')).click()`);
    await until('document.querySelector(".fp-queue .related-row")');
    const before = await evaluate(`({count:document.querySelectorAll('.queue-list > li').length,current:document.querySelector('.queue-track[aria-current=true]')?.textContent})`);
    await evaluate(`document.querySelector('.fp-queue .related-row > button[aria-label^="Thêm vào hàng đợi:"]').click()`);
    await until(`document.querySelectorAll('.queue-list > li').length===${before.count + 1}`);
    const current = await evaluate(`document.querySelector('.queue-track[aria-current=true]')?.textContent`);
    if (current !== before.current) throw Error('Adding a recommendation interrupted current playback');
  }

} catch (e) { failure = String(e); }
const state = await evaluate(`({text:document.body.innerText,rootChildren:document.getElementById('root')?.children.length,ua:navigator.userAgent,mediaSession:'mediaSession' in navigator,metadata:typeof MediaMetadata,audios:window.__audios?.map(a=>({src:a.src,paused:a.paused,time:a.currentTime,ready:a.readyState,error:a.error?.message})),iframes:[...document.querySelectorAll('iframe')].map(f=>f.src)})`);
writeFileSync('android-report/report.json', JSON.stringify({ failure, state, events }, null, 2));
const screenshot = await send('Page.captureScreenshot');
writeFileSync('android-report/screen.png', Buffer.from(screenshot.data, 'base64'));
console.log(JSON.stringify({ failure, state, exceptions: events.filter(e => e.method === 'Runtime.exceptionThrown') }, null, 2));
ws.close();
if (failure || events.some(e => e.method === 'Runtime.exceptionThrown') || !state.rootChildren || !state.audios?.some(a=>a.time > 1 && !a.paused)) process.exitCode = 1;

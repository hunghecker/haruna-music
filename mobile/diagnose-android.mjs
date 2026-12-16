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
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
ws.onclose = () => { if (pending.size) { console.error("WebView connection closed"); process.exitCode = 1; } };
let id = 0; const pending = new Map(), events = [];
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); }
  // Native HTTP console messages can contain temporary media URLs. Keep only error summaries.
  else if (m.method === 'Runtime.exceptionThrown') events.push({ method: m.method, message: m.params.exceptionDetails.text });
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
    events.push({ method: m.method, message: m.params.entry.text.split('https://')[0] });
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  if (ws.readyState !== 1) return reject(Error('WebView disconnected'));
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
// Check the actual grid geometry on the device, including fractional widths.
const checkSelection = async selector => {
  const aligned = await evaluate(`(async () => {
    const group = document.querySelector('${selector}');
    const active = group.querySelector('[aria-current="page"], [aria-pressed="true"]');
    await Promise.all(group.getAnimations().map(a => a.finished.catch(() => {})));
    const pill = getComputedStyle(group, '::before');
    const offset = new DOMMatrixReadOnly(pill.transform).m41;
    return Math.abs(offset - (active.offsetLeft - group.firstElementChild.offsetLeft)) < 1.5
      && Math.abs(parseFloat(pill.width) - active.offsetWidth) < 1.5;
  })()`);
  if (!aligned) throw Error('Selection does not match the active tab in ' + selector);
  console.log('Active tab aligned:', selector);
};
let failure;
try {
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `${process.env.LEGACY_ABORT === '1' ? 'delete AbortSignal.any;delete AbortSignal.timeout;delete AbortSignal.prototype.throwIfAborted;' : ''}localStorage.setItem('mochy_playlists_v1',JSON.stringify([{id:'android-playback-check',name:'Haruna playback check',createdAt:1,songs:[{id:'nlsvcTYXUAE',title:'Higo Remix playback fixture',artist:'Ngô Lan Hương',thumbnail:'https://i.ytimg.com/vi/nlsvcTYXUAE/hqdefault.jpg',duration:160,isMusicVideo:true}]}]));
    window.__audios = [];
    window.__playEvents = [];
    const OriginalAudio = window.Audio;
    window.Audio = function(...args) {
      const audio = new OriginalAudio(...args);
      window.__audios.push(audio);
      for (const event of ['playing', 'waiting', 'pause', 'error']) {
        audio.addEventListener(event, () => window.__playEvents.push({
          event, source: audio.src.includes('_capacitor_http_interceptor_') ? (audio.src.includes('googlevideo.com') ? 'device' : 'host-native') : 'web', code: audio.error?.code, time: audio.currentTime, ready: audio.readyState, ms: performance.now(),
          buffered: audio.buffered.length ? audio.buffered.end(0) : 0
        }));
      }
      return audio;
    };
    window.Audio.prototype = OriginalAudio.prototype;` });
  await send('Page.reload');
  await until('document.querySelector(".bottom-nav")');
  if (process.env.VERIFY_SOUNDCLOUD === '1') {
    await evaluate("document.querySelectorAll('.bottom-nav button')[1].click()");
    await until("document.querySelector('.search-input')");
    await evaluate(`(() => {
      document.querySelector('[aria-label="Nguồn tìm kiếm"] button:last-child').click();
      const input = document.querySelector('.search-input');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'3 strikes terror jr');
      input.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    await evaluate("document.querySelector('form.search-bar').requestSubmit()");
    await until("document.querySelector('.search-results .song-row')");
    await evaluate("document.querySelector('.search-results .song-row').click()");
    await until('window.__audios.some(a => !a.paused && a.currentTime > 12)');
    console.log('SoundCloud playback passed 12 seconds');
    await evaluate('window.__audios.find(a=>!a.paused).currentTime=45');
    await until('window.__audios.some(a => !a.paused && !a.seeking && a.currentTime > 47)');
    console.log('SoundCloud seek passed');
  } else {
  await evaluate(`[...document.querySelectorAll('.bottom-nav button')].find(b=>b.textContent.includes('Thư viện')).click()`);
  await until(`[...document.querySelectorAll('.song-row')].some(row=>row.textContent.includes('Haruna playback check'))`);
  await evaluate(`[...document.querySelectorAll('.song-row')].find(row=>row.textContent.includes('Haruna playback check')).click()`);
  await until(`[...document.querySelectorAll('.song-row')].some(row=>row.textContent.includes('Higo Remix playback fixture'))`);
  await evaluate(`[...document.querySelectorAll('.song-row')].find(row=>row.textContent.includes('Higo Remix playback fixture')).click()`);
  // Observe a clean start before deliberately interrupting the stream.
  await until('window.__audios.some(a => !a.paused && a.currentTime > 8)');
  if (process.env.VERIFY_NOTIFICATION === '1') {
    const session = execFileSync('adb', ['shell', 'dumpsys', 'media_session'], {encoding:'utf8'});
    const notifications = execFileSync('adb', ['shell', 'dumpsys', 'notification', '--noredact'], {encoding:'utf8'});
    const title = 'Higo Remix playback fixture';
    if (!session.includes(title)) throw Error('Track missing from Android MediaSession');
    if (!notifications.split('\n').some(line => line.includes('android.title') && line.includes(title))) {
      throw Error('Track missing from Android notification');
    }
    console.log('Android media session and notification show the current song');
  }
  const startup = await evaluate('window.__playEvents');
  console.log('First eight seconds', startup);
  if (startup.some(e => e.time > 0.1 && ['waiting', 'pause', 'error'].includes(e.event))) {
    throw Error('Audio interrupted in the first eight seconds');
  }
  if (process.env.VERIFY_NOTIFICATION === '1') {
    await evaluate('window.__audios.find(a=>!a.paused).currentTime=75');
    await until('window.__audios.some(a=>!a.paused && !a.seeking && a.currentTime>80)');
    console.log('Playback beyond first 1 MiB passed');
  }
  if (process.env.VERIFY_RECOVERY === '1') {
    const position = await evaluate(`(() => {
      const audio = window.__audios.find(a => !a.paused);
      const time = audio.currentTime;
      window.__beforeReload = audio.src;
      audio.addEventListener('playing', () => { window.__resumedAt = audio.currentTime; }, { once: true });
      audio.pause();
      audio.dispatchEvent(new Event('error'));
      return time;
    })()`);
    await until(`window.__audios.some(a => a.src !== window.__beforeReload && !a.paused && a.currentTime > ${position + 2})`);
    const restored = await evaluate(`window.__audios.find(a => !a.paused).currentTime`);
    const resumedAt = await evaluate('window.__resumedAt');
    if (!Number.isFinite(resumedAt) || resumedAt < position - 0.5) throw Error('Playback restarted at the beginning');
    console.log('Recovered from simulated interruption', { position, resumedAt, restored });
    if (await evaluate('document.querySelector("iframe") !== null')) throw Error('Unexpected video fallback');
  } else await sleep(10000);
  if (process.env.VERIFY_RELATED === '1') {
    await checkSelection('.bottom-nav');
    await evaluate(`document.querySelector('button[aria-label^="Mở trình phát:"]').click()`);
    await evaluate(`[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')?.startsWith('Hàng đợi (')).click()`);
    await until('document.querySelector(".fp-queue .related-row")');
    await checkSelection('.fp-tabs');
    const transparent = await evaluate(`(() => {
      const style = getComputedStyle(document.querySelector('.full-player'));
      return style.backgroundImage === 'none' && style.backgroundColor === 'rgba(0, 0, 0, 0)';
    })()`);
    if (transparent) throw Error('Queue overlays the library without a background');
    const before = await evaluate(`({count:document.querySelectorAll('.queue-list > li').length,current:document.querySelector('.queue-track[aria-current=true]')?.textContent})`);
    await evaluate(`document.querySelector('.fp-queue .related-row > button[aria-label^="Thêm vào hàng đợi:"]').click()`);
    await until(`document.querySelectorAll('.queue-list > li').length===${before.count + 1}`);
    const current = await evaluate(`document.querySelector('.queue-track[aria-current=true]')?.textContent`);
    if (current !== before.current) throw Error('Adding a recommendation interrupted current playback');
    await evaluate(`document.querySelector('[aria-label="Minimize player"]').click()`);
    await evaluate(`document.querySelector('.mini-open').click()`);
    await sleep(400);
    if (!await evaluate(`document.querySelector('.full-player:not([inert]) .fp-queue') !== null`)) {
      throw Error('A pending close dismissed the reopened queue');
    }
  }

  }
} catch (e) { failure = String(e); }
const state = await evaluate(`({text:document.body.innerText,rootChildren:document.getElementById('root')?.children.length,ua:navigator.userAgent,playEvents:window.__playEvents,mediaSession:'mediaSession' in navigator,metadata:typeof MediaMetadata,audios:window.__audios?.map(a=>({src:a.src ? new URL(a.src).protocol : '',paused:a.paused,time:a.currentTime,ready:a.readyState,error:a.error?.code})),iframes:[...document.querySelectorAll('iframe')].map(f=>f.src)})`);
writeFileSync('android-report/report.json', JSON.stringify({ failure, state, events }, null, 2));
const screenshot = await send('Page.captureScreenshot');
writeFileSync('android-report/screen.png', Buffer.from(screenshot.data, 'base64'));
console.log(JSON.stringify({ failure, state, exceptions: events.filter(e => e.method === 'Runtime.exceptionThrown') }, null, 2));
ws.close();
if (failure || events.some(e => e.method === 'Runtime.exceptionThrown') || !state.rootChildren || !state.audios?.some(a=>a.time > 1 && !a.paused)) process.exitCode = 1;

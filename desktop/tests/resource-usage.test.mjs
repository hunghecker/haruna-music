import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';

test('alignment never decodes recordings concurrently, including across song changes', async () => {
  const result = await build({ entryPoints:['src/services/lyricAlignment.ts'], bundle:true, platform:'node', format:'cjs', write:false });
  let active=0,peak=0,decodes=0;
  const context={ exports:{}, Float32Array,Float64Array,Uint8Array,AbortController,
    fetch:async()=>new Response(new Uint8Array(64),{headers:{'content-type':'audio/mp4','content-length':'64'}}),
    OfflineAudioContext:class { async decodeAudioData(){ active++;peak=Math.max(peak,active);decodes++;await new Promise(r=>setTimeout(r,5));active--;return {duration:1,numberOfChannels:1,getChannelData:()=>new Float32Array(8000)};} },
  };
  context.module={exports:context.exports};
  vm.runInNewContext(result.outputFiles[0].text,context);
  const {alignRecordings}=context.module.exports;
  await Promise.all([alignRecordings('/a','/b',new AbortController().signal),alignRecordings('/c','/d',new AbortController().signal)]);
  assert.equal(peak,1);
  assert.equal(decodes,4);
  const abort=new AbortController();abort.abort();await alignRecordings('/x','/y',abort.signal);
  assert.equal(decodes,4,'cancelled jobs must not allocate a decoder');
});

test('hidden karaoke does not schedule animation frames and visible karaoke resumes', async () => {
  const result=await build({entryPoints:['src/components/TimedWords.tsx'],bundle:true,platform:'node',format:'cjs',write:false,
    jsx:'transform',define:{'import.meta.env.MODE':JSON.stringify('desktop')},plugins:[{name:'fake-react-context',setup(b){
      b.onResolve({filter:/^react\/jsx-runtime$/},()=>({path:'jsx',namespace:'test'}));
      b.onResolve({filter:/^react$/},()=>({path:'react',namespace:'test'}));
      b.onResolve({filter:/PlayerContext$/},()=>({path:'player',namespace:'test'}));
      b.onLoad({filter:/.*/,namespace:'test'},args=>({contents:args.path==='jsx' ? 'export const jsx=()=>null; export const jsxs=jsx; export const Fragment=0;' : args.path==='react'
        ? 'export const useRef=()=>({current:globalThis.__node}); export const useEffect=f=>{globalThis.__cleanup=f()}; export default {createElement:()=>null,Fragment:0};'
        : 'export const usePlayer=()=>({isPlaying:true,isPlayerOpen:true,getPlaybackTime:()=>1});',loader:'js'}));
    }}]});
  let observer;let id=0;const frames=new Map(),listeners=new Map();
  const context={exports:{},performance:{now:()=>100},window:{matchMedia:()=>({matches:false})},
    document:{hidden:false,addEventListener:(k,f)=>listeners.set(k,f),removeEventListener:k=>listeners.delete(k)},
    requestAnimationFrame:f=>{frames.set(++id,f);return id},cancelAnimationFrame:n=>frames.delete(n),
    IntersectionObserver:class{constructor(callback){observer=callback;}observe(){}disconnect(){}},
    __node:{querySelectorAll:()=>[{style:{setProperty(){}},toggleAttribute(){}}]},
  };context.module={exports:context.exports};vm.runInNewContext(result.outputFiles[0].text,context);
  context.module.exports.TimedWords({line:{text:'Test',words:[{start:0,end:2,from:0,to:4}]},time:0,offset:0});
  observer([{isIntersecting:false}]);assert.equal(frames.size,0);
  observer([{isIntersecting:true}]);assert.equal(frames.size,1);
  context.document.hidden=true;listeners.get('visibilitychange')();assert.equal(frames.size,0);
  context.document.hidden=false;listeners.get('visibilitychange')();assert.equal(frames.size,1);
  observer([{isIntersecting:false}]);assert.equal(frames.size,0);
  context.__cleanup();assert.equal(listeners.size,0);
});


test('DynamicRust preset caps auto/high FPS without raising a lower user limit', async()=>{
  const result=await build({entryPoints:['desktop/island-performance.ts'],bundle:true,platform:'node',format:'cjs',write:false});
  const context={exports:{}};context.module={exports:context.exports};vm.runInNewContext(result.outputFiles[0].text,context);
  const {islandPerformance}=context.module.exports;
  for(const [input,expected] of [[0,60],[144,60],[30,30],[45,45],[null,60],[-1,60]]){
    const original={targetFps:input,lyricsOffsetSecs:0.5};
    const preset=islandPerformance(original);
    assert.equal(preset.targetFps,expected);assert.equal(preset.memoryMode,'ultra-low');assert.equal(preset.uncapFps,false);
    assert.equal(original.targetFps,input);assert.equal(original.lyricsOffsetSecs,0.5);
  }
});

// Version-2 users must receive only the memory preset, retaining lyric timing.
test('existing Island settings migrate without resetting lyric offsets or placement',async()=>{
  const fs=await import('node:fs');const path=await import('node:path');const os=await import('node:os');const {createRequire}=await import('node:module');
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'haruna-island-test-'));
  try{
    const user=path.join(folder,'user'),data=path.join(folder,'data');fs.mkdirSync(user,{recursive:true});fs.mkdirSync(path.join(data,'DynamicRust'),{recursive:true});
    fs.writeFileSync(path.join(user,'dynamic-island.json'),JSON.stringify({enabled:false,lyricsPresetVersion:2}));
    const configPath=path.join(data,'DynamicRust','config.json');
    fs.writeFileSync(configPath,JSON.stringify({targetFps:144,lyricsOffsetSecs:1.25,songLyricsOffsets:{track:0.4},dockPosition:'top-right',glassPreset:'liquid'}));
    const result=await build({entryPoints:['desktop/dynamic-island.ts'],bundle:true,platform:'node',format:'cjs',write:false,plugins:[{name:'electron-test',setup(b){b.onResolve({filter:/^electron$/},()=>({path:'electron',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export const {app,dialog,Menu,shell}=globalThis.__electron;',loader:'js'}));}}]});
    const context={exports:{},require:createRequire(import.meta.url),process:{platform:'win32'},setTimeout,clearTimeout,
      __electron:{app:{isPackaged:false,getAppPath:()=>folder,getPath:n=>n==='appData'?data:user,once(){}},dialog:{showErrorBox:(_,m)=>{throw Error(m)}},Menu:{buildFromTemplate:()=>({}),setApplicationMenu(){}},shell:{}}};
    context.module={exports:context.exports};vm.runInNewContext(result.outputFiles[0].text,context);context.module.exports.installDynamicIsland();
    const saved=JSON.parse(fs.readFileSync(configPath,'utf8'));
    assert.equal(saved.targetFps,60);assert.equal(saved.memoryMode,'ultra-low');assert.equal(saved.uncapFps,false);
    assert.equal(saved.lyricsOffsetSecs,1.25);assert.deepEqual(saved.songLyricsOffsets,{track:0.4});assert.equal(saved.dockPosition,'top-right');assert.equal(saved.glassPreset,'liquid');
    assert.equal(JSON.parse(fs.readFileSync(path.join(user,'dynamic-island.json'),'utf8')).lyricsPresetVersion,3);
  }finally{fs.rmSync(folder,{recursive:true,force:true});}
});

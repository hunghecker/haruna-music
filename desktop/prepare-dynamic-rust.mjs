import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const directory = new URL('./vendor/dynamic-rust/', import.meta.url);
const version = 'v1.7.1';
const executable = 'DynamicRust.exe';
const digest = '509ad18365365cbfd5af5d0365533c13b0a5730c875abb45f1700c5510466e1e';
await mkdir(directory, { recursive: true });

async function download(name, url, expectedHash) {
  const destination = new URL(name, directory);
  try {
    const existing = await readFile(destination);
    if (!expectedHash || createHash('sha256').update(existing).digest('hex') === expectedHash) return;
  } catch {}
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed for ${name}: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (expectedHash && createHash('sha256').update(bytes).digest('hex') !== expectedHash) {
    throw new Error('DynamicRust executable checksum mismatch');
  }
  await writeFile(destination, bytes);
}

await download(executable, `https://github.com/AndrewQng/DynamicRust/releases/download/${version}/DynamicRust-${version}-windows-x64.exe`, digest);
for (const name of ['LICENSE', 'NOTICE']) {
  await download(name, `https://raw.githubusercontent.com/AndrewQng/DynamicRust/${version}/${name}`);
}
await download('DynamicRust-source.zip', `https://api.github.com/repos/AndrewQng/DynamicRust/zipball/${version}`);
await writeFile(new URL('README.txt', directory),
  'DynamicRust v1.7.1 by AndrewNg (AndrewQng)\nhttps://github.com/AndrewQng/DynamicRust\nGPL-3.0-only. Unmodified official Windows binary.\nCorresponding source, LICENSE and NOTICE are included.\nHaruna launches the companion and communicates through Windows Media Session.\n');
console.log('DynamicRust verified and prepared at', fileURLToPath(directory));

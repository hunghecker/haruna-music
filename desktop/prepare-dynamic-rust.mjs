import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// DynamicRust is Windows-only; other desktop packages must not ship its executable.
if (process.platform !== 'win32') process.exit(0);

const directory = new URL('./vendor/dynamic-rust/', import.meta.url);
const version = 'v1.7.3';
const executable = 'DynamicRust.exe';
const digest = '9513644b587abe3e0b491eddad54ec2f61770f195c842e42a10c00e465ad4c0b';
await mkdir(directory, { recursive: true });

let preparedVersion = '';
try { preparedVersion = (await readFile(new URL('version.txt', directory), 'utf8')).trim(); } catch {}
async function download(name, url, expectedHash) {
  const destination = new URL(name, directory);
  try {
    const existing = await readFile(destination);
    if (expectedHash ? createHash('sha256').update(existing).digest('hex') === expectedHash : preparedVersion === version) return;
  } catch {}
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed for ${name}: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (expectedHash && createHash('sha256').update(bytes).digest('hex') !== expectedHash) {
    throw new Error('DynamicRust executable checksum mismatch');
  }
  const temporary = new URL(name + '.tmp', directory);
  await writeFile(temporary, bytes);
  await rename(temporary, destination);
}

await download(executable, `https://github.com/AndrewQng/DynamicRust/releases/download/${version}/DynamicRust-${version}-windows-x64.exe`, digest);
for (const name of ['LICENSE', 'NOTICE']) {
  await download(name, `https://raw.githubusercontent.com/AndrewQng/DynamicRust/${version}/${name}`);
}
await download('DynamicRust-source.zip', `https://api.github.com/repos/AndrewQng/DynamicRust/zipball/${version}`);
await writeFile(new URL('README.txt', directory),
  'DynamicRust v1.7.3 by AndrewNg (AndrewQng)\nhttps://github.com/AndrewQng/DynamicRust\nGPL-3.0-only. Unmodified official Windows binary.\nCorresponding source, LICENSE and NOTICE are included.\nHaruna launches the companion and communicates through Windows Media Session.\n');
await writeFile(new URL('version.txt', directory), version + '\n');
console.log('DynamicRust verified and prepared at', fileURLToPath(directory));

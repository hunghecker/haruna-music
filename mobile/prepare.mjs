import { existsSync } from 'node:fs';
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
const platform = process.argv[2];
if (!['android', 'ios'].includes(platform)) throw new Error('Expected android or ios');
function cap(...args) {
  const result = spawnSync(process.execPath, ['node_modules/@capacitor/cli/bin/capacitor', ...args], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status || 1);
}
if (!existsSync(platform)) cap('add', platform);
cap('sync', platform);
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const build = Number(process.env.GITHUB_RUN_NUMBER || 1);
if (platform === 'android') {
  const file = 'android/app/build.gradle';
  let gradle = await readFile(file, 'utf8');
  gradle = gradle.replace(/versionCode \d+/, `versionCode ${build}`).replace(/versionName "[^"]+"/, `versionName "${version}"`);
  await writeFile(file, gradle);
  await copyFile('mobile/AppIcon.png', 'android/app/src/main/res/drawable/haruna_icon.png');
  const manifest = 'android/app/src/main/AndroidManifest.xml';
  let xml = await readFile(manifest, 'utf8');
  xml = xml.replace(/android:icon="[^"]+"/, 'android:icon="@drawable/haruna_icon"').replace(/android:roundIcon="[^"]+"/, 'android:roundIcon="@drawable/haruna_icon"');
  await writeFile(manifest, xml);
} else {
  const file = 'ios/App/App.xcodeproj/project.pbxproj';
  let project = await readFile(file, 'utf8');
  project = project.replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`).replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${build};`);
  await writeFile(file, project);
  const icons = 'ios/App/App/Assets.xcassets/AppIcon.appiconset';
  await copyFile('mobile/AppIcon.png', `${icons}/AppIcon.png`);
  await writeFile(`${icons}/Contents.json`, JSON.stringify({ images: [{ filename: 'AppIcon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }], info: { author: 'xcode', version: 1 } }, null, 2));
}

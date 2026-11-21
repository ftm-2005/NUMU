import { mkdir, copyFile, readdir, cp } from 'node:fs/promises';
await mkdir('dist/src', { recursive: true });
for (const name of ['index.html', 'favicon.svg', 'favicon.ico']) await copyFile(name, `dist/${name}`);
await mkdir('dist/assets', { recursive: true });
for (const name of await readdir('assets')) await copyFile(`assets/${name}`, `dist/assets/${name}`);
for (const name of await readdir('src')) {
  if (/\.(js|css|png|svg)$/.test(name)) await copyFile(`src/${name}`, `dist/src/${name}`);
}
console.log('Static NUMU build created in dist/');

// Preserve static asset folders (badges, logos, lecture and escape-room audio, including subfolders).
for (const folder of ['badges', 'logos', 'shop-frames', 'lectures', 'escape']) {
  try {
    await cp(`src/${folder}`, `dist/src/${folder}`, { recursive: true });
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
}

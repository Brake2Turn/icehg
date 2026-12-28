// Builds the app as ONE complete, self-contained HTML page for publishing as a claude.ai artifact.
// Usage: npm run build:artifact  → artifact/icehg.html (publish it as the artifact's index.html, as is)
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

execSync('npx vite build --mode artifact', { stdio: 'inherit' });
const dir = 'dist-artifact/assets';
const files = readdirSync(dir);
const js = files.filter((f) => f.endsWith('.js')).map((f) => readFileSync(`${dir}/${f}`, 'utf8'));
const css = files.filter((f) => f.endsWith('.css')).map((f) => readFileSync(`${dir}/${f}`, 'utf8'));
if (js.length !== 1) throw new Error(`expected one JS bundle, got ${js.length}`);
const safeJs = js[0].replace(/<\/script/gi, '<\\/script');
// The search description claude.ai shows for the page (what it is and what you do in it).
const search =
  'A Hunger Games-style battle simulator you play in the browser. Fill a board of tributes with names, photos and quirks, ' +
  'set who likes or hates whom, then watch the dice play out on an animated arena map with a live event feed, a day and ' +
  'night clock, Gamemaker hazards and a Victor at the end. Similar to text-based battle royale simulators.';
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>I Could Eat a Horse Games</title>
<meta name="claude:search" content="${search}">
<meta name="theme-color" content="#0b0d12">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oswald:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap">
<style>:root{color-scheme:dark;background:#0b0d12}body{background:#0b0d12}</style>
<style>${css.join('\n')}</style>
</head>
<body>
<div id="root"></div>
<script type="module">${safeJs}</script>
</body>
</html>
`;
mkdirSync('artifact', { recursive: true });
writeFileSync('artifact/icehg.html', html);
console.log(`artifact/icehg.html: ${(html.length / 1024).toFixed(0)} KB`);

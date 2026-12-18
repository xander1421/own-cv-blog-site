#!/usr/bin/env node
// Notify IndexNow (Bing, Yandex, Seznam, Naver) of updated URLs after deploying.
// Usage: node scripts/ping-indexnow.mjs https://www.alexpruteanu.cloud/tools/ ...
//        node scripts/ping-indexnow.mjs --all   (reads every <loc> from dist/sitemap-0.xml)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const HOST = 'www.alexpruteanu.cloud';
const KEY = 'af7ebd0a052bb9089fcb1972e468eac3';
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;

const args = process.argv.slice(2);
let urls = [];
if (args.includes('--all')) {
  const xml = readFileSync(resolve('dist/sitemap-0.xml'), 'utf8');
  urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
} else {
  urls = args.filter((a) => a.startsWith(`https://${HOST}/`));
}

if (urls.length === 0) {
  console.error('Pass --all or one or more https://www.alexpruteanu.cloud/... URLs.');
  process.exit(2);
}

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList: urls }),
});
const body = await res.text();
console.log(`IndexNow HTTP ${res.status} (${urls.length} URLs)${body ? ': ' + body.slice(0, 200) : ''}`);
if (!res.ok) process.exit(1);

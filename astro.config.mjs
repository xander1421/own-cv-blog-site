// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import mermaid from 'astro-mermaid';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';

const SITE = 'https://www.alexpruteanu.cloud';
const LOCALE_RE = /^\/(?:de|es|pt|fr|ro)(?=\/|$)/;
const gitDateCache = new Map();

function gitLastMod(relPath, cwd = process.cwd()) {
  const key = `${cwd}:${relPath}`;
  if (gitDateCache.has(key)) return gitDateCache.get(key);
  let out;
  try {
    const raw = execFileSync('git', ['log', '-1', '--format=%cI', '--', relPath], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (raw) out = new Date(raw).toISOString();
  } catch {
    out = undefined;
  }
  gitDateCache.set(key, out);
  return out;
}

function blogFrontmatterDate(slug) {
  const file = resolve('src/content/blog', `${slug}.md`);
  if (!existsSync(file)) return undefined;
  const head = readFileSync(file, 'utf8').slice(0, 1200);
  // Check `updated` / `modifiedTime` before `date` because `date` appears first in frontmatter.
  const m =
    head.match(/^(?:updated|modifiedTime):\s*["']?(\d{4}-\d{2}-\d{2}[^"'\n]*)["']?/m) ??
    head.match(/^date:\s*["']?(\d{4}-\d{2}-\d{2}[^"'\n]*)["']?/m);
  if (!m) return gitLastMod(`src/content/blog/${slug}.md`);
  const d = new Date(m[1].trim());
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function resolveLastMod(url) {
  const { pathname } = new URL(url);
  if (pathname === '/kayber/' || pathname === '/kayber/privacy/') {
    const repo = resolve(homedir(), 'Projects/keybr-rs');
    const rel = pathname === '/kayber/' ? 'web/index.html' : 'web/privacy/index.html';
    return existsSync(resolve(repo, rel)) ? gitLastMod(rel, repo) : undefined;
  }
  const stripped = pathname.replace(LOCALE_RE, '') || '/';
  const blogMatch = stripped.match(/^\/blog\/([^/]+)\/$/);
  if (blogMatch) return blogFrontmatterDate(blogMatch[1]);
  const clean = stripped.replace(/^\/|\/$/g, '');
  const candidates = clean
    ? [`src/pages/${clean}.astro`, `src/pages/${clean}/index.astro`, `src/components/pages/${clean}.astro`]
    : ['src/pages/index.astro', 'src/components/pages/HomePage.astro'];
  for (const rel of candidates) {
    if (existsSync(resolve(rel))) return gitLastMod(rel);
  }
  return undefined;
}

// https://astro.build/config
export default defineConfig({
  site: SITE,
  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'de', 'es', 'pt', 'fr', 'ro'],
    routing: { prefixDefaultLocale: false },
  },
  integrations: [
    sitemap({
      // /kayber/ is copied from keybr-rs/dist after `astro build`, so register it explicitly.
      customPages: [`${SITE}/kayber/`, `${SITE}/kayber/privacy/`],
      serialize(item) {
        const lastmod = resolveLastMod(item.url);
        if (lastmod) item.lastmod = lastmod;
        else delete item.lastmod;
        return item;
      },
    }),
    mermaid({ theme: 'dark' }),
  ],
  markdown: {
    shikiConfig: {
      theme: 'tokyo-night',
      wrap: true,
    },
  },
  vite: {
    build: {
      // Inline small CSS files to reduce requests
      assetsInlineLimit: 4096,
      // CSS code splitting optimization
      cssCodeSplit: true,
      rollupOptions: {
        output: {
          // Aggressive code splitting for better caching
          manualChunks: undefined,
        },
      },
    },
  },
});

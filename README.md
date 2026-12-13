# alexpruteanu.cloud

Personal site and engineering notes by Alexandru Pruteanu. Built with Astro. The homepage introduces my work on software and infrastructure. [How I work](https://www.alexpruteanu.cloud/blog/how-i-work-with-orca) describes AI orchestration, shared project memory and independent review.

## Keeping project links current

The homepage and projects list live in `src/components/pages/Home.astro` and `ProjectsIndex.astro`. Update their copy for all six locales in `src/i18n/content/home.ts` and `projects.ts`. Keep `public/llms.txt` in sync. Blog posts live in `src/content/blog/`.

- [Hindsight RS](https://github.com/xander1421/hindsight-rs#run-locally) has its own local setup and Python comparison instructions. The site links to it and runs no memory service.
- [Kayber](https://github.com/xander1421/kayber#quick-start) is served at `/kayber/` for every locale. In the game checkout run `make setup` once, then `cargo test --locked --workspace` and `make web`. Set `KAYBER_DIST` to the absolute path of that checkout’s `dist` folder before deploying this site. The multiplayer server deploys separately.

## 📂 Project Structure

```text
/
├── public/              # Static assets
├── src/
│   ├── content/
│   │   └── blog/       # Blog posts in Markdown
│   ├── layouts/
│   │   └── BaseLayout.astro  # Main layout with global styles
│   └── pages/
│       ├── index.astro       # Homepage
│       ├── about.astro       # CV/About page
│       ├── blog.astro        # Blog listing
│       ├── blog/
│       |   └── [slug].astro  # Dynamic blog post pages
│       └── neural-link.astro

└── package.json
```

## 🧞 Commands

All commands are run from the root of the project:

| Command                   | Action                                           |
| :------------------------ | :----------------------------------------------- |
| `npm install`             | Installs dependencies                            |
| `npm run dev`             | Starts local dev server at `localhost:4321`      |
| `npm run build`           | Build your production site to `./dist/`          |
| `npm run preview`         | Preview your build locally, before deploying     |
| `npm run astro ...`       | Run CLI commands like `astro add`, `astro check` |
| `bunx astro check`        | Runs typecheck                                   |

## ✍️ Adding Blog Posts

1. Create a new `.md` file in `src/content/blog/`
2. Add frontmatter at the top:

```markdown
---
title: "Your Post Title"
date: "2025-01-22"
description: "Brief description of your post"
tags: ["DevOps", "AWS", "Kubernetes"]
---

# Your content here...
```

3. Build and deploy - the blog page will automatically list your new post!

## 🌐 Deployment

Cloudflare Workers Static Assets serves the blog and Kayber together on www.alexpruteanu.cloud. The apex Worker redirects paths and query strings to www.

Use a signed-in Wrangler CLI and the current Kayber web build. Run `make web` in the game checkout after game changes. By default the site uses `$HOME/Projects/keybr-rs/dist`. Set `KAYBER_DIST` to use a different build directory.

```bash
npm run deploy:cloudflare
```

This builds the site, copies only public game assets, checks SEO, and deploys the www Worker. If the apex redirect changes, deploy it separately with `wrangler deploy -c cloudflare/apex.toml`. The Cloudflare build omits Vercel Analytics. Keep the apex and www DNS records proxied so the routes run.

## 🛠️ Tech Stack

- **Framework**: [Astro](https://astro.build) 5.14.6
- **Styling**: Custom CSS with CSS Variables
- **Typography**: Orbitron & Share Tech Mono (Google Fonts)
- **Markdown**: marked library for blog posts
- **Deployment**: Cloudflare Workers Static Assets

## 📬 Connect

- **GitHub**: [xander1421](https://github.com/xander1421)
- **LinkedIn**: [alexandru-prt](https://linkedin.com/in/alexandru-prt)

---

Built with ❤️ and ☕

## Chatter product and team-pilot pages

- `/chatter-waitlist/` keeps the general product overview and real-device demos.
- `/chatter-teams/` explains the supported team pilot and its hosting/support terms.
- `/chatter-teams/deployment/` is the deployment and handover brief for a technical lead.
- `outreach/chatter-pitch.md` contains audience-specific wording and verified claim boundaries.

The inquiry form builds an email draft locally or copies the request for webmail.
It does not submit to a backend, store entries or report that a request was sent.
The recipient and subject are fixed in `src/data/chatterPilot.ts`. Build/SEO and
form checks before release:

```bash
npm run build
npm run astro -- check
npm run seo
npm run check:pilot
```

GitHub pushes still build the Vercel fallback. Run the Cloudflare deployment command to publish to the primary site. Verify the
public page and inquiry links after a site release, then update any outreach
system's destination URL. Never point an active campaign at an unpublished page.

### Homepage product orbit

The homepage hero embeds `src/components/ProductOrbit.astro`. It uses the same localized product data as the Projects page in `src/data/projects.ts`. Hover, focus or tap an icon to pause its orbit and open an anchored preview. Escape or a tap outside dismisses it. Keyboard users can tab into the orbit, change products with the arrow keys, then tab to the selected link. The Kayber preview and project listing share a disclosed affiliate link in `src/components/KeychronLink.astro`.

The checked-in WebP image needs no runtime renderer. To regenerate it from the site root with [Sculta](https://github.com/wrong-nebula/sculta) on PATH, a C++20 compiler with OpenMP, and ImageMagick 7, run `sh scripts/orbit/render.sh`. The offline renderer uses the horizon and disk dimensions from the Sculta scene, traces light paths for a non-rotating black hole, and applies an artistic color and glow pass. The browser projects three inclined circular orbits using CSS perspective. The black hole occludes icons on the far side. The hero and Projects page share `src/components/ProductIcon.astro`. Refresh the Chatter, Kayber and YT-FS artwork in `public/images/products/` from the client’s `assets/icon.svg`, Kayber’s `packaging/keybr-rs.svg` and the extension’s `src/icons/128.png`, respectively. Reduced motion disables the orbit.

With Playwright and Chromium available, run `node scripts/orbit/check.cjs http://localhost:4321` against the running site. Set `CHROMIUM` to use a local executable. The check exercises perspective, touch, keyboard navigation and preview positioning. It checks the referral URL without visiting the store.

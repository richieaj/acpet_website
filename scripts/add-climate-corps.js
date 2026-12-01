#!/usr/bin/env node
// Builds the four Climate Corps pages in the ACPET layout with the Climate Corps colours and artwork,
// recreated from x.ashoka.edu.in, and saves each one as a DRAFT:
//   /climate-corps/                    the fellowship         (scripts/climate-corps/fellowship.js)
//   /climate-corps/host-a-fellow/      for host organisations (scripts/climate-corps/host.js)
//   /climate-corps/become-a-fellow/    for applicants         (scripts/climate-corps/fellow.js)
//   /climate-corps/training/           the training           (scripts/climate-corps/training.js)
// Pictures come from scripts/climate-corps/assets (no download needed) and go into the media library.
// The main menu gets a "Climate Corps" dropdown linking all four, saved in the shared header draft (admin → Menu).
// Nothing changes for visitors until each page is published in the admin (Pages → the page → Publish);
// the previous version stays in History.
//   node scripts/add-climate-corps.js            (Docker: docker compose exec app node scripts/add-climate-corps.js)
//   node scripts/add-climate-corps.js --force    also replace unpublished edits someone else left on these pages
// Safe to run again: pictures are only copied when changed and each draft is rebuilt.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSET_DIR, PAGES } from './climate-corps/shared.js';
import * as fellowship from './climate-corps/fellowship.js';
import * as host from './climate-corps/host.js';
import * as fellow from './climate-corps/fellow.js';
import * as training from './climate-corps/training.js';

export const ALL = [fellowship, host, fellow, training].map((p) => ({ ...p, slug: PAGES[p.key].slug }));
export const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'climate-corps', 'assets');
const AUTHOR = 'climate-corps-script';

// Shown in the media library, so staff reusing a picture know what it is. Artwork stays without (decorative).
const ALT = {
  'hero-fellowship.jpg': 'Krutika Dalvi, Climate Corps Fellow 2021, Mahindra Holidays',
  'hero-host.jpg': 'Paridhi Mishra (AshokaX) and Nitin Varkey (Blue Dart Express Ltd.)',
  'hero-training.jpg': 'Pavan Jaini and Niksa Khemka, Climate Corps Fellows 2025, Mahindra Group',
  'network.png': 'Fellows, hosts and partners connected in the Climate Corps network',
};

async function copyAssets(db) {
  const { PUBLIC_DIR, registerMedia } = await import('../src/db.js');
  const { optimizeImage } = await import('../src/optimize.js');
  const { syncFile } = await import('../src/cdn.js');
  const dir = path.join(PUBLIC_DIR, ...ASSET_DIR.split('/').filter(Boolean));
  fs.mkdirSync(dir, { recursive: true });
  let copied = 0;
  for (const name of fs.readdirSync(ASSETS)) {
    const src = path.join(ASSETS, name);
    const dest = path.join(dir, name);
    const size = fs.statSync(src).size;
    if (!fs.existsSync(dest) || fs.statSync(dest).size !== size) {
      fs.copyFileSync(src, `${dest}.part`);
      fs.renameSync(`${dest}.part`, dest); // never leaves half a file under the real name
      copied++;
    }
    const url = `${ASSET_DIR}/${name}`;
    registerMedia(url, size);
    if (ALT[name]) db.prepare("UPDATE media SET alt = ? WHERE url = ? AND alt = ''").run(ALT[name], url);
    const opt = await optimizeImage(url).catch(() => null);
    // CDN copies are best-effort, as for uploads in the admin: without them the site serves the file itself.
    for (const u of [url, opt]) await syncFile(u).catch((e) => console.warn(`CDN upload skipped for ${u}: ${e.message}`));
  }
  console.log(`Pictures: ${copied} copied to ${ASSET_DIR}/, ${fs.readdirSync(ASSETS).length} in the media library.`);
}

// ---------- the main menu ----------

export const MENU_ITEM = {
  label: 'Climate Corps',
  href: '',
  newTab: false,
  description: 'The Ashoka-Environmental Defense Fund Climate Corps Fellowship trains postgraduates and early-career professionals and places them with organisations working towards their climate goals.',
  image: `${ASSET_DIR}/hero-fellowship.jpg`,
  links: [
    ['Overview', `/${PAGES.fellowship.slug}/`], ['Host a Fellow', `/${PAGES.host.slug}/`],
    ['Become a Fellow', `/${PAGES.fellow.slug}/`], ['Training', `/${PAGES.training.slug}/`],
  ].map(([label, href]) => ({ label, href, newTab: false })),
};

// The theme fits six menu items on 1200–1300px wide screens; a seventh needs slightly smaller text and gaps there.
const FIT_MARK = '<!-- cms:menu-fit -->';
export const MENU_FIT_CSS = `${FIT_MARK}<style>@media (min-width:1200px) and (max-width:1300px){.headerNavContainer .megaMenuNavLink{font-size:.86rem;margin-right:.4rem}}</style>`;

/** The header with a Climate Corps dropdown in the main menu (added, or brought up to date), or null if the header is not the usual one. */
export function withClimateCorpsMenu(header, readMenu, writeMenu) {
  const menu = readMenu(header);
  if (!menu) return null;
  const i = menu.main.findIndex((m) => m.label.trim().toLowerCase() === MENU_ITEM.label.toLowerCase());
  if (i >= 0) menu.main[i] = { ...MENU_ITEM, from: menu.main[i].from };
  else menu.main.push(MENU_ITEM);
  return writeMenu(header, menu);
}

/** The menu change goes into the shared header draft, as the admin's menu editor does; Publish in Menu makes it live. */
async function addToMenu(force) {
  const { getGlobalsDraft, getSetting, setGlobalsDraft } = await import('../src/db.js');
  const { menuError, readMenu, writeMenu } = await import('../src/menu.js');
  const gd = getGlobalsDraft();
  if (gd.data && gd.author !== AUTHOR && !force) {
    console.warn(`Menu not changed: the shared header has unpublished changes by ${gd.author || 'someone'}. Publish or discard them in Menu, then run again.`);
    return;
  }
  const header = withClimateCorpsMenu(gd.data?.header ?? getSetting('header', ''), readMenu, writeMenu);
  if (!header) { console.warn('Menu not changed: the header does not have the usual menu layout. Add Climate Corps in Menu by hand.'); return; }
  const error = menuError(readMenu(header));
  if (error) throw new Error(`Menu: ${error}`);
  const head = gd.data?.head ?? getSetting('head', '');
  // Already live as it should be: leave no empty draft behind (Menu would show "Draft — not live yet").
  if (!gd.data && header === getSetting('header', '') && head.includes(FIT_MARK)) { console.log('Menu: "Climate Corps" is already in the live menu.'); return; }
  setGlobalsDraft({ header, ...(head.includes(FIT_MARK) ? {} : { head: `${head}\n${MENU_FIT_CSS}` }) }, AUTHOR);
  console.log('Menu: "Climate Corps" dropdown added to the header draft (Menu → Publish).');
}

async function main() {
  const force = process.argv.includes('--force');
  const { DRAFT_FIELDS, createPage, db, getPageBySlug, getSetting, setDraft, tx } = await import('../src/db.js');

  // Checked for every page before anything is written, so a refusal leaves all four untouched.
  const busy = ALL.map((p) => getPageBySlug(p.slug)).filter((pg) => pg?.draft && pg.draft_author !== AUTHOR);
  if (busy.length && !force) {
    for (const pg of busy) console.error(`/${pg.slug}/ has unpublished changes by ${pg.draft_author || 'someone'}.`);
    console.error('Publish or discard them in the admin first, or run again with --force to replace them.');
    process.exitCode = 1;
    return;
  }

  await copyAssets(db);
  tx(() => {
    for (const p of ALL) {
      let page = getPageBySlug(p.slug);
      if (!page) {
        page = createPage({ slug: p.slug, title: p.title, status: 'draft', blocks: [], tail: getSetting('default_tail', ''), source_url: null });
        console.log(`Created /${p.slug}/ (hidden until published).`);
      }
      const base = page.draft ?? page;
      const draft = Object.fromEntries(DRAFT_FIELDS.map((k) => [k, base[k]]));
      setDraft(page.id, { ...draft, title: p.title, blocks: p.blocks() }, AUTHOR);
      console.log(`Draft saved: /${p.slug}/ (page #${page.id})`);
    }
  });
  await addToMenu(force);
  db.close();
  console.log('\nCheck each page signed in to the admin, adding ?preview=draft to its address, then publish it from Pages.');
  console.log('Publish the four pages and the menu together: they link to each other.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Failed: ${err.message}`);
    process.exitCode = 1;
  });
}

// Starter content that ships with the code (seed/), so a fresh copy of the repository shows the whole
// site after `npm install` and `npm start` (or `docker compose up`), with nothing to copy by hand:
//   seed/cms.sqlite          the database (pages, menu, forms, media list, staff accounts), copied
//                            into place only when there is no database yet, so it never overwrites edits
//   seed/opt-manifest.json   which picture has which fast WebP copy
//   seed/large/              files over GitHub's 100 MB limit, stored in pieces and joined back into
//                            public/ the first time they are missing (large.json lists them)
// `npm run seed:update` (scripts/make-seed.js) refreshes seed/ from the running site.
import fs from 'node:fs';
import path from 'node:path';

/** Puts the starter content in place where it is missing. Returns what it did, for the log. */
export function applySeed({ root, dbPath, dataDir }) {
  const seed = path.join(root, 'seed');
  const done = [];
  // Tests (node --test marks them with NODE_TEST_CONTEXT) start from an empty site; SEED=off does the same by hand.
  if (!fs.existsSync(seed) || process.env.SEED === 'off' || process.env.NODE_TEST_CONTEXT) return done;

  const copyIfMissing = (from, to, what) => {
    if (fs.existsSync(to) || !fs.existsSync(from)) return;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    done.push(what);
  };
  copyIfMissing(path.join(seed, 'cms.sqlite'), dbPath, 'database');
  copyIfMissing(path.join(seed, 'opt-manifest.json'), path.join(dataDir, 'opt-manifest.json'), 'picture list');

  const list = path.join(seed, 'large', 'large.json');
  if (fs.existsSync(list)) {
    for (const f of JSON.parse(fs.readFileSync(list, 'utf8'))) {
      const target = path.join(root, f.path);
      if (fs.existsSync(target) && fs.statSync(target).size === f.size) continue;
      // Joined into a temporary file first, so a stopped start never leaves half a file in place.
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const tmp = `${target}.joining`;
      const out = fs.openSync(tmp, 'w');
      try {
        for (const part of f.parts) fs.writeSync(out, fs.readFileSync(path.join(seed, 'large', part)));
      } finally {
        fs.closeSync(out);
      }
      if (fs.statSync(tmp).size !== f.size) {
        fs.rmSync(tmp);
        throw new Error(`seed: ${f.path} came out the wrong size; its pieces in seed/large are incomplete.`);
      }
      fs.renameSync(tmp, target);
      done.push(f.path);
    }
  }
  return done;
}

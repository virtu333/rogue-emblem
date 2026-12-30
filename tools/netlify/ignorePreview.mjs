// Netlify's ignore command for deploy previews (netlify.toml): exit 0 skips the build,
// exit 1 builds. A preview is skipped only when every file changed since the last
// preview build sits where the site build never reads (tests, docs, sims, CI, notes).
// Anything else, or any doubt (no base commit, a git error), builds. Production
// (main) always builds.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Paths the site build never reads: a change only here cannot change the preview. */
const IGNORABLE = [
  /^tests\//,
  /^docs\//,
  /^sim\//,
  /^\.github\//,
  /^\.husky\//,
  /^\.claude\//,
  /^[^/]+\.md$/,
  /^playwright(\.[a-z]+)?\.config\.js$/,
];

export function onlyIgnorableChanges(paths) {
  const list = paths.map((p) => p.trim()).filter(Boolean);
  return list.length > 0 && list.every((p) => IGNORABLE.some((re) => re.test(p)));
}

/** Exit code for Netlify: 0 skip, 1 build. */
export function ignoreExitCode({ base, head, diff }) {
  if (!base || !head || base === head) return 1;
  let paths;
  try {
    paths = diff(base, head);
  } catch {
    return 1;
  }
  return onlyIgnorableChanges(paths) ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = ignoreExitCode({
    base: process.env.CACHED_COMMIT_REF,
    head: process.env.COMMIT_REF,
    diff: (base, head) =>
      execFileSync('git', ['diff', '--name-only', base, head], { encoding: 'utf8' }).split('\n'),
  });
  console.log(code === 0 ? 'Only tests/docs changed: skipping the preview build.' : 'Building.');
  process.exit(code);
}

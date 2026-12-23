import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function nextVersion(current, bump) {
  const currentMatch = SEMVER.exec(current);
  if (!currentMatch) {
    throw new Error(`Current version is not X.Y.Z: ${current}`);
  }
  if (SEMVER.test(bump)) {
    const next = bump.split('.').map(Number);
    const previous = currentMatch.slice(1).map(Number);
    if (compareVersions(next, previous) <= 0) {
      throw new Error(`Target version ${bump} must be greater than ${current}.`);
    }
    return bump;
  }
  const [major, minor, patch] = currentMatch.slice(1).map(Number);
  if (bump === 'major') return `${major + 1}.0.0`;
  if (bump === 'minor') return `${major}.${minor + 1}.0`;
  if (bump === 'patch') return `${major}.${minor}.${patch + 1}`;
  throw new Error(`Unknown version bump "${bump}". Use patch, minor, major, or X.Y.Z.`);
}

function compareVersions(a, b) {
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function writeVersion(filePath, current, next, occurrences) {
  const raw = await readFile(filePath, 'utf8');
  const needle = `"version": "${current}"`;
  if (raw.split(needle).length - 1 < occurrences) {
    throw new Error(`Could not find ${occurrences} version field(s) in ${filePath}.`);
  }
  let remaining = occurrences;
  const updated = raw.replaceAll(needle, (match) => {
    if (remaining === 0) return match;
    remaining -= 1;
    return `"version": "${next}"`;
  });
  await writeFile(filePath, updated);
}

async function main() {
  const bump = process.argv[2];
  if (!bump) {
    console.error('Usage: npm run version:bump -- <patch|minor|major|X.Y.Z>');
    process.exitCode = 1;
    return;
  }

  const packagePath = path.join(ROOT, 'package.json');
  const lockPath = path.join(ROOT, 'package-lock.json');
  const manifestPath = path.join(ROOT, 'src', 'manifest.json');
  const pkg = await readJson(packagePath);
  const manifest = await readJson(manifestPath);
  const lock = await readJson(lockPath);
  const next = nextVersion(pkg.version, bump);

  if (manifest.version !== pkg.version) {
    throw new Error(
      `src/manifest.json version ${manifest.version} does not match package.json ${pkg.version}.`,
    );
  }
  if (lock.version !== pkg.version) {
    throw new Error(
      `package-lock.json version ${lock.version} does not match package.json ${pkg.version}.`,
    );
  }
  const lockOccurrences = lock.packages && lock.packages[''] ? 2 : 1;

  await writeVersion(packagePath, pkg.version, next, 1);
  await writeVersion(lockPath, pkg.version, next, lockOccurrences);
  await writeVersion(manifestPath, pkg.version, next, 1);

  console.log(`Bumped ${bump}: ${manifest.name} is now v${next}.`);
  console.log('Next: add a v' + next + ' entry to CHANGELOG.md, run npm test and npm run build,');
  console.log('then commit, push the branch, merge, and tag/push v' + next + ' on main.');
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

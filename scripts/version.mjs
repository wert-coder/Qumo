import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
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

async function readJson(filePath, label) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`Could not read ${label}: ${error.message}`);
  }
}

async function replaceFilesAtomically(updates) {
  const temps = [];
  try {
    for (const { filePath, content } of updates) {
      const tempPath = `${filePath}.${randomUUID()}.tmp`;
      await writeFile(tempPath, content, { flag: 'wx' });
      temps.push({ tempPath, filePath });
    }
    for (const { tempPath, filePath } of temps) {
      await rename(tempPath, filePath);
    }
  } catch (error) {
    await Promise.all(
      temps.map(({ tempPath }) => rm(tempPath, { force: true }).catch(() => {})),
    );
    throw error;
  }
}

export async function bumpVersion({ root = ROOT, bump, log = console.log } = {}) {
  const packagePath = path.join(root, 'package.json');
  const lockPath = path.join(root, 'package-lock.json');
  const manifestPath = path.join(root, 'src', 'manifest.json');
  const [pkg, manifest, lock] = await Promise.all([
    readJson(packagePath, 'package.json'),
    readJson(manifestPath, 'src/manifest.json'),
    readJson(lockPath, 'package-lock.json'),
  ]);
  if (typeof pkg?.version !== 'string') {
    throw new Error('package.json has no version field.');
  }
  const next = nextVersion(pkg.version, bump);

  if (manifest?.version !== pkg.version) {
    throw new Error(
      `src/manifest.json version ${manifest?.version} does not match package.json ${pkg.version}.`,
    );
  }
  if (lock?.version !== pkg.version) {
    throw new Error(
      `package-lock.json version ${lock?.version} does not match package.json ${pkg.version}.`,
    );
  }
  const rootPackage = lock.packages && lock.packages[''];
  if (!rootPackage || typeof rootPackage !== 'object') {
    throw new Error('package-lock.json has no root package entry.');
  }
  if (rootPackage.version !== pkg.version) {
    throw new Error(
      `package-lock.json root package version ${rootPackage.version} does not match package.json ${pkg.version}.`,
    );
  }

  const nextPkg = { ...pkg, version: next };
  const nextManifest = { ...manifest, version: next };
  const nextLock = {
    ...lock,
    version: next,
    packages: {
      ...lock.packages,
      '': { ...rootPackage, version: next },
    },
  };
  const updates = [
    { filePath: packagePath, content: `${JSON.stringify(nextPkg, null, 2)}\n` },
    { filePath: lockPath, content: `${JSON.stringify(nextLock, null, 2)}\n` },
    { filePath: manifestPath, content: `${JSON.stringify(nextManifest, null, 2)}\n` },
  ];
  await replaceFilesAtomically(updates);
  log(`Bumped ${bump}: ${manifest.name} is now v${next}.`);
  log('Next: add a v' + next + ' entry to CHANGELOG.md, run npm test and npm run build,');
  log('then commit, push the branch, merge, and tag/push v' + next + ' on main.');
  return { previous: pkg.version, next };
}

async function main() {
  const bump = process.argv[2];
  if (!bump) {
    console.error('Usage: npm run version:bump -- <patch|minor|major|X.Y.Z>');
    process.exitCode = 1;
    return;
  }
  await bumpVersion({ bump });
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

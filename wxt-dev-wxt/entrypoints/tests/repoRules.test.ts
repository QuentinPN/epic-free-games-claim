// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import config from '@/wxt.config.ts';
import { withOptionalHostAccess } from '@/entrypoints/utils/optionalAccess.ts';
import { RUNTIME_CONTENT_SCRIPT_MATCHES, RUNTIME_CONTENT_SCRIPTS } from '@/entrypoints/utils/runtimeContentScripts.ts';

// Repository rules, checked here rather than written as agent instructions
// instead. Each frozen list below changes only on purpose: a new entry is a
// decision (and, for hosts and permissions, a prompt every user sees).

const PROJECT_DIR = fileURLToPath(new URL('../..', import.meta.url));
const REPO_DIR = join(PROJECT_DIR, '..');
const ENTRYPOINTS_DIR = join(PROJECT_DIR, 'entrypoints');

// The only install-time hosts (those 2.6.1 shipped with): Chrome disables an
// extension on update until the user approves a new one.
const REQUIRED_HOSTS = [
  'https://store.steampowered.com/*',
  'https://store-site-backend-static-ipv4.ak.epicgames.com/*',
];
const PERMISSIONS = ['storage', 'tabs', 'scripting', 'alarms', 'declarativeNetRequestWithHostAccess'];
// A static content script's matches count as install-time host access too.
const STATIC_CONTENT_SCRIPT_MATCHES: Record<string, string[]> = {
  epic: ['https://store.epicgames.com/*', 'https://www.epicgames.com/store/*'],
  steam: ['https://store.steampowered.com/*'],
};
// Installed Firefox copies find updates through these; changing either strands them.
const GECKO_ID = 'free-game-claimer@quentinpn';
const FIREFOX_UPDATE_URL = 'https://github.com/QuentinPN/epic-free-games-claim/releases/latest/download/updates.json';
// wxt.config.ts imports these outside Vite: no `@/` alias, no runtime package import.
const CONFIG_LOADED_MODULES = ['entrypoints/utils/optionalAccess.ts', 'entrypoints/utils/runtimeContentScripts.ts'];

type Target = { browser: string; manifestVersion: 2 | 3 };
const TARGETS: Target[] = [
  { browser: 'chrome', manifestVersion: 3 },
  { browser: 'firefox', manifestVersion: 2 },
];

type ManifestConfig = {
  permissions?: string[];
  host_permissions?: string[];
  browser_specific_settings?: { gecko?: { id?: string; update_url?: string } };
};

async function manifestFor(target: Target): Promise<ManifestConfig> {
  const manifest = config.manifest;
  const env = { ...target, mode: 'production', command: 'build' } as Parameters<Extract<typeof manifest, (...args: never[]) => unknown>>[0];
  return (typeof manifest === 'function' ? await manifest(env) : manifest) as ManifestConfig;
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return ['node_modules', 'dist', '.wxt', '.output'].includes(entry.name) ? [] : walk(path);
    return [path];
  });
}

function projectPath(path: string): string {
  return relative(PROJECT_DIR, path).split(sep).join('/');
}

const isTestCode = (path: string) => /\.(test|spec)\.tsx?$/.test(path) || path.startsWith('entrypoints/tests/');

// Production sources, by project-relative path.
const SOURCES: Record<string, string> = Object.fromEntries(
  walk(ENTRYPOINTS_DIR)
    .map((path) => [projectPath(path), path] as const)
    .filter(([rel]) => /\.tsx?$/.test(rel) && !isTestCode(rel))
    .map(([rel, path]) => [rel, readFileSync(path, 'utf-8')]),
);

// Drops comments (a `//` after a colon, as in a URL, is kept), so a rule
// applies to code and strings only.
function code(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/(^|[^:\\])\/\/.*$/, '$1'))
    .join('\n');
}

function violations(check: (file: string, source: string) => string[]): string[] {
  return Object.entries(SOURCES).flatMap(([file, source]) => check(file, code(source)).map((what) => `${file}: ${what}`));
}

describe('manifest', () => {
  // After the build hook has moved every optional and runtime origin out.
  it.each(TARGETS)('requires only the original hosts on $browser', async (target) => {
    const generated = [...((await manifestFor(target)).host_permissions ?? []), ...RUNTIME_CONTENT_SCRIPT_MATCHES];

    const shipped = withOptionalHostAccess({ host_permissions: generated }, target.manifestVersion, RUNTIME_CONTENT_SCRIPT_MATCHES);

    expect(shipped.host_permissions).toEqual(REQUIRED_HOSTS);
  });

  it.each(TARGETS)('asks for no new permission on $browser', async (target) => {
    expect((await manifestFor(target)).permissions).toEqual(PERMISSIONS);
  });

  it.each(TARGETS)('keeps the Firefox add-on id on $browser', async (target) => {
    expect((await manifestFor(target)).browser_specific_settings?.gecko?.id).toBe(GECKO_ID);
  });

  it('points Firefox builds at the releases update manifest', async () => {
    const firefox = await manifestFor({ browser: 'firefox', manifestVersion: 2 });
    expect(firefox.browser_specific_settings?.gecko?.update_url).toBe(FIREFOX_UPDATE_URL);
  });

  it('signs releases under the same add-on id', () => {
    const workflow = readFileSync(join(REPO_DIR, '.github/workflows/release.yml'), 'utf-8');
    expect(workflow).toMatch(new RegExp(`ADDON_ID:\\s*${GECKO_ID.replace(/\./g, '\\.')}\\s*$`, 'm'));
  });
});

describe('content scripts', () => {
  const scripts = Object.entries(SOURCES)
    .map(([file, source]) => ({ name: /^entrypoints\/([^/]+)\.content(?:\.tsx?|\/index\.tsx?)$/.exec(file)?.[1], source: code(source) }))
    .filter((script): script is { name: string; source: string } => script.name !== undefined);

  // Static matches would be install-time hosts; a runtime script takes its
  // options from RUNTIME_CONTENT_SCRIPTS so the background registers the same.
  it('match only the original static hosts, or register at runtime under their own id', () => {
    const wrong = scripts.flatMap(({ name, source }) => {
      const runtimeId = /runtimeContentScriptOptions\(\s*['"](\w+)['"]\s*\)/.exec(source)?.[1];
      if (runtimeId !== undefined) {
        if (runtimeId !== name) return [`${name} takes ${runtimeId}'s runtime options`];
        if (!/defineContentScript\(\{[\s\S]*\bregistration\b/.test(source)) return [`${name} drops registration: "runtime"`];
        return [];
      }
      const matches = [.../matches:\s*\[([^\]]*)\]/.exec(source)?.[1].matchAll(/['"]([^'"]+)['"]/g) ?? []].map((match) => match[1]);
      return JSON.stringify(matches) === JSON.stringify(STATIC_CONTENT_SCRIPT_MATCHES[name]) ? [] : [`${name} matches ${matches.join(', ')} statically`];
    });
    expect(wrong).toEqual([]);
  });

  it('exist for every runtime registration', () => {
    const names = scripts.map((script) => script.name);
    expect(Object.keys(RUNTIME_CONTENT_SCRIPTS).filter((id) => !names.includes(id))).toEqual([]);
  });
});

describe('imports', () => {
  const IMPORT = /(?:import|export)\s+(type\s+)?(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/g;

  // A stylesheet next to its page is imported relatively.
  it('use the @/ alias rather than relative paths', () => {
    const wrong = violations((file, source) => CONFIG_LOADED_MODULES.includes(file) ? [] :
      [...source.matchAll(IMPORT)].map((match) => match[2]).filter((path) => path.startsWith('.') && !path.endsWith('.css')));
    expect(wrong).toEqual([]);
  });

  it('keep the modules wxt.config.ts loads free of the alias and of runtime packages', () => {
    const wrong = CONFIG_LOADED_MODULES.flatMap((file) =>
      [...code(SOURCES[file]).matchAll(IMPORT)]
        .filter((match) => match[1] === undefined && !match[2].startsWith('./'))
        .map((match) => `${file}: ${match[2]}`));
    expect(wrong).toEqual([]);
  });

  it('reach extension APIs through browser, never the chrome global', () => {
    expect(violations((_, source) => source.match(/(?<![\w$'"`/-])chrome\s*[.[]/g) ?? [])).toEqual([]);
  });
});

describe('popup', () => {
  // Icons are SVGs in components/Icon.tsx, drawn in the text colour. The →
  // in "Prime Gaming → GOG" is typography, so arrows are allowed.
  const ICON_GLYPH = /[\u00D7\u25A0-\u25FF\u2600-\u27BF\uFE0F]|\p{Extended_Pictographic}/gu;
  const isPopupFile = (file: string) => file.startsWith('entrypoints/components/') || file.startsWith('entrypoints/popup/');

  it('draws no emoji or glyph icons in components', () => {
    const popupStyles = walk(join(ENTRYPOINTS_DIR, 'popup'))
      .filter((path) => path.endsWith('.css'))
      .map((path) => [projectPath(path), readFileSync(path, 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '')] as const);
    const wrong = [
      ...violations((file, source) => isPopupFile(file) ? source.match(ICON_GLYPH) ?? [] : []),
      ...popupStyles.flatMap(([file, css]) => (css.match(ICON_GLYPH) ?? []).map((glyph) => `${file}: ${glyph}`)),
    ];
    expect(wrong).toEqual([]);
  });

  it('gets no glyph icons from the message catalogs', () => {
    const localesDir = join(PROJECT_DIR, 'public/_locales');
    const wrong = readdirSync(localesDir).flatMap((locale) => {
      const catalog = JSON.parse(readFileSync(join(localesDir, locale, 'messages.json'), 'utf-8')) as Record<string, { message: string }>;
      return Object.entries(catalog).filter(([, entry]) => entry.message.match(ICON_GLYPH)).map(([key]) => `${locale}: ${key}`);
    });
    expect(wrong).toEqual([]);
  });
});

describe('claim history', () => {
  const OWNER = 'entrypoints/utils/claimHistory.ts';
  const withoutImports = (source: string) => source.replace(/import\s*\{[^}]*\}\s*from\s*['"][^'"]+['"];?/g, '');

  // Writes are serialized in recordClaimHistory, which only the background
  // runs; content scripts and the popup send a message (noteClaimHistory).
  it('is recorded only by the background', () => {
    const wrong = violations((file, source) =>
      file === OWNER || file === 'entrypoints/background.ts' ? [] : withoutImports(source).match(/\brecordClaimHistory\b/g) ?? []);
    expect(wrong).toEqual([]);
  });

  it('is only read through its key outside its module', () => {
    const wrong = violations((file, source) => {
      if (file === OWNER) return [];
      const rest = withoutImports(source).replace(/\b(?:useStorageValue|getStorageItem)\s*(?:<[^>]*>)?\(\s*CLAIM_HISTORY_KEY\s*\)/g, '');
      return rest.match(/\bCLAIM_HISTORY_KEY\b/g) ?? [];
    });
    expect(wrong).toEqual([]);
  });

  it('is never addressed by its raw storage key', () => {
    const wrong = violations((file, source) => {
      if (file === OWNER) return [];
      // The background's message action carries the same name.
      const rest = source.replace(/\baction\s*===\s*(['"`])claimHistory\1/g, '');
      return rest.match(/(['"`])(?:local:)?claimHistory\1/g) ?? [];
    });
    expect(wrong).toEqual([]);
  });
});

describe('network', () => {
  // Background store requests go through background.fetchStore (fetchWithRetry).
  // steamReviews.ts predates the rule and still calls fetch directly.
  const RAW_FETCH_ALLOWED = ['entrypoints/utils/network.ts', 'entrypoints/utils/steamReviews.ts'];

  it('sends background store requests through fetchWithRetry', () => {
    const wrong = violations((file, source) =>
      (file === 'entrypoints/background.ts' || file.startsWith('entrypoints/utils/')) && !RAW_FETCH_ALLOWED.includes(file)
        ? source.match(/(?<![\w.$])fetch\s*\(/g) ?? []
        : []);
    expect(wrong).toEqual([]);
  });
});

describe('repository layout', () => {
  const OTHER_LOCKFILES = ['pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb', 'npm-shrinkwrap.json'];

  it('has npm as its only package manager', () => {
    const dirs = [REPO_DIR, PROJECT_DIR, join(REPO_DIR, 'store-assets')];
    const found = dirs.flatMap((dir) => OTHER_LOCKFILES.filter((name) => existsSync(join(dir, name))).map((name) => projectPath(join(dir, name))));
    expect(found).toEqual([]);
    expect(existsSync(join(PROJECT_DIR, 'package-lock.json'))).toBe(true);
  });

  // vitest.config.ts runs entrypoints/**/*.{test,spec}.ts only: a test file
  // anywhere else, or a .tsx one, would never run.
  it('keeps every test file where npm test runs it', () => {
    const stray = walk(PROJECT_DIR)
      .map(projectPath)
      .filter((file) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) && !/^entrypoints\/.+\.(test|spec)\.ts$/.test(file));
    expect(stray).toEqual([]);
  });
});

describe('type check', () => {
  // Message keys are typed from WXT's generated files: a new locale key made
  // `tsc` fail until someone thought to run `wxt prepare` (seen in 5 of 9 eval runs).
  it('regenerates WXT types before tsc', () => {
    const pkg = JSON.parse(readFileSync(join(PROJECT_DIR, 'package.json'), 'utf8'));
    expect(pkg.scripts.compile).toMatch(/^wxt prepare && tsc\b/);
  });
});

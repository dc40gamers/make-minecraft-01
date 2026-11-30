// make.fun's browser game library for Node 22: one file, standard library only, erasable TypeScript,
// so `node main.ts` runs it as-is with no install and no build. Copy it to vendor/makefun-game.ts.
//
//   import { buildDossier } from './vendor/makefun-game.ts';
//   writeFileSync('/output/dossier.json', buildDossier('/output', {
//     text_max_bytes: 163840,
//     screenshots: { max: 4, max_bytes: 262144 },
//     game_max_files: 993,
//     game_max_bytes: 50331648,
//   }));
//
// The scorer runs this same library, byte for byte, on the handed-in directory and requires the
// entry's dossier.json to equal what it writes. So everything here is deterministic: paths are
// compared by code unit (never the locale), keys are sorted, and the same directory always yields
// the same bytes.
//
// What it exposes:
//   readGameTree(dir, caps)   every file and directory under game/ with its bytes and class, plus the totals
//   classifyGamePath(path)    'source', 'vendored' or 'asset' by the bounty's source rule
//   htmlFacts(html)           a page's script/link/resource tags and import maps, in document order
//   importMapOf(facts)        the page's import map, parsed
//   isRelativeRef(ref)        a reference with no scheme, no leading // and no leading /
//   isRelativeSpecifier(s)    a JavaScript module specifier starting ./ or ../
//   resolveGamePath(ref, from) the game/ path a relative reference names, or null
//   importMapMatch(map, name, from) / mappedSpecifier(map, name, from)  what an import map says
//   sourceImports(text)       a module's static import and export-from specifiers, in order
//   importOrder(sources, facts) the source modules in the order the page loads them
//   canonicalJson(value)      JSON with sorted keys and no whitespace
//   buildDossier(dir, caps)   the dossier (makefun/dossier/v1) of an entry directory
//
// buildDossier's text is a "## Game" block (counts and totals) and then the sources: index.html
// first, then the source modules in page-load order, then every other source file by name, each
// under a header and inside a fence. The text is cut at caps.text_max_bytes without splitting a
// character or a line. Its images are screenshots/'s PNG and JPEG files, sorted by name, the first
// by name the cover.
//
// Every refusal is a DossierError; one caused by a cap carries that cap's name in `limit`.

import { createHash } from 'node:crypto';
import { cpSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';

/** The dossier schema this writes (contracts/dossier.ts DOSSIER_SCHEMA). */
const DOSSIER_SCHEMA = 'makefun/dossier/v1';
/** The most bytes a dossier may hold (contracts/dossier.ts DOSSIER_MAX_BYTES): 4 MiB. */
const DOSSIER_MAX_BYTES = 4 * 1024 * 1024;
/** The most images a dossier may hold (contracts/dossier.ts DOSSIER_MAX_IMAGES). */
const DOSSIER_MAX_IMAGES = 8;
/** The page a game must have at the root of its folder. */
const INDEX_HTML = 'index.html';
/** The most bytes index.html may be. */
const INDEX_HTML_MAX_BYTES = 1024 * 1024;
/** The longest game-relative path allowed, in UTF-8 bytes: the platform's 1024-byte path less 'game/'. */
const GAME_PATH_MAX_BYTES = 1000;
/** Every extension that makes a file source instead of an asset. */
const SOURCE_EXTENSIONS = ['html', 'js', 'mjs', 'css', 'glsl', 'vert', 'frag', 'wgsl', 'json'] as const;

/** A minified build is vendored whatever folder it sits in. */
const GENERATED_NAME = /\.min\.(?:js|mjs|css)$/i;
/** A file whose extension is one of SOURCE_EXTENSIONS, matched without regard to case. */
const SOURCE_NAME = new RegExp(`\\.(?:${SOURCE_EXTENSIONS.join('|')})$`, 'i');
/** The files the import walk follows. */
const MODULE_NAME = /\.(?:js|mjs)$/i;
/** How many vendored files the Game block names before it just counts the rest. */
const VENDORED_LISTED = 24;
/** The elements whose src is a file the page loads. */
const RESOURCE_TAGS = ['img', 'source', 'video', 'audio', 'iframe'];

/** What a file under game/ is: source text the dossier shows, or something it only counts. */
type GameFileClass = 'source' | 'vendored' | 'asset';

/** The cap a refusal names, or null when the input itself is at fault. */
type DossierLimit =
  | 'text_max_bytes'
  | 'screenshots.max'
  | 'screenshots.max_bytes'
  | 'game_max_files'
  | 'game_max_bytes'
  | 'game_path_max_bytes';

/** The one error this library throws: bad input, or input past a cap. */
class DossierError extends Error {
  /** Which cap refused the input, when a cap did. */
  readonly limit: DossierLimit | null;

  constructor(message: string, limit: DossierLimit | null = null) {
    super(message);
    this.name = 'DossierError';
    this.limit = limit;
  }
}

/** The caps readGameTree enforces; each absent one is no limit. */
interface GameCaps {
  /** Files and directories under game/, summed, as the platform counts entries. */
  game_max_files?: number;
  /** The files' sizes, summed. */
  game_max_bytes?: number;
  /** Each path's length in UTF-8 bytes, relative to game/. */
  game_path_max_bytes?: number;
}

/** One file under game/. */
interface GameFile {
  /** POSIX path relative to game/, like `src/main.js`. */
  path: string;
  /** Its size in bytes. */
  bytes: number;
  cls: GameFileClass;
}

/** The whole game/ tree, walked once. */
interface GameTree {
  /** The files, in code-unit path order. */
  files: GameFile[];
  /** The directories, in code-unit order; game/ itself is '' and not listed. */
  directories: string[];
  /** Files and directories together: the platform's count. */
  count: number;
  /** Every file's size, summed. */
  totalBytes: number;
}

/** What buildDossier is held to. A whole gate.json may be passed; only these keys are read. */
interface DossierCaps {
  /** The most UTF-8 bytes the dossier's text may hold. */
  text_max_bytes: number;
  /** The most screenshots, and the most bytes each may be. */
  screenshots?: { max: number; max_bytes: number };
  game_max_files?: number;
  game_max_bytes?: number;
  game_path_max_bytes?: number;
}

/** One <script> of a page. */
interface HtmlScript {
  /** Its src, or null for an inline script. */
  src: string | null;
  /** Its type, lowercased and trimmed ('' when absent). */
  type: string;
  /** An inline script's text; '' for one with a src. */
  text: string;
}

/** One <link href>. */
interface HtmlLink {
  href: string;
  /** Its rel, lowercased and trimmed. */
  rel: string;
}

/** One <img|source|video|audio|iframe src>. */
interface HtmlResource {
  tag: string;
  src: string;
}

/** One <script type="importmap">. */
interface HtmlImportMap {
  /** Its JSON, once parsed. */
  value: unknown;
  /** Why its body is not JSON, or null. */
  error: string | null;
}

/** What a page's markup says it loads. */
interface HtmlFacts {
  scripts: HtmlScript[];
  links: HtmlLink[];
  resources: HtmlResource[];
  importMaps: HtmlImportMap[];
}

/** A parsed import map: specifier to reference, a null value blocking the specifier. */
interface ImportMap {
  imports: Record<string, string | null>;
  scopes: Record<string, Record<string, string | null>>;
}

/** The page's import map, or why there is none it can use. */
interface ImportMapRead {
  map: ImportMap | null;
  error: string | null;
}

/** What an import map says for a specifier. */
interface ImportMapMatch {
  found: boolean;
  value: string | null;
}

/** A source file: its path under game/ and its bytes. */
interface GameSource {
  path: string;
  bytes: Uint8Array;
}

/* ------------------------------------------------------------------ text and bytes */

const UTF8 = new TextDecoder('utf-8');
const SPACE = /\s/;
const IDENT_START = /[A-Za-z_$]/;
const IDENT_PART = /[A-Za-z0-9_$]/;
/** Characters after which a `/` opens a regular expression rather than dividing. */
const REGEX_STARTS_HERE = new Set(['', '(', '[', '{', ',', ';', ':', '=', '!', '&', '|', '?', '+', '-', '*', '%', '^', '~', '<', '>']);

/** Path order on every machine: UTF-16 code units, never the locale's collation. */
const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const bytesOf = (s: string): number => Buffer.byteLength(s, 'utf8');

const sha256Of = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

const decodeText = (bytes: Uint8Array): string => UTF8.decode(bytes);

/** A file's lines: 0 when empty, else one per newline plus one for an unterminated last line. */
function lineCount(bytes: Uint8Array): number {
  if (bytes.length === 0) return 0;
  let newlines = 0;
  for (const byte of bytes) if (byte === 0x0a) newlines += 1;
  return bytes[bytes.length - 1] === 0x0a ? newlines : newlines + 1;
}

/** A fence one backtick longer than any run inside the text, three at least. */
function fenceFor(text: string): string {
  let longest = 0;
  for (const run of text.match(/`+/g) ?? []) longest = Math.max(longest, run.length);
  return '`'.repeat(Math.max(3, longest + 1));
}

/** The fence's language tag for a source path. */
function languageOf(path: string): string {
  const extension = /\.([A-Za-z0-9]+)$/.exec(path)?.[1]?.toLowerCase() ?? '';
  switch (extension) {
    case 'js':
    case 'mjs':
      return 'js';
    case 'glsl':
    case 'vert':
    case 'frag':
      return 'glsl';
    case 'wgsl':
    case 'html':
    case 'css':
    case 'json':
      return extension;
    default:
      return 'text';
  }
}

/* ------------------------------------------------------------------ the game tree */

/** One of the caller's game caps, checked: a whole number at least `least`. */
function wholeNumber(value: unknown, where: string, least: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < least) {
    throw new TypeError(`${where} must be a whole number, not ${String(value)}`);
  }
  return value;
}

/** The caller's caps as numbers, each missing one standing for no limit. */
function gameLimits(caps: GameCaps, who: string): Required<GameCaps> {
  const limits = {
    game_max_files: Infinity,
    game_max_bytes: Infinity,
    game_path_max_bytes: GAME_PATH_MAX_BYTES,
  };
  for (const key of ['game_max_files', 'game_max_bytes', 'game_path_max_bytes'] as const) {
    if (caps[key] !== undefined) limits[key] = wholeNumber(caps[key], `${who}: caps.${key}`, 0);
  }
  return limits;
}

/**
 * What a path under game/ is. Anything under a directory named vendor, and any *.min.js, *.min.mjs
 * or *.min.css build, is vendored; a source extension outside those is source; the rest is an
 * asset the dossier counts but never shows.
 */
function classifyGamePath(path: string): GameFileClass {
  const segments = path.split('/');
  const base = segments[segments.length - 1] ?? '';
  if (segments.slice(0, -1).includes('vendor') || GENERATED_NAME.test(base)) return 'vendored';
  return SOURCE_NAME.test(base) ? 'source' : 'asset';
}

/** Whether classifyGamePath calls this path source. */
function isSourcePath(path: string): boolean {
  return classifyGamePath(path) === 'source';
}

/**
 * Walk game/ once, counting files and directories and summing the files' sizes. Symbolic links,
 * sockets and every other special file are refused. Nothing is read but the listings.
 */
function readGameTree(gameDir: string, caps: GameCaps = {}): GameTree {
  const limits = gameLimits(caps, 'readGameTree');
  let root;
  try {
    root = lstatSync(gameDir);
  } catch {
    throw new DossierError('game/: no such directory: a game is a directory of static files, its index.html at its root');
  }
  if (!root.isDirectory()) throw new DossierError('game/: not a directory (a game is a directory of static files)');

  const files: GameFile[] = [];
  const directories: string[] = [];
  const pending: string[] = [''];
  let count = 0;
  let totalBytes = 0;

  while (pending.length > 0) {
    const rel = pending.pop() as string;
    const shown = rel === '' ? 'game/' : `game/${rel}/`;
    let entries;
    try {
      entries = readdirSync(rel === '' ? gameDir : join(gameDir, rel), { withFileTypes: true });
    } catch (err) {
      throw new DossierError(`${shown}: cannot be read (${(err as Error).message})`);
    }
    for (const entry of entries) {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      const pathBytes = bytesOf(path);
      if (pathBytes > limits.game_path_max_bytes) {
        throw new DossierError(
          `game/${path}: a path of ${pathBytes} bytes, over the ${limits.game_path_max_bytes} allowed (game_path_max_bytes)`,
          'game_path_max_bytes',
        );
      }
      let stats;
      try {
        stats = lstatSync(join(gameDir, path));
      } catch {
        throw new DossierError(`game/${path}: cannot be read`);
      }
      count += 1;
      if (count > limits.game_max_files) {
        throw new DossierError(
          `game/: holds more than the ${limits.game_max_files} files and directories allowed (game_max_files)`,
          'game_max_files',
        );
      }
      if (stats.isDirectory()) {
        directories.push(path);
        pending.push(path);
      } else if (stats.isFile()) {
        totalBytes += stats.size;
        if (totalBytes > limits.game_max_bytes) {
          throw new DossierError(
            `game/: its files come to more than the ${limits.game_max_bytes} bytes allowed (game_max_bytes)`,
            'game_max_bytes',
          );
        }
        files.push({ path, bytes: stats.size, cls: classifyGamePath(path) });
      } else {
        throw new DossierError(`game/${path}: a symbolic link or special file (game/ holds plain files and directories only)`);
      }
    }
  }

  files.sort((a, b) => byCodeUnit(a.path, b.path));
  directories.sort(byCodeUnit);
  return { files, directories, count, totalBytes };
}

/** index.html's bytes, read through the tree so a missing or oversized page is refused once. */
function readIndexHtml(gameDir: string, tree: GameTree): Uint8Array {
  const page = tree.files.find((file) => file.path === INDEX_HTML);
  if (page === undefined) {
    if (tree.directories.includes(INDEX_HTML)) {
      throw new DossierError('buildDossier: game/index.html: a directory, not the page');
    }
    throw new DossierError('buildDossier: game/index.html: no such file: a game is a directory of static files, its index.html at its root');
  }
  if (page.bytes > INDEX_HTML_MAX_BYTES) {
    throw new DossierError(`buildDossier: game/index.html: ${page.bytes} bytes, over the ${INDEX_HTML_MAX_BYTES} a page may be`);
  }
  try {
    return new Uint8Array(readFileSync(join(gameDir, INDEX_HTML)));
  } catch (err) {
    throw new DossierError(`buildDossier: game/index.html: cannot be read (${(err as Error).message})`);
  }
}

/* ------------------------------------------------------------------ the page */

/** The index of the '>' closing a tag whose attributes start at `from`, quotes respected; -1 when none. */
function tagEnd(html: string, from: number): number {
  let quote = '';
  for (let i = from; i < html.length; i += 1) {
    const ch = html[i] as string;
    if (quote !== '') {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

/** A tag body's attributes: names lowercased, values unquoted, a valueless attribute ''. */
function attributesOf(body: string): Map<string, string> {
  const attributes = new Map<string, string>();
  let i = 0;
  while (i < body.length) {
    while (i < body.length && (SPACE.test(body[i] as string) || body[i] === '/')) i += 1;
    if (i >= body.length) break;
    const nameStart = i;
    while (i < body.length) {
      const ch = body[i] as string;
      if (SPACE.test(ch) || ch === '=' || ch === '/' || ch === '>') break;
      i += 1;
    }
    const name = body.slice(nameStart, i).toLowerCase();
    while (i < body.length && SPACE.test(body[i] as string)) i += 1;
    let value = '';
    if (body[i] === '=') {
      i += 1;
      while (i < body.length && SPACE.test(body[i] as string)) i += 1;
      const opener = body[i];
      if (opener === '"' || opener === "'") {
        const closer = body.indexOf(opener, i + 1);
        value = body.slice(i + 1, closer < 0 ? body.length : closer);
        i = closer < 0 ? body.length : closer + 1;
      } else {
        const valueStart = i;
        while (i < body.length && !SPACE.test(body[i] as string) && body[i] !== '>') i += 1;
        value = body.slice(valueStart, i);
      }
    }
    if (name !== '') attributes.set(name, value);
  }
  return attributes;
}

/** One tag opened at `<`: its lowercased name, its attributes and the index just past its '>'. */
interface ScannedTag {
  name: string;
  attrs: Map<string, string>;
  end: number;
}

function scanTag(html: string, at: number): ScannedTag | null {
  let i = at + 1;
  const nameStart = i;
  while (i < html.length && /[A-Za-z0-9]/.test(html[i] as string)) i += 1;
  if (i === nameStart) return null;
  const name = html.slice(nameStart, i).toLowerCase();
  const close = tagEnd(html, i);
  if (close < 0) return null;
  return { name, attrs: attributesOf(html.slice(i, close)), end: close + 1 };
}

/** Where `</name` starts at or after `from`, ASCII case-insensitively; -1 when it is not there. */
function closingIndex(html: string, from: number, name: string): number {
  const re = new RegExp(`</${name}`, 'gi');
  re.lastIndex = from;
  const found = re.exec(html);
  return found === null ? -1 : found.index;
}

/**
 * Every <script>, <link href>, <img|source|video|audio|iframe src> and <script type="importmap">
 * of a page, in document order. A tag scan, not an HTML parser: it knows these tags and skips
 * comments and the doctype.
 */
function htmlFacts(html: string): HtmlFacts {
  const scripts: HtmlScript[] = [];
  const links: HtmlLink[] = [];
  const resources: HtmlResource[] = [];
  const importMaps: HtmlImportMap[] = [];
  let cursor = 0;

  while (cursor < html.length) {
    const at = html.indexOf('<', cursor);
    if (at < 0) break;
    if (html.startsWith('<!--', at)) {
      const close = html.indexOf('-->', at + 4);
      cursor = close < 0 ? html.length : close + 3;
      continue;
    }
    if (html[at + 1] === '!') {
      const close = html.indexOf('>', at + 2);
      cursor = close < 0 ? html.length : close + 1;
      continue;
    }

    const tag = scanTag(html, at);
    if (tag === null) {
      cursor = at + 1;
      continue;
    }

    if (tag.name === 'script') {
      const type = (tag.attrs.get('type') ?? '').trim().toLowerCase();
      const src = tag.attrs.has('src') ? (tag.attrs.get('src') as string) : null;
      const close = closingIndex(html, tag.end, 'script');
      const body = close < 0 ? html.slice(tag.end) : html.slice(tag.end, close);
      cursor = close < 0 ? html.length : close + '</script'.length;
      if (type === 'importmap') {
        let value: unknown = null;
        let error: string | null = null;
        try {
          value = JSON.parse(body);
        } catch (err) {
          error = (err as Error).message;
        }
        importMaps.push({ value, error });
      } else {
        scripts.push({ src, type, text: src === null ? body : '' });
      }
      continue;
    }

    if (tag.name === 'link') {
      const href = tag.attrs.get('href');
      if (href !== undefined) links.push({ href, rel: (tag.attrs.get('rel') ?? '').trim().toLowerCase() });
      cursor = tag.end;
      continue;
    }

    if (RESOURCE_TAGS.includes(tag.name)) {
      const src = tag.attrs.get('src');
      if (src !== undefined) resources.push({ tag: tag.name, src });
    }
    cursor = tag.end;
  }

  return { scripts, links, resources, importMaps };
}

/** Whether a value is a plain object (not null, not an array). */
const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Set an own property even for a "__proto__" key, without touching the prototype. */
function setOwn<T>(target: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
}

/** One import map's "imports" block, every value a string or null; throws a message on a bad shape. */
function readSpecifierMap(raw: unknown, where: string): Record<string, string | null> {
  if (!isPlainObject(raw)) throw new Error(`${where} is not an object`);
  const out: Record<string, string | null> = {};
  for (const [specifier, value] of Object.entries(raw)) {
    if (value !== null && typeof value !== 'string') throw new Error(`${where} maps ${JSON.stringify(specifier)} to no string`);
    setOwn(out, specifier, value);
  }
  return out;
}

/**
 * The page's import map: none at all (map and error both null), its one map, or why the one it has
 * cannot be used. A null value is kept, because it blocks the specifier it names.
 */
function importMapOf(facts: HtmlFacts): ImportMapRead {
  if (facts.importMaps.length === 0) return { map: null, error: null };
  if (facts.importMaps.length > 1) {
    return { map: null, error: `index.html holds ${facts.importMaps.length} import maps: a page holds one at most` };
  }
  const only = facts.importMaps[0] as HtmlImportMap;
  if (only.error !== null) return { map: null, error: `index.html's import map is not JSON (${only.error})` };
  if (!isPlainObject(only.value)) return { map: null, error: "index.html's import map is not a JSON object" };

  let imports: Record<string, string | null>;
  let scopes: Record<string, Record<string, string | null>> = {};
  try {
    imports = readSpecifierMap(only.value.imports ?? {}, "index.html's import map holds an \"imports\" that");
    const rawScopes = only.value.scopes;
    if (rawScopes !== undefined) {
      if (!isPlainObject(rawScopes)) throw new Error("index.html's import map holds a \"scopes\" that is not an object");
      for (const [scope, entries] of Object.entries(rawScopes)) {
        scopes = { ...scopes };
        setOwn(scopes, scope, readSpecifierMap(entries, 'index.html'));
      }
    }
  } catch (err) {
    return { map: null, error: (err as Error).message };
  }
  return { map: { imports, scopes }, error: null };
}

/** A URI's leading `scheme:`. */
const URI_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;

/** Whether a reference is relative: non-empty, no scheme, no leading //, no leading /. */
function isRelativeRef(ref: string): boolean {
  return ref.length > 0 && !URI_SCHEME.test(ref) && !ref.startsWith('//') && !ref.startsWith('/');
}

/** Whether a specifier is relative in JavaScript's sense: ./ or ../ in front. */
function isRelativeSpecifier(specifier: string): boolean {
  return specifier === '.' || specifier === '..' || specifier.startsWith('./') || specifier.startsWith('../');
}

/** The game/ path a relative reference names from `from`, or null when it names nothing inside game/. */
function resolveGamePath(ref: string, from: string): string | null {
  if (!isRelativeRef(ref)) return null;
  const cut = ref.search(/[?#]/);
  const raw = cut < 0 ? ref : ref.slice(0, cut);
  if (raw === '') return null;
  const parts = from.split('/').slice(0, -1);
  for (const segment of raw.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.length === 0 ? null : parts.join('/');
}

/** One map's entry for a specifier: an exact key, else the longest key ending in / that prefixes it. */
function mapEntry(entries: Record<string, string | null>, specifier: string): ImportMapMatch {
  if (Object.hasOwn(entries, specifier)) return { found: true, value: entries[specifier] as string | null };
  let prefix: string | null = null;
  for (const key of Object.keys(entries)) {
    if (key.endsWith('/') && specifier.startsWith(key) && (prefix === null || key.length > prefix.length)) prefix = key;
  }
  if (prefix === null) return { found: false, value: null };
  const base = entries[prefix];
  return base === null || base === undefined
    ? { found: true, value: null }
    : { found: true, value: `${base}${specifier.slice(prefix.length)}` };
}

/** The game/ path a scope key names, or null when it names none. */
function scopePath(scope: string): string | null {
  const cut = scope.search(/[?#]/);
  const raw = cut < 0 ? scope : scope.slice(0, cut);
  if (raw === '.' || raw === './') return '';
  return resolveGamePath(scope, INDEX_HTML);
}

/** What the page's import map says for a specifier imported from `from`. */
function importMapMatch(map: ImportMap | null, specifier: string, from: string = INDEX_HTML): ImportMapMatch {
  if (map === null) return { found: false, value: null };
  let best: { prefix: string; entries: Record<string, string | null> } | null = null;
  for (const [scope, entries] of Object.entries(map.scopes)) {
    const prefix = scopePath(scope);
    if (prefix === null || !from.startsWith(prefix)) continue;
    if (best === null || prefix.length > best.prefix.length) best = { prefix, entries };
  }
  if (best !== null) {
    const scoped = mapEntry(best.entries, specifier);
    if (scoped.found) return scoped;
  }
  return mapEntry(map.imports, specifier);
}

/** The value the import map gives a bare specifier, or null when none maps it or one blocks it. */
function mappedSpecifier(map: ImportMap | null, specifier: string, from: string = INDEX_HTML): string | null {
  const match = importMapMatch(map, specifier, from);
  return match.found ? match.value : null;
}

/** The game/ path a specifier names, relative to the importer or through the map; null when neither. */
function resolveSpecifier(specifier: string, from: string, map: ImportMap | null): string | null {
  if (isRelativeSpecifier(specifier)) return resolveGamePath(specifier, from);
  const match = importMapMatch(map, specifier, from);
  if (!match.found || match.value === null || !isRelativeRef(match.value)) return null;
  return resolveGamePath(match.value, INDEX_HTML);
}

/* ------------------------------------------------------------------ static imports */

/** A lexer token of a module, reduced to what the import scan needs. */
interface Token {
  kind: 'word' | 'string' | 'punctuation' | 'literal';
  value: string;
}

/** Read a quoted string at `at`; the value and the index past it, or null when it runs off the line. */
function readQuoted(source: string, at: number): { value: string; end: number } | null {
  const quote = source[at] as string;
  let i = at + 1;
  let value = '';
  while (i < source.length) {
    const ch = source[i] as string;
    if (ch === quote) return { value, end: i + 1 };
    if (ch === '\n') return null;
    if (ch === '\\') {
      const next = source[i + 1];
      if (next === undefined) return null;
      value += next === 'n' ? '\n' : next === 't' ? '\t' : next === 'r' ? '\r' : next;
      i += 2;
      continue;
    }
    value += ch;
    i += 1;
  }
  return null;
}

/** The index past the template literal opened at `at`. */
function skipTemplate(source: string, at: number): number {
  let i = at + 1;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    i += 1;
    if (ch === '`') return i;
  }
  return source.length;
}

/** The index past the regular expression opened at `at`. */
function skipRegex(source: string, at: number): number {
  let i = at + 1;
  let inClass = false;
  while (i < source.length) {
    const ch = source[i] as string;
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '[') inClass = true;
    else if (ch === ']') inClass = false;
    else if (ch === '/' && !inClass) return i + 1;
    else if (ch === '\n') return i;
    i += 1;
  }
  return source.length;
}

/**
 * Split a module into the tokens the import scan reads. Comments go, strings keep their text,
 * template literals and regular expressions become opaque literals, identifiers and punctuators
 * stay as they are.
 */
function tokenizeModule(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let previous = '';
  while (i < source.length) {
    const ch = source[i] as string;

    if (SPACE.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '/' && source[i + 1] === '/') {
      const newline = source.indexOf('\n', i);
      i = newline < 0 ? source.length : newline;
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      const close = source.indexOf('*/', i + 2);
      i = close < 0 ? source.length : close + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quoted = readQuoted(source, i);
      tokens.push({ kind: 'string', value: quoted === null ? '' : quoted.value });
      i = quoted === null ? source.length : quoted.end;
      previous = 'string';
      continue;
    }
    if (ch === '`') {
      i = skipTemplate(source, i);
      tokens.push({ kind: 'literal', value: 'template' });
      previous = 'template';
      continue;
    }
    if (ch === '/' && REGEX_STARTS_HERE.has(previous)) {
      i = skipRegex(source, i);
      tokens.push({ kind: 'literal', value: 'regex' });
      previous = 'regex';
      continue;
    }
    if (IDENT_START.test(ch)) {
      const start = i;
      while (i < source.length && IDENT_PART.test(source[i] as string)) i += 1;
      tokens.push({ kind: 'word', value: source.slice(start, i) });
      previous = 'word';
      continue;
    }
    if (/[0-9]/.test(ch)) {
      while (i < source.length && /[0-9A-Za-z._]/.test(source[i] as string)) i += 1;
      tokens.push({ kind: 'literal', value: 'number' });
      previous = 'number';
      continue;
    }
    tokens.push({ kind: 'punctuation', value: ch });
    previous = ch;
    i += 1;
  }
  return tokens;
}

/**
 * The specifier of the clause starting at `from`, or null when this is no static form: the first
 * string literal, `from 'x'` included; a '=' or ';' before it ends the search.
 */
function clauseSpecifier(tokens: Token[], from: number): string | null {
  for (let k = from; k < tokens.length; k += 1) {
    const token = tokens[k] as Token;
    if (token.kind === 'string') return token.value;
    if (token.kind === 'punctuation') {
      if (token.value === '=' || token.value === ';') return null;
      if (token.value === '{' || token.value === '}' || token.value === ',' || token.value === '*') continue;
      return null;
    }
    if (token.kind === 'word') {
      if (token.value === 'from') {
        const next = tokens[k + 1];
        return next !== undefined && next.kind === 'string' ? next.value : null;
      }
      if (token.value === 'as' || token.value === 'type') continue;
      continue;
    }
    return null;
  }
  return null;
}

/**
 * A module's static import and export-from specifiers, in source order. A lexical scan: strings,
 * template literals, regular expressions and comments are understood, so their words are never
 * read as imports. `import(...)` and `import.meta` are not static forms and are left alone.
 */
function sourceImports(source: string): string[] {
  const tokens = tokenizeModule(source);
  const specifiers: string[] = [];
  for (let k = 0; k < tokens.length; k += 1) {
    const token = tokens[k] as Token;
    if (token.kind !== 'word') continue;
    const next = tokens[k + 1];
    if (token.value === 'import') {
      if (next !== undefined && next.kind === 'punctuation' && (next.value === '(' || next.value === '.')) continue;
      const specifier = clauseSpecifier(tokens, k + 1);
      if (specifier !== null) specifiers.push(specifier);
    } else if (token.value === 'export') {
      if (next === undefined || next.kind !== 'punctuation' || (next.value !== '*' && next.value !== '{')) continue;
      const specifier = clauseSpecifier(tokens, k + 1);
      if (specifier !== null) specifiers.push(specifier);
    }
  }
  return specifiers;
}

/** The JavaScript MIME types that make a <script> a classic script. */
const CLASSIC_SCRIPT_TYPES = new Set([
  'application/ecmascript',
  'application/javascript',
  'application/x-ecmascript',
  'application/x-javascript',
  'text/ecmascript',
  'text/javascript',
  'text/javascript1.0',
  'text/javascript1.1',
  'text/javascript1.2',
  'text/javascript1.3',
  'text/javascript1.4',
  'text/javascript1.5',
  'text/jscript',
  'text/livescript',
  'text/x-ecmascript',
  'text/x-javascript',
]);

/** Whether a script's type (already lowercased) loads it as a classic script. */
function isClassicScript(type: string): boolean {
  return type === '' || CLASSIC_SCRIPT_TYPES.has(type.split(';')[0]!.trim());
}

/**
 * The source modules of a game in the order the page loads them: the page's scripts in document
 * order, each module followed depth first by its own static imports. A file reached once is never
 * listed twice; index.html is the page and is not in the result.
 */
function importOrder(sources: readonly GameSource[], facts: HtmlFacts): string[] {
  const byPath = new Map(sources.map((source) => [source.path, source]));
  const map = importMapOf(facts).map;
  const textOf = (path: string): string => {
    const file = byPath.get(path);
    return file === undefined ? '' : decodeText(file.bytes);
  };

  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (path: string, walk: boolean): void => {
    if (seen.has(path) || !MODULE_NAME.test(path) || !byPath.has(path)) return;
    seen.add(path);
    order.push(path);
    if (!walk) return;
    for (const specifier of sourceImports(textOf(path))) {
      const target = resolveSpecifier(specifier, path, map);
      if (target !== null) visit(target, true);
    }
  };

  for (const script of facts.scripts) {
    if (script.type !== 'module') {
      // A classic script loads its src where it stands and imports nothing statically.
      if (isClassicScript(script.type) && script.src !== null && isRelativeRef(script.src)) {
        const target = resolveGamePath(script.src, INDEX_HTML);
        if (target !== null) visit(target, false);
      }
      continue;
    }
    if (script.src !== null) {
      // A script's src is a URL reference, not a module specifier: it resolves against the page.
      const target = isRelativeRef(script.src)
        ? resolveGamePath(script.src, INDEX_HTML)
        : resolveSpecifier(script.src, INDEX_HTML, map);
      if (target !== null) visit(target, true);
    } else {
      for (const specifier of sourceImports(script.text)) {
        const target = resolveSpecifier(specifier, INDEX_HTML, map);
        if (target !== null) visit(target, true);
      }
    }
  }
  return order;
}

/* ------------------------------------------------------------------ canonical JSON */

/**
 * JSON with every object's keys in code-unit order and no whitespace: one spelling per value. Takes
 * null, booleans, finite numbers, strings, arrays and plain objects, and throws TypeError on
 * anything else (undefined, NaN, a function, a class instance).
 */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError(`canonicalJson: ${value} is not a finite number`);
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  if (typeof value === 'object') {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) throw new TypeError('canonicalJson: only plain objects and arrays');
    const object = value as Record<string, unknown>;
    const members = Object.keys(object)
      .sort(byCodeUnit)
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`);
    return `{${members.join(',')}}`;
  }
  throw new TypeError(`canonicalJson: a ${typeof value} has no JSON form`);
}

/* ------------------------------------------------------------------ the dossier */

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];
/** contracts/dossier.ts DossierImageName. */
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** Whether bytes begin with a magic number at `at`. */
function startsWithBytes(bytes: Uint8Array, magic: readonly number[], at = 0): boolean {
  if (bytes.length < at + magic.length) return false;
  return magic.every((byte, i) => bytes[at + i] === byte);
}

/** A path's extension, lowercased; '(none)' for a file without one. */
function extensionOf(path: string): string {
  const base = path.split('/').pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '(none)';
}

/** The "## Game" block: what game/ holds, by class, with the totals and no source text. */
function gameBlockLines(tree: GameTree): string[] {
  const byClass = (cls: GameFileClass): GameFile[] => tree.files.filter((file) => file.cls === cls);
  const byteSum = (list: readonly GameFile[]): number => list.reduce((sum, file) => sum + file.bytes, 0);
  const source = byClass('source');
  const vendored = byClass('vendored');
  const assets = byClass('asset');

  const lines = [
    '## Game',
    '',
    `Source files: ${source.length} (${byteSum(source)} bytes)`,
    `Vendored files: ${vendored.length} (${byteSum(vendored)} bytes)`,
  ];

  if (vendored.length > 0) {
    const named = vendored.slice(0, VENDORED_LISTED).map((file) => `game/${file.path} (${file.bytes} bytes)`);
    const rest = vendored.length > VENDORED_LISTED ? `, and ${vendored.length - VENDORED_LISTED} more` : '';
    lines.push(`  ${named.join(', ')}${rest}`);
  }

  const byExtension = new Map<string, { n: number; bytes: number }>();
  for (const asset of assets) {
    const extension = extensionOf(asset.path);
    const entry = byExtension.get(extension) ?? { n: 0, bytes: 0 };
    entry.n += 1;
    entry.bytes += asset.bytes;
    byExtension.set(extension, entry);
  }
  const assetText = [...byExtension]
    .sort((a, b) => byCodeUnit(a[0], b[0]))
    .map(([extension, entry]) => `${extension} ${entry.n} (${entry.bytes} bytes)`)
    .join(', ');
  lines.push(`Assets: ${assetText === '' ? 'none' : assetText}`);
  lines.push(`Totals: ${tree.count} files and directories (${tree.totalBytes} bytes)`);
  return lines;
}

/** A source as the dossier shows it. */
interface ShowableSource {
  /** Its raw bytes. */
  norm: Uint8Array;
  /** Its text, decoded. */
  text: string;
  /** Its fence, longer than any backtick run inside. */
  fence: string;
  /** The whole fenced block: opening fence, text, closing fence, one blank line. */
  block: string;
  blockBytes: number;
  /** Its line count. */
  lines: number;
}

/** What the text of a source that does not fit whole keeps: its first lines, in its fence, then a note. */
function sourceHead(
  heading: string,
  code: { norm: Uint8Array; text: string; fence: string },
  language: string,
  room: number,
  tail: (hidden: number) => string,
): string | null {
  const total = lineCount(code.norm);
  const lines = code.text.split('\n');
  const open = `${code.fence}${language}\n`;
  const close = `${code.fence}\n\n`;
  const note = (shown: number): string => `[${total - shown} of this file's ${total} lines not shown.]\n`;
  const fixed = bytesOf(heading) + bytesOf(open) + bytesOf(close);

  let keep = 0;
  let shownBytes = 0;
  let lineEnd = 0;
  for (let count = 1; count < total; count += 1) {
    shownBytes += bytesOf(lines[count - 1] as string) + 1;
    lineEnd = code.norm.indexOf(0x0a, lineEnd) + 1;
    if (fixed + shownBytes + bytesOf(note(count)) + bytesOf(tail(code.norm.length - lineEnd)) <= room) keep = count;
  }
  if (keep === 0) return null;

  let headEnd = 0;
  for (let count = 0; count < keep; count += 1) headEnd = code.norm.indexOf(0x0a, headEnd) + 1;
  const head = lines.slice(0, keep).map((line) => `${line}\n`).join('');
  return `${heading}${open}${head}${close}${note(keep)}${tail(code.norm.length - headEnd)}`;
}

/**
 * The dossier (makefun/dossier/v1) of an entry directory: game/'s sources and screenshots/'s PNG
 * and JPEG files, as canonical JSON bytes. Screenshots are sorted by name; the first is the cover.
 * Throws DossierError on a tree it cannot read, a missing index.html, screenshots no dossier can
 * hold, a text cap that cannot hold the Game block, or a dossier past DOSSIER_MAX_BYTES.
 */
function buildDossier(dir: string, caps: DossierCaps): Uint8Array {
  const max = caps.text_max_bytes;
  if (!Number.isSafeInteger(max) || max <= 0) {
    throw new DossierError(`buildDossier: caps.text_max_bytes must be a positive integer, not ${String(max)}`, 'text_max_bytes');
  }

  // Each image cap is the tighter of the caller's and the dossier's own.
  let imageLimit = { max: DOSSIER_MAX_IMAGES, whose: 'a dossier holds' };
  let imageBytes = { max: DOSSIER_MAX_BYTES, whose: 'a dossier holds' };
  if (caps.screenshots !== undefined) {
    const shots = caps.screenshots as { max?: unknown; max_bytes?: unknown } | null;
    if (typeof shots !== 'object' || shots === null) {
      throw new DossierError('buildDossier: caps.screenshots must be an object {max, max_bytes}');
    }
    for (const key of ['max', 'max_bytes'] as const) {
      const value = shots[key];
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
        throw new DossierError(
          `buildDossier: caps.screenshots.${key} must be a positive integer, not ${String(value)}`,
          `screenshots.${key}`,
        );
      }
    }
    const requestedMax = shots.max as number;
    const requestedBytes = shots.max_bytes as number;
    if (requestedMax < imageLimit.max) imageLimit = { max: requestedMax, whose: 'caps.screenshots.max allows' };
    if (requestedBytes < imageBytes.max) imageBytes = { max: requestedBytes, whose: 'caps.screenshots.max_bytes allows' };
  }

  const gameLimitsToApply: GameCaps = {};
  for (const key of ['game_max_files', 'game_max_bytes', 'game_path_max_bytes'] as const) {
    const value = caps[key] as unknown;
    if (value === undefined) continue;
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
      throw new DossierError(`buildDossier: caps.${key} must be a whole number, not ${String(value)}`, key);
    }
    gameLimitsToApply[key] = value;
  }

  const gameDir = join(dir, 'game');
  const tree = readGameTree(gameDir, gameLimitsToApply);
  const facts = htmlFacts(decodeText(readIndexHtml(gameDir, tree)));

  // Every source, read once; the page first, then the modules in load order, then the rest by name.
  const sources: GameSource[] = tree.files
    .filter((file) => file.cls === 'source')
    .map((file) => ({ path: file.path, bytes: new Uint8Array(readFileSync(join(gameDir, file.path))) }));
  const sourceAt = new Map(sources.map((source) => [source.path, source]));
  const loaded = importOrder(sources, facts).filter((path) => path !== INDEX_HTML);
  const already = new Set<string>([INDEX_HTML, ...loaded]);
  const others = sources.map((source) => source.path).filter((path) => !already.has(path)).sort(byCodeUnit);
  const order = [INDEX_HTML, ...loaded, ...others];

  const showable = new Map<string, ShowableSource>();
  const sourceFor = (path: string): ShowableSource | null => {
    const cached = showable.get(path);
    if (cached !== undefined) return cached;
    const file = sourceAt.get(path);
    if (file === undefined) return null;
    const text = decodeText(file.bytes);
    const fence = fenceFor(text);
    const block = `${fence}${languageOf(path)}\n${text}${text.endsWith('\n') ? '' : '\n'}${fence}\n\n`;
    const prepared: ShowableSource = {
      norm: file.bytes,
      text,
      fence,
      block,
      blockBytes: bytesOf(block),
      lines: lineCount(file.bytes),
    };
    showable.set(path, prepared);
    return prepared;
  };

  const shotsDir = join(dir, 'screenshots');
  let shotsStat;
  try {
    shotsStat = lstatSync(shotsDir);
  } catch {
    throw new DossierError('buildDossier: no screenshots/ directory: an entry hands in 3 or 4 renders of its game, the first by name the cover');
  }
  if (!shotsStat.isDirectory()) {
    throw new DossierError('buildDossier: screenshots is not a directory: an entry hands in 3 or 4 renders of its game, the first by name the cover');
  }
  let shotNames: string[];
  try {
    shotNames = readdirSync(shotsDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort(byCodeUnit);
  } catch (err) {
    throw new DossierError(`buildDossier: screenshots/ cannot be read (${(err as Error).message})`);
  }
  if (shotNames.length === 0) throw new DossierError('buildDossier: screenshots/ holds no image: the first is the cover');
  if (shotNames.length > imageLimit.max) {
    throw new DossierError(
      `buildDossier: screenshots/ holds ${shotNames.length} files, over the ${imageLimit.max} ${imageLimit.whose}`,
      'screenshots.max',
    );
  }
  const images = shotNames.map((name) => {
    if (!IMAGE_NAME.test(name)) {
      throw new DossierError(`buildDossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const shotPath = join(shotsDir, name);
    const size = lstatSync(shotPath).size;
    if (size > imageBytes.max) {
      throw new DossierError(
        `buildDossier: screenshots/${name} is ${size} bytes, over the ${imageBytes.max} ${imageBytes.whose}`,
        'screenshots.max_bytes',
      );
    }
    const bytes = new Uint8Array(readFileSync(shotPath));
    if (bytes.length > imageBytes.max) {
      throw new DossierError(
        `buildDossier: screenshots/${name} is ${bytes.length} bytes, over the ${imageBytes.max} ${imageBytes.whose}`,
        'screenshots.max_bytes',
      );
    }
    const media_type = startsWithBytes(bytes, PNG_MAGIC)
      ? 'image/png'
      : startsWithBytes(bytes, JPEG_MAGIC)
        ? 'image/jpeg'
        : null;
    if (media_type === null) throw new DossierError(`buildDossier: screenshots/${name} is neither a PNG nor a JPEG`);
    return { name, media_type, sha256: sha256Of(bytes), base64: Buffer.from(bytes).toString('base64') };
  });

  const head = `${gameBlockLines(tree).join('\n')}\n\n## Sources\n\n`;
  const sections = order.map((path) => {
    const code = sourceFor(path);
    const lines = code === null ? 0 : code.lines;
    const bytes = code === null ? 0 : code.norm.length;
    const heading = `### game/${path} (${lines} ${lines === 1 ? 'line' : 'lines'}, ${bytes} bytes)\n\n`;
    const shown = lines === 0 ? null : code;
    return { heading, code: shown, size: bytesOf(heading) + (shown === null ? 0 : shown.blockBytes), bytes };
  });

  // restBytes[k]: the source bytes of every file after section k, for the cut line's count.
  const restBytes = new Array<number>(sections.length + 1).fill(0);
  for (let k = sections.length - 1; k >= 0; k -= 1) {
    restBytes[k] = restBytes[k + 1]! + (k + 1 < sections.length ? sections[k + 1]!.bytes : 0);
  }
  const cutLine = (files: number, bytes: number): string =>
    `[Cut at ${max} bytes: ${files} file${files === 1 ? '' : 's'} and ${bytes} bytes of source left out.]\n`;

  let out = head;
  let used = bytesOf(head);
  let kept = 0;
  for (; kept < sections.length; kept += 1) {
    const section = sections[kept]!;
    const restCount = sections.length - kept - 1;
    const tail = restCount === 0 ? 0 : bytesOf(cutLine(restCount, restBytes[kept]!));
    if (used + section.size + tail > max) break;
    out += section.code === null ? section.heading : `${section.heading}${section.code.block}`;
    used += section.size;
  }
  if (kept < sections.length) {
    // The first source that does not fit whole keeps only the lines that do, then the cut line.
    const first = sections[kept]!;
    const restCount = sections.length - kept - 1;
    const after = restBytes[kept]!;
    const part = first.code === null
      ? null
      : sourceHead(first.heading, first.code, languageOf(order[kept]!), max - used, (hidden) => cutLine(restCount, after + hidden));
    out += part ?? cutLine(restCount + 1, after + first.bytes);
  }
  if (bytesOf(out) > max) {
    throw new DossierError(`buildDossier: caps.text_max_bytes ${max} cannot hold even the Game block and the cut line`, 'text_max_bytes');
  }

  const doc = { schema: DOSSIER_SCHEMA, cover: 0, text: out.replace(/\n+$/, '\n'), images };
  const bytes = Buffer.from(canonicalJson(doc), 'utf8');
  if (bytes.length > DOSSIER_MAX_BYTES) {
    throw new DossierError(`buildDossier: the dossier is ${bytes.length} bytes, over the ${DOSSIER_MAX_BYTES} one holds`);
  }
  return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length);
}

// Hands the entry in: clear the output directory, copy the playable game and its screenshots into
// it, then write the dossier that make.fun's scorer rebuilds from those files. Node 22 runs this
// file as-is; the only imports are the standard library and the vendored dossier builder.
//
// The grader starts this from `/`, so every path here is derived from this file's own location
// (or from an absolute MAKEFUN_OUTPUT_DIR), never from the working directory.
import { fileURLToPath } from 'node:url';

/** This file's directory: the repository root, wherever it is checked out. */
const root = dirname(fileURLToPath(import.meta.url));

/** The two things an entry hands in. */
const ENTRY_DIRS = ['game', 'screenshots'];

/** The bounty's dossier caps, as the scorer's gate.json gives them. */
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/**
 * The output directory: an absolute MAKEFUN_OUTPUT_DIR wins (the grader sets /output), and a
 * relative one, or none, resolves against the repository instead of the calling directory.
 */
const outDir = resolve(root, process.env.MAKEFUN_OUTPUT_DIR ?? 'out');

/**
 * Refuse an output directory the clear below must not touch: the repository itself, anything above
 * it, or a filesystem root. A bad variable should stop the script, not wipe a tree.
 */
function unsafe(out: string): boolean {
  return out === root || root.startsWith(out + sep) || out === dirname(out);
}

if (unsafe(outDir)) throw new Error(`refusing to clear unsafe output directory: ${outDir}`);

mkdirSync(outDir, { recursive: true });

// Clear entry by entry: cpSync overwrites but never removes, so a module deleted from game/ would
// otherwise linger and the dossier would count a file the repository no longer has. The directory
// itself stays, because on the grader it is a mount point that cannot be removed.
for (const entry of readdirSync(outDir)) {
  rmSync(join(outDir, entry), { recursive: true, force: true });
}

for (const dir of ENTRY_DIRS) {
  cpSync(join(root, dir), join(outDir, dir), { recursive: true, force: true });
}

const dossier = buildDossier(outDir, CAPS);
const dossierPath = join(outDir, 'dossier.json');
writeFileSync(dossierPath, dossier);
console.log(`wrote ${dossierPath} (${dossier.length} bytes)`);

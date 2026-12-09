// localStorage keys are scoped to the sub-path the app is deployed under. GitHub Pages
// project sites and per-branch previews share one origin, so "/", "/repo/" and
// "/repo/preview-builds/x/" must not read each other's demo data. The scope is the
// MD5 of the normalised sub-path: "/" always hashes to the same value, while
// "/somepath/a" and "/somepath/b" hash differently.
import { md5Hex } from "./md5";

const KEY_PREFIX = "time-coordinator.";

/** Trailing slash stripped; every other path keeps its shape so hashes stay distinct. */
export function normalizeSubpath(raw: string): string {
  const path = (raw.split(/[?#]/)[0] ?? "").replace(/\/+$/, "");
  if (path === "") return "/";
  return path.startsWith("/") ? path : `/${path}`;
}

/** The sub-path this build is mounted at, from Vite's BASE_URL ("/" at the origin root). */
export const appBasePath = normalizeSubpath(import.meta.env.BASE_URL);

export const subpathHash = md5Hex(appBasePath);

/** e.g. storageKeyFor("/", "demo.state") !== storageKeyFor("/somepath/a", "demo.state") */
export function storageKeyFor(basePath: string, name: string): string {
  return `${KEY_PREFIX}${name}:${md5Hex(normalizeSubpath(basePath))}`;
}

export function storageKey(name: string): string {
  return storageKeyFor(appBasePath, name);
}

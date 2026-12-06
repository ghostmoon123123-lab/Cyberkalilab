import dns from "node:dns/promises";
import type { ScopeConfig, ScopeVerdict } from "../shared/types";

// ── IPv4 helpers ────────────────────────────────────────────────────────────

export function ipToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n >>> 0;
}

export interface Range {
  start: number;
  end: number;
}

/** Parses an IPv4 address, CIDR, last-octet range (10.0.0.1-50) or wildcard (10.0.0.*). */
export function parseIpTarget(value: string): Range | null {
  const v = value.trim();
  let m = v.match(/^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/);
  if (m) {
    const base = ipToInt(m[1]);
    const bits = Number(m[2]);
    if (base === null || bits > 32) return null;
    const size = 2 ** (32 - bits);
    const start = Math.floor(base / size) * size;
    return { start, end: start + size - 1 };
  }
  m = v.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})\.(\d{1,3})-(\d{1,3})$/);
  if (m) {
    const start = ipToInt(`${m[1]}.${m[2]}`);
    const end = ipToInt(`${m[1]}.${m[3]}`);
    if (start === null || end === null || end < start) return null;
    return { start, end };
  }
  m = v.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})\.\*$/);
  if (m) {
    const start = ipToInt(`${m[1]}.0`);
    if (start === null) return null;
    return { start, end: start + 255 };
  }
  const single = ipToInt(v);
  if (single !== null) return { start: single, end: single };
  return null;
}

const LOOPBACK: Range = { start: ipToInt("127.0.0.0")!, end: ipToInt("127.255.255.255")! };

function contains(outer: Range, inner: Range) {
  return inner.start >= outer.start && inner.end <= outer.end;
}

// ── Scope entries ───────────────────────────────────────────────────────────

const HOST_RE = /^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/i;

export type ScopeRule = { kind: "ip"; range: Range; raw: string } | { kind: "host"; pattern: string; raw: string };

export function parseScopeEntry(value: string): ScopeRule | null {
  const raw = value.trim();
  if (!raw) return null;
  const range = parseIpTarget(raw);
  if (range) return { kind: "ip", range, raw };
  if (HOST_RE.test(raw)) return { kind: "host", pattern: raw.toLowerCase(), raw };
  return null;
}

function compileRules(scope: ScopeConfig): ScopeRule[] {
  const rules: ScopeRule[] = [];
  for (const e of scope.entries) {
    const r = parseScopeEntry(e.value);
    if (r) rules.push(r);
  }
  if (scope.allowLoopback) {
    rules.push({ kind: "ip", range: LOOPBACK, raw: "127.0.0.0/8" });
    rules.push({ kind: "host", pattern: "localhost", raw: "localhost" });
  }
  return rules;
}

function hostMatches(pattern: string, host: string) {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (pattern.startsWith("*.")) {
    const suffix = pattern.slice(1); // ".lab"
    return h.endsWith(suffix) && h.length > suffix.length;
  }
  return h === pattern;
}

export function ipInScope(range: Range, rules: ScopeRule[]) {
  return rules.some((r) => r.kind === "ip" && contains(r.range, range));
}

// ── Target extraction ───────────────────────────────────────────────────────

const IP_TARGET_RE = /(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2}|-\d{1,3})?(?![\d.])/g;
const IP_WILDCARD_RE = /(?<![\d.])\d{1,3}(?:\.\d{1,3}){2}\.\*/g;
const URL_RE = /\b[a-z][a-z0-9+.-]*:\/\/[^\s'"<>]+/gi;

// Things that look like hostnames but are almost always files or code.
const FILE_EXT = new Set([
  "txt", "xml", "json", "nmap", "gnmap", "lst", "list", "log", "csv", "py", "sh", "rb", "pl", "c", "cpp", "h",
  "go", "rs", "js", "ts", "html", "htm", "php", "asp", "aspx", "jsp", "md", "conf", "cfg", "ini", "yaml", "yml",
  "pcap", "pcapng", "cap", "out", "zip", "gz", "tgz", "tar", "bz2", "xz", "7z", "key", "pem", "crt", "csr", "der",
  "pub", "db", "sqlite", "sql", "bak", "old", "orig", "swp", "exe", "dll", "so", "bin", "elf", "iso", "img", "ova",
  "ovf", "vmdk", "jar", "war", "class", "pdf", "png", "jpg", "jpeg", "gif", "svg", "ps1", "bat", "lua", "nse", "d",
  "service", "socket", "timer", "rules", "local", "server", "client", "config", "lock",
]);

function looksLikeHostname(token: string) {
  if (!token.includes(".")) return token.toLowerCase() === "localhost";
  if (!HOST_RE.test(token)) return false;
  const labels = token.split(".");
  const tld = labels[labels.length - 1].toLowerCase();
  if (!/^[a-z][a-z0-9-]*$/.test(tld)) return false;
  if (FILE_EXT.has(tld)) return false;
  return true;
}

function splitWords(command: string): string[] {
  return command
    .split(/[\s'";,|&()<>`]+/)
    .map((w) => w.trim())
    .filter(Boolean);
}

/** Extracts candidate network targets from a command line. */
export function extractTargets(command: string): { ips: string[]; hosts: string[] } {
  const ips = new Set<string>();
  const hosts = new Set<string>();

  for (const re of [IP_TARGET_RE, IP_WILDCARD_RE]) {
    for (const m of command.matchAll(re)) {
      if (parseIpTarget(m[0])) ips.add(m[0]);
    }
  }

  for (const m of command.matchAll(URL_RE)) {
    try {
      const u = new URL(m[0]);
      const h = u.hostname.replace(/^\[|\]$/g, "");
      if (h && !parseIpTarget(h)) hosts.add(h.toLowerCase());
    } catch {
      /* not a URL */
    }
  }

  const words = splitWords(command);
  let skipFirst = true;
  for (let word of words) {
    if (skipFirst) {
      // the program itself (and a leading sudo / env assignment)
      if (word === "sudo" || word.includes("=")) continue;
      skipFirst = false;
      continue;
    }
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(word)) continue; // URLs handled above
    if (word.startsWith("-")) {
      const eq = word.indexOf("=");
      if (eq === -1) continue;
      word = word.slice(eq + 1);
    }
    // //host/share or \\host\share
    let m = word.match(/^(?:\/\/|\\\\)([^/\\]+)/);
    if (m) word = m[1];
    else if (word.includes("/") || word.includes("\\")) continue; // paths
    // user@host
    if (word.includes("@")) word = word.slice(word.lastIndexOf("@") + 1);
    // host:port
    m = word.match(/^([^:]+):\d+$/);
    if (m) word = m[1];
    if (parseIpTarget(word)) continue; // already counted
    if (looksLikeHostname(word)) hosts.add(word.toLowerCase());
  }
  return { ips: [...ips], hosts: [...hosts] };
}

// ── Verdicts ────────────────────────────────────────────────────────────────

export type Resolver = (host: string) => Promise<string[]>;

export const systemResolver: Resolver = async (host) => {
  const timeout = new Promise<string[]>((resolve) => setTimeout(() => resolve([]), 1500));
  const lookup = dns
    .lookup(host, { all: true, family: 4 })
    .then((r) => r.map((a) => a.address))
    .catch(() => [] as string[]);
  return Promise.race([lookup, timeout]);
};

/** Prefers resolutions supplied by the Kali bridge (its /etc/hosts), then local DNS. */
export function resolverWith(resolved?: Record<string, string[]>): Resolver {
  return async (host) => {
    const known = resolved?.[host]?.filter((ip) => ipToInt(ip) !== null);
    return known && known.length ? known : systemResolver(host);
  };
}

export async function checkCommandScope(
  command: string | null | undefined,
  scope: ScopeConfig,
  resolve: Resolver = systemResolver,
): Promise<ScopeVerdict> {
  if (!command || !command.trim()) {
    return { status: "unchecked", targets: [], outOfScope: [], reasons: ["No command recorded."] };
  }
  const { ips, hosts } = extractTargets(command);
  const targets = [...ips, ...hosts];
  if (targets.length === 0) {
    return { status: "no-target", targets: [], outOfScope: [], reasons: ["No network target found in the command."] };
  }

  const rules = compileRules(scope);
  const outOfScope: string[] = [];
  const reasons: string[] = [];

  for (const ip of ips) {
    const range = parseIpTarget(ip)!;
    if (!ipInScope(range, rules)) {
      outOfScope.push(ip);
      reasons.push(`${ip} is outside every authorised range.`);
    }
  }

  for (const host of hosts) {
    if (rules.some((r) => r.kind === "host" && hostMatches(r.pattern, host))) continue;
    const addrs = await resolve(host);
    if (addrs.length === 0) {
      reasons.push(`'${host}' does not resolve — treated as not a network target.`);
      continue;
    }
    const bad = addrs.filter((a) => !ipInScope(parseIpTarget(a)!, rules));
    if (bad.length) {
      outOfScope.push(host);
      reasons.push(`${host} resolves to ${bad.join(", ")}, outside scope.`);
    }
  }

  const effectiveTargets = targets.filter((t) => !reasons.some((r) => r.startsWith(`'${t}' does not resolve`)));
  if (effectiveTargets.length === 0) {
    return { status: "no-target", targets, outOfScope: [], reasons };
  }

  const onlyLoopback = effectiveTargets.every((t) => {
    const r = parseIpTarget(t);
    return (r && contains(LOOPBACK, r)) || t === "localhost";
  });
  if (!scope.attested && !(onlyLoopback && scope.allowLoopback)) {
    return {
      status: "out-of-scope",
      targets,
      outOfScope: effectiveTargets,
      reasons: ["Scope has not been attested in CyberLab → Scope & Lab.", ...reasons],
    };
  }

  if (outOfScope.length) return { status: "out-of-scope", targets, outOfScope, reasons };
  return { status: "in-scope", targets, outOfScope: [], reasons };
}

const IGNORE_OUTPUT_IPS = new Set(["0.0.0.0", "255.255.255.255"]);

/** Finds IPv4 addresses mentioned in output that are outside scope (informational only). */
export function outputScopeWarnings(output: string, scope: ScopeConfig, limit = 8): string[] {
  const rules = compileRules(scope);
  const found = new Set<string>();
  for (const m of output.matchAll(/(?<![\d.])(\d{1,3}(?:\.\d{1,3}){3})(?![\d.])/g)) {
    const ip = m[1];
    if (IGNORE_OUTPUT_IPS.has(ip) || ip.startsWith("255.")) continue;
    const r = parseIpTarget(ip);
    if (!r || ipInScope(r, rules)) continue;
    found.add(ip);
    if (found.size >= limit) break;
  }
  return [...found];
}

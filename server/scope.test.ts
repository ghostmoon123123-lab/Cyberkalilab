import { test } from "node:test";
import assert from "node:assert/strict";
import type { ScopeConfig } from "../shared/types";
import { checkCommandScope, extractTargets, outputScopeWarnings, parseIpTarget, parseScopeEntry } from "./scope";

const scope = (values: string[], attested = true, allowLoopback = true): ScopeConfig => ({
  entries: values.map((v, i) => ({ id: `s${i}`, value: v, label: "", addedAt: "" })),
  attested,
  attestedAt: null,
  attestation: "",
  allowLoopback,
});

// Deterministic resolver for tests.
const hosts: Record<string, string[]> = {
  "metasploitable.lab": ["192.168.56.101"],
  "juice.lab": ["127.0.0.1"],
  "example.com": ["93.184.215.14"],
};
const resolve = async (h: string) => hosts[h] ?? [];

test("parses IP targets", () => {
  assert.deepEqual(parseIpTarget("10.0.0.0/24"), { start: 167772160, end: 167772415 });
  assert.deepEqual(parseIpTarget("10.0.0.5-10"), { start: 167772165, end: 167772170 });
  assert.deepEqual(parseIpTarget("10.0.0.*"), { start: 167772160, end: 167772415 });
  assert.equal(parseIpTarget("10.0.0.256"), null);
  assert.equal(parseIpTarget("3.0.20"), null);
  assert.ok(parseScopeEntry("*.lab"));
  assert.equal(parseScopeEntry("not a host!"), null);
});

test("extracts targets from typical Kali commands", () => {
  assert.deepEqual(extractTargets("sudo nmap -sV -p- 192.168.56.101 -oN scan.nmap").ips, ["192.168.56.101"]);
  assert.deepEqual(extractTargets("gobuster dir -u http://metasploitable.lab/ -w /usr/share/wordlists/dirb/common.txt -x php,txt").hosts, ["metasploitable.lab"]);
  assert.deepEqual(extractTargets("smbclient -L //192.168.56.101 -N").ips, ["192.168.56.101"]);
  assert.deepEqual(extractTargets("ssh msfadmin@192.168.56.101").ips, ["192.168.56.101"]);
  assert.deepEqual(extractTargets(`msfconsole -q -x "set RHOSTS 192.168.56.0/24; run"`).ips, ["192.168.56.0/24"]);
  assert.deepEqual(extractTargets("searchsploit samba 3.0.20"), { ips: [], hosts: [] });
  assert.deepEqual(extractTargets("cat scan.nmap | grep open"), { ips: [], hosts: [] });
  assert.deepEqual(extractTargets("python3 -m http.server 8000"), { ips: [], hosts: [] });
});

test("in-scope commands pass", async () => {
  const s = scope(["192.168.56.0/24"]);
  assert.equal((await checkCommandScope("nmap -sn 192.168.56.0/24", s, resolve)).status, "in-scope");
  assert.equal((await checkCommandScope("nmap -sn 192.168.56.10-50", s, resolve)).status, "in-scope");
  assert.equal((await checkCommandScope("curl -sI http://metasploitable.lab/", s, resolve)).status, "in-scope");
  assert.equal((await checkCommandScope("curl http://127.0.0.1:3000/rest/products", s, resolve)).status, "in-scope");
});

test("out-of-scope targets are blocked", async () => {
  const s = scope(["192.168.56.0/24"]);
  const wide = await checkCommandScope("nmap -A 192.168.0.0/16", s, resolve);
  assert.equal(wide.status, "out-of-scope");
  assert.deepEqual(wide.outOfScope, ["192.168.0.0/16"]);
  assert.equal((await checkCommandScope("nikto -h http://example.com", s, resolve)).status, "out-of-scope");
  assert.equal((await checkCommandScope("ping -c1 8.8.8.8", s, resolve)).status, "out-of-scope");
});

test("commands without network targets are not flagged", async () => {
  const s = scope(["192.168.56.0/24"]);
  assert.equal((await checkCommandScope("ls -la", s, resolve)).status, "no-target");
  assert.equal((await checkCommandScope("searchsploit vsftpd 2.3.4", s, resolve)).status, "no-target");
  assert.equal((await checkCommandScope("", s, resolve)).status, "unchecked");
});

test("unattested scope blocks remote targets but allows loopback", async () => {
  const s = scope(["192.168.56.0/24"], false);
  const v = await checkCommandScope("nmap 192.168.56.101", s, resolve);
  assert.equal(v.status, "out-of-scope");
  assert.match(v.reasons[0], /attested/);
  assert.equal((await checkCommandScope("curl http://127.0.0.1:8080/", s, resolve)).status, "in-scope");
  assert.equal((await checkCommandScope("curl http://127.0.0.1:8080/", scope([], false, false), resolve)).status, "out-of-scope");
});

test("hostname rules support wildcards", async () => {
  const s = scope(["*.lab"]);
  assert.equal((await checkCommandScope("whatweb http://dvwa.lab", s, resolve)).status, "in-scope");
});

test("output warnings list out-of-scope addresses", () => {
  const s = scope(["192.168.56.0/24"]);
  const warnings = outputScopeWarnings("Nmap scan report for 192.168.56.101\nvia 10.0.2.2\nmask 255.255.255.0", s);
  assert.deepEqual(warnings, ["10.0.2.2"]);
});

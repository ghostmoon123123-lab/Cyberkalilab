import type { LabTarget, Phase, SkillDef, SkillId, TrackDef } from "../types";

export const SKILLS: SkillDef[] = [
  { id: "recon", label: "Reconnaissance", kind: "domain", description: "Discovering hosts and attack surface deliberately, with known confidence." },
  { id: "enumeration", label: "Enumeration", kind: "domain", description: "Interrogating services until claims become verified facts." },
  { id: "network", label: "Network Security", kind: "domain", description: "Reading traffic, exposure and segmentation from the wire up." },
  { id: "web", label: "Web Application", kind: "domain", description: "Mapping and testing modern web apps and their APIs." },
  { id: "vuln", label: "Vulnerability Analysis", kind: "domain", description: "Turning versions and scanner output into validated, prioritised risk." },
  { id: "exploitation", label: "Controlled Exploitation", kind: "domain", description: "Proving impact with minimal, understood, in-scope action." },
  { id: "defense", label: "Defensive Security", kind: "domain", description: "Detecting, reconstructing and remediating what attackers do." },
  { id: "interpretation", label: "Output Interpretation", kind: "core", description: "Reading tool output precisely — including what it does not say." },
  { id: "hypothesis", label: "Hypothesis & Pivoting", kind: "core", description: "Forming testable hypotheses and choosing the next move from evidence." },
  { id: "methodology", label: "Methodology Discipline", kind: "core", description: "Working systematically, in scope, without skipping verification." },
  { id: "reporting", label: "Evidence & Reporting", kind: "core", description: "Capturing evidence and writing findings others can act on." },
];

export const SKILL_IDS = SKILLS.map((s) => s.id) as SkillId[];

export const SKILL_LABEL: Record<SkillId, string> = Object.fromEntries(
  SKILLS.map((s) => [s.id, s.label]),
) as Record<SkillId, string>;

/** Starting profile: comfortable with Kali, Nmap and scanning; newer to chaining work into investigations. */
export const INITIAL_SKILLS: Record<SkillId, number> = {
  recon: 40,
  enumeration: 24,
  network: 32,
  web: 12,
  vuln: 12,
  exploitation: 6,
  defense: 12,
  interpretation: 28,
  hypothesis: 16,
  methodology: 18,
  reporting: 10,
};

export const LEVELS = [
  { min: 0, label: "Aware", short: "L1" },
  { min: 25, label: "Practitioner", short: "L2" },
  { min: 50, label: "Proficient", short: "L3" },
  { min: 75, label: "Independent", short: "L4" },
  { min: 90, label: "Expert", short: "L5" },
] as const;

export function levelFor(score: number) {
  let current: (typeof LEVELS)[number] = LEVELS[0];
  for (const l of LEVELS) if (score >= l.min) current = l;
  return current;
}

export const TRACKS: TrackDef[] = [
  { id: "recon", code: "RCN", label: "Reconnaissance", description: "Establish ground truth about what exists and how confident you are." },
  { id: "enumeration", code: "ENM", label: "Enumeration", description: "Turn open ports into verified services, versions and behaviours." },
  { id: "network", code: "NET", label: "Network Security", description: "Traffic, exposure and segmentation — seen from the wire." },
  { id: "web", code: "WEB", label: "Web Application", description: "Map, probe and reason about modern web apps and APIs." },
  { id: "vuln", code: "VLN", label: "Vulnerability Analysis", description: "Separate real risk from version strings and scanner noise." },
  { id: "exploitation", code: "EXP", label: "Controlled Exploitation", description: "Validate impact in authorised labs with minimal, understood action." },
  { id: "defense", code: "DEF", label: "Defensive Security", description: "Detect, reconstruct and fix what the offensive work revealed." },
  { id: "capstone", code: "CAP", label: "Capstone", description: "Independent, end-to-end assessment of an unfamiliar system." },
];

export const PHASES: { id: Phase; label: string }[] = [
  { id: "planning", label: "Plan" },
  { id: "recon", label: "Recon" },
  { id: "enumeration", label: "Enumerate" },
  { id: "analysis", label: "Analyse" },
  { id: "exploitation", label: "Validate" },
  { id: "post-access", label: "Post-access" },
  { id: "defense", label: "Defend" },
  { id: "reporting", label: "Report" },
];

export const LABS: LabTarget[] = [
  {
    id: "metasploitable2",
    name: "Metasploitable 2",
    kind: "Vulnerable Linux VM",
    description: "Rapid7's intentionally vulnerable Ubuntu VM. Dozens of outdated services — ideal for enumeration, triage and controlled validation.",
    setup: [
      "1. Download Metasploitable 2 from Rapid7 / SourceForge and import it into VirtualBox or VMware.",
      "2. Attach **both** Kali and Metasploitable to a **host-only** network (e.g. `vboxnet0`, `192.168.56.0/24`). Never bridge it to your LAN — it is deliberately insecure.",
      "3. Boot it, log in on the console (`msfadmin` / `msfadmin`) and run `ip a` to note its address.",
      "4. Add that address (or the host-only CIDR) to **Scope & Lab** in CyberLab and attest that you own the lab.",
    ].join("\n"),
    exampleScope: "192.168.56.0/24",
  },
  {
    id: "juiceshop",
    name: "OWASP Juice Shop",
    kind: "Vulnerable web app (Docker)",
    description: "A modern Angular + REST API shop riddled with OWASP Top 10 flaws. Best for web mapping, access control and API testing.",
    setup: [
      "1. On Kali: `sudo apt install docker.io` (if needed), then",
      "   `docker run --rm -p 127.0.0.1:3000:3000 bkimminich/juice-shop`",
      "2. Binding to `127.0.0.1` keeps it off your network. Browse to `http://127.0.0.1:3000`.",
      "3. Loopback is in scope by default in CyberLab; add `juice.lab` too if you map a hostname in `/etc/hosts`.",
    ].join("\n"),
    exampleScope: "127.0.0.1",
  },
  {
    id: "dvwa",
    name: "DVWA",
    kind: "Vulnerable web app (Docker)",
    description: "Damn Vulnerable Web Application — classic PHP vulnerabilities at selectable security levels, with source you can read side by side.",
    setup: [
      "1. `docker run --rm -p 127.0.0.1:8080:80 vulnerables/web-dvwa`",
      "2. Browse to `http://127.0.0.1:8080`, log in (`admin` / `password`), click **Create / Reset Database**.",
      "3. Set **DVWA Security** to *Low* to start. Use *View Source* to compare levels.",
    ].join("\n"),
    exampleScope: "127.0.0.1",
  },
  {
    id: "homelab",
    name: "Your lab network",
    kind: "Owned VMs on an isolated network",
    description: "Any VMs you own and control (Ubuntu server, Windows eval VM, pfSense…) on a host-only or internal network.",
    setup: [
      "1. Create an isolated virtual network (host-only / internal) — no route to your home LAN or the internet is ideal.",
      "2. Deploy the VMs you want to study; you need console access to them for the defensive missions.",
      "3. Add the network CIDR to Scope & Lab.",
    ].join("\n"),
    exampleScope: "10.10.10.0/24",
  },
  {
    id: "unknown-vm",
    name: "Unfamiliar boot-to-root VM",
    kind: "Unseen lab VM (e.g. VulnHub)",
    description: "A deliberately vulnerable VM you have never seen and have not read a walkthrough for. Used for the capstone.",
    setup: [
      "1. Pick a boot-to-root VM from VulnHub (or a similar source) that you have not done before. Do not read write-ups.",
      "2. Import it on your host-only network, find its address from the hypervisor's DHCP leases or a discovery sweep of the host-only CIDR.",
      "3. Add its address to scope before you touch it.",
    ].join("\n"),
    exampleScope: "192.168.56.0/24",
  },
];

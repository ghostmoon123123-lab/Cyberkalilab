import type { Mission, Phase, TaskSpec } from "../types";

function task(
  id: string,
  phase: Phase,
  difficulty: TaskSpec["difficulty"],
  title: string,
  body: { instruction: string; rationale: string; deliverable: string; hints?: string[]; objectives?: string[] },
): TaskSpec {
  return {
    id,
    title,
    phase,
    difficulty,
    instruction: body.instruction,
    rationale: body.rationale,
    deliverable: body.deliverable,
    hints: body.hints ?? [],
    objectiveIds: body.objectives ?? [],
    source: "authored",
  };
}

export const MISSIONS: Mission[] = [
  // ───────────────────────────── RECON ─────────────────────────────
  {
    id: "rcn-01",
    code: "RCN-01",
    title: "Ground Truth: Build the Lab Asset Map",
    track: "recon",
    tier: 1,
    summary: "Discover every live host in your lab deliberately — and be able to defend how you know.",
    briefing:
      "You've been handed a lab subnet and told *there's stuff on it*. Before touching a single service, an assessor establishes **ground truth**: what exists, what is alive, and how confident each claim is.\n\nYou already know how to run a ping sweep. This mission is about treating host discovery as an *inference* with failure modes, and leaving with an inventory you would sign your name to.",
    labs: ["metasploitable2", "homelab"],
    estMinutes: 45,
    objectives: [
      { id: "o1", text: "Identify every live host in the authorised range and the evidence for each." },
      { id: "o2", text: "Explain how one discovery method could miss hosts, and compensate for it." },
      { id: "o3", text: "Record an asset inventory (address, MAC/vendor, name, confidence) in notes." },
      { id: "o4", text: "Choose the first host to enumerate and justify the choice." },
    ],
    skills: ["recon", "interpretation", "methodology"],
    prerequisites: [],
    defensiveAngle: "ARP and ICMP sweeps are trivially visible on a flat network — note what your sweep looks like to a sensor on the segment.",
    seedTasks: [
      task("rcn01-t1", "planning", 1, "Define the box you are allowed to play in", {
        instruction:
          "Before any probe leaves your machine, confirm *where* it will go.\n\n- Identify the Kali interface that faces your lab network and its address.\n- Check your routing table: which interface would traffic to the lab CIDR leave from?\n- Confirm the lab CIDR is listed in **Scope & Lab** in CyberLab.",
        rationale:
          "Scanning out of the wrong interface — or into a range adjacent to your lab — is the most common way a training exercise touches something it shouldn't. Professionals verify the path before the first packet.",
        deliverable: "Your lab interface and address, the lab CIDR, and one sentence on why you are confident traffic to it stays inside the lab.",
        hints: ["`ip -br a` and `ip route get <lab-ip>` answer most of this.", "Is the default route on the same interface as your lab? Should it be?"],
        objectives: [],
      }),
      task("rcn01-t2", "recon", 2, "Host discovery, two independent ways", {
        instruction:
          "Run a host-discovery sweep of the lab range, then repeat it using a **different discovery technique** (for example ARP on the local segment vs. TCP SYN probes to a couple of common ports). Capture both through the bridge.\n\nBefore you run the second one, write down what you expect to be different and why.",
        rationale:
          "\"Host is up\" is an inference from a reply to a particular probe. ICMP can be filtered, ARP only works on-link, and TCP probes depend on the ports you pick. Comparing methods tells you how much to trust the list.",
        deliverable: "Both outputs, your prediction, and an explanation for any difference in the host lists — or why there was none.",
        hints: ["Look at nmap's `-sn` with `-PR`, `-PS`, `-PE` and the `--reason` flag.", "`--reason` tells you *which* reply convinced nmap a host was up."],
        objectives: ["o1", "o2"],
      }),
      task("rcn01-t3", "reporting", 2, "Inventory and the first move", {
        instruction:
          "Build the asset inventory as a note in this mission (address, MAC/vendor if visible, hostname if resolvable, discovery evidence, confidence). Then choose one host to enumerate first.",
        rationale:
          "An inventory with confidence levels is what lets you — or a teammate — pick up the investigation later. The choice of first target should come from evidence, not habit.",
        deliverable: "The table (paste it in your analysis) and a justification for the first host.",
        hints: ["Hypervisor MAC vendors (e.g. VirtualBox's 08:00:27) are evidence too."],
        objectives: ["o3", "o4"],
      }),
    ],
  },
  {
    id: "rcn-02",
    code: "RCN-02",
    title: "Quiet vs. Loud: Scan Strategy and Its Footprint",
    track: "recon",
    tier: 2,
    summary: "Run different scan strategies against one host while watching your own packets on the wire.",
    briefing:
      "Every scan trades **speed, accuracy and visibility**. You know the flags; here you will *see* what each one costs by capturing your own traffic while you scan the same lab host several ways.\n\nBy the end you should be able to choose a scan strategy for a time-boxed engagement and defend it.",
    labs: ["metasploitable2"],
    estMinutes: 60,
    objectives: [
      { id: "o1", text: "Compare SYN and connect scans at the packet level." },
      { id: "o2", text: "Measure how timing affects run time and accuracy." },
      { id: "o3", text: "Explain why UDP scanning is slow and ambiguous, with evidence." },
      { id: "o4", text: "Choose and defend a scan plan for a 2-hour assessment window." },
    ],
    skills: ["recon", "network", "hypothesis", "defense"],
    prerequisites: ["rcn-01"],
    defensiveAngle: "Every packet you capture here is a detection opportunity. Note which scan leaves the most distinctive pattern.",
    seedTasks: [
      task("rcn02-t1", "recon", 2, "Watch the wire", {
        instruction:
          "Start a packet capture on your lab interface filtered to the target host. In another pane, run a SYN scan of the top 100 TCP ports. Stop the capture and pull out **one open-port exchange and one closed-port exchange**.",
        rationale: "Seeing SYN → SYN/ACK → RST versus SYN → RST/ACK turns scan states from labels into something you understand — and can troubleshoot when results look wrong.",
        deliverable: "The scan output, the two packet exchanges, and your explanation of each line.",
        hints: ["`tcpdump -ni <iface> host <target> -w scan.pcap`, then read it back with `-r` and a port filter.", "Who sends the final RST in the open-port case, and why?"],
        objectives: ["o1"],
      }),
      task("rcn02-t2", "recon", 3, "Connect scan and the difference it makes", {
        instruction: "Repeat the same port set as a TCP connect scan, capturing again. Compare packets and results.",
        rationale: "Connect scans are what you get without raw-socket privileges (and through some proxies). Knowing what changes on the wire tells you which one a defender is more likely to log.",
        deliverable: "The packet-level difference, the result difference (if any), and which one the target's services are more likely to log — with reasoning.",
        objectives: ["o1"],
      }),
      task("rcn02-t3", "analysis", 3, "Time, accuracy and UDP", {
        instruction:
          "Run a full TCP port range scan at two different timing templates and compare elapsed time and results. Then scan the top 20 UDP ports and interpret the `open|filtered` states.",
        rationale: "Speed settings silently trade accuracy. UDP rarely answers, so absence of evidence is the norm — you need a way to reason about it.",
        deliverable: "Elapsed times, any result differences, the UDP output, and your scan plan for a 2-hour window.",
        hints: ["`-p-` covers 1–65535.", "What would make a UDP service *answer* rather than stay silent?"],
        objectives: ["o2", "o3", "o4"],
      }),
    ],
  },

  // ─────────────────────────── ENUMERATION ───────────────────────────
  {
    id: "enm-01",
    code: "ENM-01",
    title: "Service Interrogation: Beyond the Port Number",
    track: "enumeration",
    tier: 1,
    summary: "Go from \"port 21 is open\" to a verified service identity without trusting any single source.",
    briefing:
      "A port number is a rumour. A banner is a claim. A verified behaviour is **evidence**.\n\nOn a single lab host, you'll fingerprint every open service, then personally verify the most important identifications with a client — and learn where version detection quietly guesses.",
    labs: ["metasploitable2"],
    estMinutes: 60,
    objectives: [
      { id: "o1", text: "Version-detect all open TCP services on the target." },
      { id: "o2", text: "Manually verify at least three identifications with a client." },
      { id: "o3", text: "Find a low-confidence or conflicting identification and resolve it." },
      { id: "o4", text: "Rank services by investigation priority with reasons." },
    ],
    skills: ["enumeration", "interpretation", "methodology"],
    prerequisites: [],
    defensiveAngle: "Banners hand attackers precise versions. Note which services disclose more than they need to.",
    seedTasks: [
      task("enm01-t1", "enumeration", 2, "Version detection with a prediction", {
        instruction:
          "Run service/version detection plus default scripts against the open ports you found. **Before** you run it, write down what you expect each port to be and why.",
        rationale: "Predicting first exposes your assumptions. Where you're wrong is exactly where your mental model needs updating.",
        deliverable: "Your predictions, the output, and the gaps between them.",
        hints: ["Combine `-sV -sC` with the port list from recon rather than rescanning everything.", "Look for `?` after service names — that's nmap telling you it is guessing."],
        objectives: ["o1"],
      }),
      task("enm01-t2", "enumeration", 2, "Trust, but verify", {
        instruction:
          "Connect manually to three services — one plaintext protocol, one HTTP service and SSH — and capture what each reveals. Compare with nmap's claims.",
        rationale: "Tools fingerprint by matching probes against databases. Talking to the service yourself shows the raw evidence and teaches you each protocol's handshake.",
        deliverable: "The three captures and a verdict on each nmap identification: confirmed, refined, or contradicted.",
        hints: ["`nc -nv`, `curl -sI`, `ssh -v` (you don't need credentials to see the handshake)."],
        objectives: ["o2", "o3"],
      }),
      task("enm01-t3", "analysis", 3, "Priority list", {
        instruction: "Rank every service by how you would spend the next hour. Don't exploit anything yet — reason from age, exposure, authentication and what you know about the software.",
        rationale: "Time is the scarcest resource in an assessment. Ranking forces explicit reasoning that you can later check against what turned out to matter.",
        deliverable: "Your ranked list with one line of reasoning each.",
        objectives: ["o4"],
      }),
    ],
  },
  {
    id: "enm-02",
    code: "ENM-02",
    title: "SMB & NetBIOS: What the Network Tells Anyone",
    track: "enumeration",
    tier: 2,
    summary: "Find out what a file-sharing service hands to an unauthenticated visitor — and why it matters.",
    briefing:
      "File-sharing services are chatty. A misconfigured SMB server can give an anonymous visitor **usernames, shares, OS details and password policy** — information that shapes every later step.\n\nYou'll enumerate Samba on your lab host and turn what you find into an impact statement a system owner would understand.",
    labs: ["metasploitable2"],
    estMinutes: 50,
    objectives: [
      { id: "o1", text: "Identify the SMB implementation, version and protocol dialects." },
      { id: "o2", text: "Determine whether anonymous (null) sessions are permitted." },
      { id: "o3", text: "Enumerate shares and the access level for each." },
      { id: "o4", text: "Explain how the information could be used and how to prevent its disclosure." },
    ],
    skills: ["enumeration", "interpretation", "reporting"],
    prerequisites: ["enm-01"],
    defensiveAngle: "Anonymous enumeration usually shows up as a burst of IPC$ connections — consider what Samba's logs would record.",
    seedTasks: [
      task("enm02-t1", "enumeration", 2, "Fingerprint the SMB service", {
        instruction: "Use nmap's SMB discovery scripts to identify the OS/implementation and supported protocol dialects.",
        rationale: "Dialect support (e.g. SMBv1) and implementation version drive both risk and which tools will even work.",
        deliverable: "The output and what the dialects and version imply.",
        hints: ["Script names start with `smb-` — `smb-os-discovery` and `smb-protocols` are a good start."],
        objectives: ["o1"],
      }),
      task("enm02-t2", "enumeration", 3, "What does anonymous get?", {
        instruction: "Test whether the server allows a null session. If it does, enumerate shares, users and policy information with the tools you prefer.",
        rationale: "Whether *anyone* can ask the server questions is the central fact of this mission.",
        deliverable: "Evidence for or against null sessions, the shares and their access, and any users/policy details recovered.",
        hints: ["`smbclient -L //<host> -N`", "`enum4linux-ng` (or `enum4linux -a`) automates much of this — read what it is doing."],
        objectives: ["o2", "o3"],
      }),
      task("enm02-t3", "reporting", 2, "Impact statement", {
        instruction: "Write a finding for the most significant issue: what is exposed, to whom, why it matters, and how to fix it.",
        rationale: "Information disclosure findings are easy to under-sell. A good write-up connects the disclosure to a concrete attacker advantage.",
        deliverable: "A finding draft (add it to Findings) and your reasoning for its severity.",
        objectives: ["o4"],
      }),
    ],
  },
  {
    id: "enm-03",
    code: "ENM-03",
    title: "Web Content Discovery Without Drowning in Noise",
    track: "enumeration",
    tier: 2,
    summary: "Discover unlinked web content methodically and read status codes like an analyst.",
    briefing:
      "Web servers host far more than what is linked. You'll baseline a lab web server, run content discovery with deliberate wordlist and extension choices, and learn to tell **significant** results from noise.",
    labs: ["metasploitable2", "dvwa"],
    estMinutes: 50,
    objectives: [
      { id: "o1", text: "Baseline the server: headers, robots.txt, default pages." },
      { id: "o2", text: "Run content discovery with a justified wordlist and extensions." },
      { id: "o3", text: "Interpret 200/301/302/401/403 correctly and handle wildcard responses." },
      { id: "o4", text: "Manually verify the most significant discovered resource." },
    ],
    skills: ["enumeration", "web", "interpretation"],
    prerequisites: ["enm-01"],
    defensiveAngle: "Content discovery produces thousands of 404s in seconds — about the loudest thing you can do to a web server.",
    seedTasks: [
      task("enm03-t1", "enumeration", 1, "Baseline before brute force", {
        instruction: "Before running any wordlist, gather what the server volunteers: response headers, `robots.txt`, the default page, and an obviously non-existent path.",
        rationale: "The baseline tells you the technology stack (and therefore which extensions matter) and how the server answers for missing content — essential for filtering results.",
        deliverable: "What you learned and how it will shape your discovery run.",
        hints: ["`curl -sI`, `curl -s .../robots.txt`, and `curl -s -o /dev/null -w '%{http_code} %{size_download}' .../definitely-not-here`"],
        objectives: ["o1"],
      }),
      task("enm03-t2", "enumeration", 2, "Directed discovery", {
        instruction: "Run directory/file discovery with a wordlist and extensions you choose based on the baseline. Explain each choice.",
        rationale: "Bigger wordlists aren't better — they're slower and noisier. Choices driven by the stack find more in less time.",
        deliverable: "The command, the output, and your interpretation of each interesting status code.",
        hints: ["`gobuster dir` or `ffuf`; wordlists live under `/usr/share/wordlists` and `/usr/share/seclists`.", "A 403 is not \"nothing\" — it's \"something exists and you can't have it\"."],
        objectives: ["o2", "o3"],
      }),
      task("enm03-t3", "analysis", 2, "Verify the best lead", {
        instruction: "Pick the single most significant result and verify it manually. What does it expose?",
        rationale: "Discovery tools report existence, not significance. Verification is where findings come from.",
        deliverable: "Evidence from manual verification and why you chose this lead over the others.",
        objectives: ["o4"],
      }),
    ],
  },

  // ───────────────────────────── NETWORK ─────────────────────────────
  {
    id: "net-01",
    code: "NET-01",
    title: "Cleartext on the Wire",
    track: "network",
    tier: 1,
    summary: "Capture your own sessions over legacy protocols and see exactly what an on-path observer gets.",
    briefing:
      "Protocols designed before encryption was routine still run on lab networks — and on production ones. You'll capture **your own** sessions to a lab host and see precisely what a passive observer on the path receives, then compare with an encrypted protocol.",
    labs: ["metasploitable2"],
    estMinutes: 40,
    objectives: [
      { id: "o1", text: "Capture an FTP or Telnet session you initiate to the lab host." },
      { id: "o2", text: "Locate credentials and commands in the capture and explain where they appear." },
      { id: "o3", text: "Capture an SSH session and contrast what is visible." },
      { id: "o4", text: "Write remediation and detection guidance." },
    ],
    skills: ["network", "interpretation", "defense"],
    prerequisites: [],
    defensiveAngle: "Detection here means finding cleartext auth on the network at all — think about what a sensor rule would key on.",
    seedTasks: [
      task("net01-t1", "recon", 1, "Capture a cleartext login", {
        instruction: "Start a capture filtered to the lab host, then log in to its FTP or Telnet service (anonymous FTP or the lab's documented credentials). Read the capture back as ASCII or follow the TCP stream in Wireshark.",
        rationale: "Watching your own credentials appear in a capture makes the risk concrete and teaches you to read application-layer payloads.",
        deliverable: "The relevant lines of the capture with your explanation of which packets carry what.",
        hints: ["`tcpdump -ni <iface> -A host <target> and port 21`"],
        objectives: ["o1", "o2"],
      }),
      task("net01-t2", "analysis", 2, "Same task, encrypted", {
        instruction: "Repeat with SSH. What can an observer still learn even though the content is encrypted?",
        rationale: "Encryption hides content, not metadata. Knowing what still leaks (versions, timing, sizes) is part of a mature threat model.",
        deliverable: "The SSH capture excerpt and a list of what remains observable.",
        objectives: ["o3"],
      }),
      task("net01-t3", "defense", 2, "Fix and detect", {
        instruction: "Write remediation for the cleartext service and describe how you'd detect cleartext authentication on a network.",
        rationale: "Every offensive observation should end in a fix and a detection.",
        deliverable: "Remediation steps and a detection idea with its limitations.",
        objectives: ["o4"],
      }),
    ],
  },
  {
    id: "net-02",
    code: "NET-02",
    title: "Exposure Review: Inside-Out vs. Outside-In",
    track: "network",
    tier: 2,
    summary: "Reconcile what a host listens on with what the network can actually reach — then tighten it.",
    briefing:
      "What's reachable depends on where you stand. On a lab VM you control, compare the host's **own** view of its listening services with what Kali can see, explain every difference, and close something that's exposed more widely than it needs to be.",
    labs: ["homelab"],
    estMinutes: 60,
    objectives: [
      { id: "o1", text: "List listening sockets from inside the host." },
      { id: "o2", text: "Scan from Kali and reconcile every difference." },
      { id: "o3", text: "Identify a service exposed more widely than necessary." },
      { id: "o4", text: "Apply a firewall or bind-address change and verify it from outside." },
    ],
    skills: ["network", "defense", "methodology"],
    prerequisites: ["rcn-01"],
    defensiveAngle: "This mission is defensive by design: you finish by changing exposure and proving it.",
    seedTasks: [
      task("net02-t1", "enumeration", 2, "The host's own view", {
        instruction: "On a lab VM you control, list all listening TCP and UDP sockets with the owning process and the bind address.",
        rationale: "A service bound to 127.0.0.1 and one bound to 0.0.0.0 are very different risks. Only the host can tell you which is which.",
        deliverable: "The listing, annotated with which sockets should be reachable from the network.",
        hints: ["`sudo ss -tulpn`"],
        objectives: ["o1"],
      }),
      task("net02-t2", "analysis", 3, "Reconcile with the outside", {
        instruction: "Scan the same host from Kali (TCP full range, top UDP). Account for every difference between the two views.",
        rationale: "Differences are where firewall rules, bind addresses and assumptions live.",
        deliverable: "A reconciliation table: socket → visible from Kali? → why.",
        objectives: ["o2", "o3"],
      }),
      task("net02-t3", "defense", 3, "Tighten and prove it", {
        instruction: "Restrict one over-exposed service (firewall rule or bind address), then verify from Kali that the change worked and nothing else broke.",
        rationale: "A remediation isn't done until it's verified with the same method that found the issue.",
        deliverable: "The change you made, before/after scan evidence, and any side effects.",
        objectives: ["o4"],
      }),
    ],
  },

  // ─────────────────────────────── WEB ───────────────────────────────
  {
    id: "web-01",
    code: "WEB-01",
    title: "Mapping a Modern Web Application",
    track: "web",
    tier: 1,
    summary: "Proxy, walk and read a JavaScript-heavy app until you have an attack-surface map and ranked hypotheses.",
    briefing:
      "Modern applications are mostly **API calls behind a JavaScript front end**. Before testing anything, map it: routes, endpoints, authentication, roles and where user input flows.\n\nYou'll leave with an attack-surface map and three ranked hypotheses — the starting point for every web assessment.",
    labs: ["juiceshop"],
    estMinutes: 60,
    objectives: [
      { id: "o1", text: "Proxy a full walkthrough of the app through Burp Suite or ZAP." },
      { id: "o2", text: "Enumerate API endpoints and the parameters they accept." },
      { id: "o3", text: "Identify the authentication mechanism and how the token is handled." },
      { id: "o4", text: "Produce an attack-surface map with three ranked hypotheses." },
    ],
    skills: ["web", "recon", "hypothesis"],
    prerequisites: [],
    defensiveAngle: "Note what the client exposes that it shouldn't — API paths, admin routes, debug flags — as hardening findings.",
    seedTasks: [
      task("web01-t1", "recon", 1, "Proxy and walk the app", {
        instruction: "Route your browser through Burp or ZAP. Register, log in, search, add to basket, check out. Then review the HTTP history.",
        rationale: "A proxy history is the ground truth of what the app actually does — the UI only shows you what the developers intended.",
        deliverable: "A summary of the API calls you observed (method, path, notable parameters) — paste or pipe an export if you can.",
        hints: ["Filter the history to the app's host and hide static assets to see the API calls."],
        objectives: ["o1", "o2"],
      }),
      task("web01-t2", "recon", 2, "Read the client", {
        instruction: "Inspect the main JavaScript bundle for routes and API paths the UI didn't take you to. Look at how the auth token is stored and sent.",
        rationale: "Single-page apps ship their whole route map to every visitor. Unlinked routes and endpoints are often the least-tested parts.",
        deliverable: "Interesting routes/endpoints you found and the token storage/transmission mechanism.",
        hints: ["Browser devtools → Sources, or fetch the bundle with curl and search for `/api/` and `/rest/`."],
        objectives: ["o2", "o3"],
      }),
      task("web01-t3", "analysis", 2, "Hypotheses", {
        instruction: "Write three hypotheses about where this app is likely to be vulnerable. For each: why you suspect it, and what evidence would confirm or refute it.",
        rationale: "Testing driven by hypotheses is faster and more thorough than running every check everywhere — and it's how experienced testers think.",
        deliverable: "Three ranked hypotheses with confirm/refute evidence for each.",
        objectives: ["o4"],
      }),
    ],
  },
  {
    id: "web-02",
    code: "WEB-02",
    title: "Injection: Where Data Becomes Code",
    track: "web",
    tier: 2,
    summary: "Find the boundary where input stops being data, prove it minimally, and understand the fix in the source.",
    briefing:
      "Injection happens when input crosses from **data** into **code**. Using DVWA at its *Low* security level, you'll find where that boundary breaks by reasoning from behaviour, confirm it with minimal non-destructive evidence, then read the vulnerable and hardened source side by side.",
    labs: ["dvwa"],
    estMinutes: 60,
    objectives: [
      { id: "o1", text: "Identify an input that is interpreted rather than treated as data, from behavioural differences." },
      { id: "o2", text: "Confirm the vulnerability class with minimal, non-destructive evidence." },
      { id: "o3", text: "Explain the root cause by comparing Low and Impossible source." },
      { id: "o4", text: "Write a finding with code-level remediation." },
    ],
    skills: ["web", "vuln", "interpretation", "reporting"],
    prerequisites: ["web-01"],
    defensiveAngle: "Compare what the web server's access log records for normal and injected requests.",
    seedTasks: [
      task("web02-t1", "analysis", 2, "Behavioural probing", {
        instruction: "On DVWA's SQL Injection page, compare the response to a normal ID, a non-existent ID, and an ID containing a single quote. Describe exactly what differs.",
        rationale: "Injection is detected by *differences*: errors, changed result counts, timing. Learning to read those differences matters more than any payload list.",
        deliverable: "The three responses (or their relevant parts) and what each difference tells you about how the input is handled.",
        objectives: ["o1"],
      }),
      task("web02-t2", "analysis", 3, "Root cause in the source", {
        instruction: "Use *View Source* for the Low and Impossible levels. Explain line by line what makes one injectable and the other not.",
        rationale: "Understanding the root cause is what lets you write remediation developers trust — and spot the same flaw in code reviews.",
        deliverable: "The key lines from each and your explanation.",
        objectives: ["o2", "o3"],
      }),
      task("web02-t3", "reporting", 2, "Write it up", {
        instruction: "Write the finding: affected parameter, evidence, impact, and remediation at the code level.",
        rationale: "A finding that names the exact parameter, shows minimal evidence and gives a code-level fix is one a developer can act on today.",
        deliverable: "A finding draft in Findings.",
        objectives: ["o4"],
      }),
    ],
  },
  {
    id: "web-03",
    code: "WEB-03",
    title: "Broken Access Control",
    track: "web",
    tier: 2,
    summary: "Test whether the server — not the client — decides who can see and change what.",
    briefing:
      "The most common critical web flaw isn't exotic: it's the server **trusting the client** about who owns what. With two accounts you create yourself, you'll test object-level and function-level authorisation in Juice Shop's API.",
    labs: ["juiceshop"],
    estMinutes: 60,
    objectives: [
      { id: "o1", text: "Create two accounts and map which API calls reference object identifiers." },
      { id: "o2", text: "Test whether account A can read or modify account B's objects." },
      { id: "o3", text: "Check whether privileged functions are enforced server-side." },
      { id: "o4", text: "Document with request/response evidence and remediation." },
    ],
    skills: ["web", "hypothesis", "reporting"],
    prerequisites: ["web-01"],
    defensiveAngle: "Access-control abuse looks like normal traffic. Think about what server-side logging would make it visible.",
    seedTasks: [
      task("web03-t1", "recon", 2, "Two accounts, one ID map", {
        instruction: "Create two users. Use each normally (basket, reviews, profile) and list every API call that carries an object identifier.",
        rationale: "Object-level authorisation bugs live wherever an ID crosses the trust boundary. Mapping them first makes testing systematic.",
        deliverable: "A table of endpoints with identifiers and which account owns which IDs.",
        objectives: ["o1"],
      }),
      task("web03-t2", "analysis", 3, "Cross-account test", {
        instruction: "Using your proxy's repeater, replay account A's requests with account B's identifiers. Record what the server allows.",
        rationale: "Changing one value in an otherwise legitimate request is the cleanest possible proof of an authorisation flaw.",
        deliverable: "Requests and responses for each test, and your verdict.",
        objectives: ["o2", "o3"],
      }),
      task("web03-t3", "reporting", 2, "Evidence-led finding", {
        instruction: "Write the finding with the minimal request/response pair that proves it and a server-side remediation.",
        rationale: "Access-control findings are convincing only with clean before/after evidence.",
        deliverable: "A finding draft in Findings.",
        objectives: ["o4"],
      }),
    ],
  },

  // ───────────────────────── VULNERABILITY ANALYSIS ─────────────────────────
  {
    id: "vln-01",
    code: "VLN-01",
    title: "From Versions to Risk: Vulnerability Triage",
    track: "vuln",
    tier: 1,
    summary: "Turn enumeration data into a prioritised, evidence-backed risk register — including what's *not* exploitable.",
    briefing:
      "A version string is not a vulnerability. You'll take the services you enumerated on your lab host, map them to public advisories, check whether each advisory's **preconditions** actually hold, and build a prioritised risk register. Saying \"not applicable here\" with evidence is as valuable as finding a hit.",
    labs: ["metasploitable2"],
    estMinutes: 60,
    objectives: [
      { id: "o1", text: "Map identified service versions to public advisories." },
      { id: "o2", text: "For the top three, determine preconditions and whether they hold on this target." },
      { id: "o3", text: "Assign severity with explicit reasoning." },
      { id: "o4", text: "Identify at least one advisory that does not apply, with evidence." },
    ],
    skills: ["vuln", "interpretation", "reporting"],
    prerequisites: ["enm-01"],
    defensiveAngle: "Your risk register is the patch-priority list a defender would want.",
    seedTasks: [
      task("vln01-t1", "analysis", 2, "Research the versions", {
        instruction: "Search public exploit and advisory databases for each service version you identified. Classify every hit: remote vs. local, code execution vs. DoS vs. info disclosure, authenticated vs. not.",
        rationale: "Most hits are noise for your situation. Classification is how you cut a list of fifty to the five that matter.",
        deliverable: "A classified list of relevant advisories per service.",
        hints: ["`searchsploit <product> <version>` and the NVD; `searchsploit -x <id>` shows details without running anything."],
        objectives: ["o1"],
      }),
      task("vln01-t2", "analysis", 3, "Do the preconditions hold?", {
        instruction: "For your top three candidates, list each advisory's preconditions (configuration, module, authentication, network position) and check whether they hold on this host using evidence you already have or can gather passively.",
        rationale: "Exploitability depends on context. Checking preconditions is what separates triage from guessing.",
        deliverable: "For each: preconditions, evidence, and verdict (applies / doesn't / unknown, and what would settle it).",
        objectives: ["o2", "o4"],
      }),
      task("vln01-t3", "reporting", 2, "Risk register", {
        instruction: "Write a prioritised risk register with severity and one-line justification each.",
        rationale: "This is the artefact a client or system owner actually uses.",
        deliverable: "The register (paste it, and save it as a note).",
        objectives: ["o3"],
      }),
    ],
  },
  {
    id: "vln-02",
    code: "VLN-02",
    title: "Scanner vs. Analyst",
    track: "vuln",
    tier: 2,
    summary: "Run automated scanners against your lab and act as the analyst who validates and rejects their findings.",
    briefing:
      "Automated scanners are fast and frequently wrong. You'll run them against your lab host and be the **analyst**: validate what's real, reject what isn't, and explain why the scanner was fooled.",
    labs: ["metasploitable2", "dvwa"],
    estMinutes: 60,
    objectives: [
      { id: "o1", text: "Run a web scanner and nmap's vulnerability scripts against the target." },
      { id: "o2", text: "Manually validate at least three findings." },
      { id: "o3", text: "Identify false positives and explain the scanner's reasoning." },
      { id: "o4", text: "Produce a triaged findings list." },
    ],
    skills: ["vuln", "methodology", "interpretation"],
    prerequisites: ["vln-01"],
    defensiveAngle: "Scanner traffic is extremely distinctive — check the target's web logs for the scanner's user agent and request rate.",
    seedTasks: [
      task("vln02-t1", "analysis", 2, "Let the scanners loose (in scope)", {
        instruction: "Run nikto against the lab web server and nmap's `vuln` script category against the host. Capture both.",
        rationale: "You need raw scanner output to practise triage on.",
        deliverable: "Both outputs and your first impression of which findings look real.",
        objectives: ["o1"],
      }),
      task("vln02-t2", "analysis", 3, "Validate three", {
        instruction: "Pick three findings and validate each manually with the smallest possible test.",
        rationale: "Validation is the analyst's job — and the scanner's evidence is often thinner than its confidence.",
        deliverable: "For each: the scanner's claim, your test, and the verdict.",
        objectives: ["o2", "o3"],
      }),
      task("vln02-t3", "reporting", 2, "Triaged list", {
        instruction: "Produce the triaged list: confirmed, false positive, needs-more-info — with a reason for each.",
        rationale: "Clients pay for this judgement, not for the raw scan.",
        deliverable: "The triaged list.",
        objectives: ["o4"],
      }),
    ],
  },

  // ───────────────────────── CONTROLLED EXPLOITATION ─────────────────────────
  {
    id: "exp-01",
    code: "EXP-01",
    title: "From Finding to Proof: Controlled Validation",
    track: "exploitation",
    tier: 2,
    summary: "Prove the impact of a known vulnerability on your lab VM with minimal, fully understood action.",
    briefing:
      "In an assessment, exploitation is about **proving impact with minimal, controlled action** — not collecting shells. You'll take a vulnerability from your triage on Metasploitable 2, understand exactly what the public exploit does *before* running it, validate it only against the in-scope lab VM, capture minimal proof, and write remediation and detection notes.",
    labs: ["metasploitable2"],
    estMinutes: 75,
    objectives: [
      { id: "o1", text: "Select a vulnerability from triage and justify validating it." },
      { id: "o2", text: "Explain what the exploit/module does before running it — inputs, mechanism, risks." },
      { id: "o3", text: "Validate against the in-scope lab VM with minimal proof of impact." },
      { id: "o4", text: "Document evidence, confirm no lasting changes, and write remediation and detection notes." },
    ],
    skills: ["exploitation", "vuln", "methodology", "reporting"],
    prerequisites: ["vln-01"],
    defensiveAngle: "For the issue you validate, identify the log entry or network signature that would have revealed it.",
    seedTasks: [
      task("exp01-t1", "analysis", 2, "Choose and justify", {
        instruction: "From your triage, choose one vulnerability to validate. Explain why it's the right one: impact, reliability, and risk to the target.",
        rationale: "Real engagements have rules about what may be validated and how. The choice itself is a professional judgement.",
        deliverable: "Your choice and justification, including what could go wrong.",
        objectives: ["o1"],
      }),
      task("exp01-t2", "analysis", 3, "Understand before you run", {
        instruction: "Read the public exploit or Metasploit module for your chosen issue (`searchsploit -x`, or `info` in msfconsole). Explain what it sends, why that triggers the flaw, what options it needs and what side effects it could have.",
        rationale: "Running code you don't understand against a system is how outages happen. In a real engagement you're accountable for every packet.",
        deliverable: "A plain-language explanation of the mechanism, required options and risks.",
        objectives: ["o2"],
      }),
      task("exp01-t3", "exploitation", 3, "Controlled validation", {
        instruction: "Validate against the **in-scope lab VM only**. Collect minimal proof of impact (for example the identity and hostname you obtain), then stop. Make no changes beyond what validation requires.",
        rationale: "Minimal proof is enough to establish impact and keeps the system stable — the standard you'll be held to professionally.",
        deliverable: "The proof, the exact command or module options used, and confirmation of what (if anything) changed on the target.",
        objectives: ["o3"],
      }),
      task("exp01-t4", "reporting", 2, "Report, remediate, detect", {
        instruction: "Write the finding with evidence, remediation and a detection idea.",
        rationale: "A validated finding is only valuable if it leads to a fix.",
        deliverable: "A finding draft in Findings plus your detection idea.",
        objectives: ["o4"],
      }),
    ],
  },
  {
    id: "exp-02",
    code: "EXP-02",
    title: "Authentication Weaknesses, Tested Responsibly",
    track: "exploitation",
    tier: 2,
    summary: "Assess default and weak credentials with a targeted, rate-aware, documented approach.",
    briefing:
      "Weak and default credentials remain one of the most reliable ways into systems. You'll assess authentication on your lab host the way a professional does: **targeted, rate-aware and documented** — and finish with the systemic fix rather than just a password.",
    labs: ["metasploitable2"],
    estMinutes: 50,
    objectives: [
      { id: "o1", text: "Identify services that authenticate and their lockout/rate behaviour." },
      { id: "o2", text: "Test a short, justified list of vendor-default credentials for identified products." },
      { id: "o3", text: "Confirm any valid credential with minimal access." },
      { id: "o4", text: "Write findings with policy-level remediation." },
    ],
    skills: ["exploitation", "enumeration", "methodology", "reporting"],
    prerequisites: ["enm-01"],
    defensiveAngle: "Check the target's auth logs after your test. Would your attempts have tripped an alert?",
    seedTasks: [
      task("exp02-t1", "enumeration", 2, "Map authentication surfaces", {
        instruction: "List every service on the lab host that accepts credentials, and find out what each does on repeated failures (lockout, delay, nothing).",
        rationale: "In real engagements, careless credential testing locks out real users. Knowing lockout behaviour first is non-negotiable.",
        deliverable: "Service list with authentication type and observed failure behaviour.",
        objectives: ["o1"],
      }),
      task("exp02-t2", "exploitation", 3, "Targeted default-credential check", {
        instruction: "Build a short list of vendor-default credentials for the specific products you identified, and test them at a conservative rate. Justify every entry on your list.",
        rationale: "Targeted lists find the common failures quickly with a tiny footprint; broad brute force is slow, loud and rarely in scope.",
        deliverable: "Your list with justification, the results, and evidence of any valid credential.",
        objectives: ["o2", "o3"],
      }),
      task("exp02-t3", "reporting", 2, "Systemic remediation", {
        instruction: "Write findings that address the *cause* (default credentials shipped and never changed, no lockout) not just the symptom.",
        rationale: "Changing one password fixes one host. Policy fixes the class.",
        deliverable: "Finding drafts in Findings.",
        objectives: ["o4"],
      }),
    ],
  },
  {
    id: "exp-03",
    code: "EXP-03",
    title: "Post-Access Situational Awareness",
    track: "exploitation",
    tier: 3,
    summary: "With lab access established, understand your position systematically and turn every misconfiguration into a finding.",
    briefing:
      "After gaining access to a lab host, the job is to understand your position **without causing damage**: who am I, where am I, what can I reach, and which misconfigurations would let an attacker go further? You'll enumerate systematically, identify the most significant escalation path and explain *why* it works — validating only inside the lab — then report each issue with remediation.",
    labs: ["metasploitable2"],
    estMinutes: 75,
    objectives: [
      { id: "o1", text: "Establish identity, privileges, OS and network position." },
      { id: "o2", text: "Enumerate local misconfigurations systematically." },
      { id: "o3", text: "Identify the most significant escalation path and explain the mechanism." },
      { id: "o4", text: "Report each issue with remediation." },
    ],
    skills: ["exploitation", "enumeration", "methodology", "reporting"],
    prerequisites: ["exp-01"],
    defensiveAngle: "List the misconfigurations a hardening baseline (e.g. CIS) would have caught before you ever got access.",
    seedTasks: [
      task("exp03-t1", "post-access", 2, "Where am I?", {
        instruction: "On your lab session, establish identity, groups, OS/kernel version, network interfaces and routes, and other logged-in users.",
        rationale: "Orientation first. Everything you do next depends on these facts — and they belong at the top of your notes.",
        deliverable: "The facts with the commands that established them.",
        objectives: ["o1"],
      }),
      task("exp03-t2", "post-access", 3, "Systematic local enumeration", {
        instruction: "Enumerate local privilege-relevant configuration: sudo rights, SUID/SGID binaries, writable sensitive paths, scheduled jobs, services running as root, and credentials in readable files. Use an enumeration script only after you've done a manual pass.",
        rationale: "Scripts produce hundreds of lines. A manual pass first teaches you what matters and lets you read script output critically.",
        deliverable: "Your manual findings, then what the script added.",
        objectives: ["o2"],
      }),
      task("exp03-t3", "analysis", 3, "The most significant path", {
        instruction: "Pick the most significant escalation path you found. Explain the mechanism — why the misconfiguration grants more privilege — and validate it inside the lab with minimal proof.",
        rationale: "Explaining the mechanism is what lets you recognise the same class of issue on systems you've never seen.",
        deliverable: "The mechanism, the minimal proof, and the remediation.",
        objectives: ["o3", "o4"],
      }),
    ],
  },

  // ───────────────────────────── DEFENSE ─────────────────────────────
  {
    id: "def-01",
    code: "DEF-01",
    title: "See Yourself: Detecting Your Own Recon",
    track: "defense",
    tier: 1,
    summary: "Switch sides: instrument the lab, scan it, and design detection for what you see.",
    briefing:
      "Switch sides. You'll instrument the lab target, run your own reconnaissance, and work out **what evidence it leaves** and how a defender would catch it — then test your detection logic against a scan with different timing.",
    labs: ["metasploitable2", "homelab"],
    estMinutes: 50,
    objectives: [
      { id: "o1", text: "Capture traffic on the target side during a scan." },
      { id: "o2", text: "Identify the signatures of the scan types you used." },
      { id: "o3", text: "Write detection logic with thresholds and false-positive risks." },
      { id: "o4", text: "Test the logic against a scan with different timing." },
    ],
    skills: ["defense", "network", "interpretation"],
    prerequisites: [],
    defensiveAngle: "This is the defensive angle.",
    seedTasks: [
      task("def01-t1", "defense", 1, "Instrument the target", {
        instruction: "Start a capture on the target (or on a VM that can see its traffic), then run a SYN scan of the top 1000 ports from Kali.",
        rationale: "Defenders see the target's side. Looking from there changes what stands out.",
        deliverable: "A capture summary: packets per second, distinct destination ports, flag patterns.",
        objectives: ["o1", "o2"],
      }),
      task("def01-t2", "defense", 2, "Write the rule", {
        instruction: "Describe a detection rule for what you saw — the features, a threshold and a time window. List what would cause false positives.",
        rationale: "Good detection logic is specific about features and honest about its false positives.",
        deliverable: "Your rule and its false-positive analysis.",
        objectives: ["o3"],
      }),
      task("def01-t3", "defense", 3, "Try to slip past it", {
        instruction: "Run a slower scan (different timing, or a smaller port list spread over time). Does your rule still fire? Adjust it.",
        rationale: "Testing a detection against a variation is the only way to know its real coverage.",
        deliverable: "The result and your adjusted rule.",
        objectives: ["o4"],
      }),
    ],
  },
  {
    id: "def-02",
    code: "DEF-02",
    title: "Log Forensics: Reconstruct the Intrusion",
    track: "defense",
    tier: 2,
    summary: "Use the lab host's own logs to rebuild a timeline of your earlier activity, like an incident responder.",
    briefing:
      "After an engagement, the logs tell the story. Using the lab host's logs from **your own earlier activity**, reconstruct the timeline as an incident responder would — and find out what you did that left no trace at all.",
    labs: ["metasploitable2", "homelab"],
    estMinutes: 60,
    objectives: [
      { id: "o1", text: "Locate the relevant logs (auth, web access/error, service logs)." },
      { id: "o2", text: "Build a timeline of your earlier activity from the logs alone." },
      { id: "o3", text: "Identify actions that left no trace, and why." },
      { id: "o4", text: "Recommend logging improvements." },
    ],
    skills: ["defense", "interpretation", "reporting"],
    prerequisites: ["def-01"],
    defensiveAngle: "This is the defensive angle.",
    seedTasks: [
      task("def02-t1", "defense", 2, "Find the evidence", {
        instruction: "On the lab host, locate the logs that could contain evidence of your earlier scans, logins and web requests.",
        rationale: "Knowing where evidence lives — and that some services log nothing by default — is the foundation of IR.",
        deliverable: "The log locations and a sample relevant entry from each.",
        hints: ["Start in `/var/log` — auth, the web server's directory, and service-specific logs."],
        objectives: ["o1"],
      }),
      task("def02-t2", "defense", 3, "Timeline", {
        instruction: "Build a timeline of your activity using only log evidence. Compare it with what you actually did (your CyberLab captures are your ground truth).",
        rationale: "The gap between what happened and what was logged is the most important output of this exercise.",
        deliverable: "The timeline and the gaps.",
        objectives: ["o2", "o3"],
      }),
      task("def02-t3", "reporting", 2, "Logging recommendations", {
        instruction: "Recommend logging changes that would have closed the gaps you found.",
        rationale: "Detection starts with having the data.",
        deliverable: "Prioritised recommendations.",
        objectives: ["o4"],
      }),
    ],
  },
  {
    id: "def-03",
    code: "DEF-03",
    title: "Remediate and Verify",
    track: "defense",
    tier: 3,
    summary: "Fix findings from earlier investigations on the lab host and prove the fixes with the original technique.",
    briefing:
      "A finding isn't closed until the fix is **verified**. Take findings from your earlier investigations, remediate them on the lab host, and prove each fix using the same technique that found the issue.",
    labs: ["metasploitable2", "homelab"],
    estMinutes: 60,
    objectives: [
      { id: "o1", text: "Select two findings and plan remediation." },
      { id: "o2", text: "Apply the fixes on the lab host." },
      { id: "o3", text: "Re-test with the original method." },
      { id: "o4", text: "Document residual risk." },
    ],
    skills: ["defense", "methodology", "reporting"],
    prerequisites: ["def-01"],
    defensiveAngle: "This is the defensive angle.",
    seedTasks: [
      task("def03-t1", "planning", 2, "Plan the fixes", {
        instruction: "Pick two findings from your Investigations. For each, plan the fix and how you will verify it.",
        rationale: "A verification plan written before the fix keeps you honest.",
        deliverable: "Findings, planned fix, and verification method for each.",
        objectives: ["o1"],
      }),
      task("def03-t2", "defense", 3, "Fix and re-test", {
        instruction: "Apply the fixes and re-run the original technique. Capture both.",
        rationale: "Same method, before and after — the only convincing evidence.",
        deliverable: "Before/after evidence for each fix.",
        objectives: ["o2", "o3"],
      }),
      task("def03-t3", "reporting", 2, "Residual risk", {
        instruction: "What risk remains after your fixes, and what would address it?",
        rationale: "Remediation is rarely complete. Saying what's left is part of the job.",
        deliverable: "A residual-risk statement for each finding.",
        objectives: ["o4"],
      }),
    ],
  },

  // ───────────────────────────── CAPSTONE ─────────────────────────────
  {
    id: "cap-01",
    code: "CAP-01",
    title: "Unfamiliar System: Independent Assessment",
    track: "capstone",
    tier: 3,
    summary: "An unseen lab VM, no walkthrough. Assess it end to end and deliver a professional report.",
    briefing:
      "This is the goal: an **unfamiliar system** and no walkthrough. Import a boot-to-root lab VM you've never seen, add it to scope, and assess it end to end.\n\nThe instructor switches to **review mode**: it asks questions and reviews your reasoning, but hints are rationed. You'll deliver a report with an executive summary, findings and remediation.",
    labs: ["unknown-vm"],
    estMinutes: 240,
    objectives: [
      { id: "o1", text: "Scope and plan the assessment." },
      { id: "o2", text: "Recon and enumerate with documented reasoning." },
      { id: "o3", text: "Identify and validate vulnerabilities with minimal proof." },
      { id: "o4", text: "Deliver a report: executive summary, findings, remediation." },
    ],
    skills: ["recon", "enumeration", "vuln", "exploitation", "hypothesis", "methodology", "reporting"],
    prerequisites: ["enm-02", "vln-01", "exp-01"],
    defensiveAngle: "Include a detection and hardening section in your final report.",
    seedTasks: [
      task("cap01-t1", "planning", 3, "Plan of attack", {
        instruction: "Add the VM to scope. Write your assessment plan: phases, time boxes, what you will record, and your stop conditions.",
        rationale: "Independent work starts with a plan you can be held to.",
        deliverable: "Your plan.",
        objectives: ["o1"],
      }),
      task("cap01-t2", "recon", 4, "Recon and enumeration", {
        instruction: "Execute your recon and enumeration phases. Submit your findings and the hypotheses you will pursue.",
        rationale: "You'll be reviewed on reasoning, not just results.",
        deliverable: "Evidence, interpretation and ranked hypotheses.",
        objectives: ["o2"],
      }),
    ],
  },
];

export const MISSION_BY_ID: Record<string, Mission> = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));

import type { Drill } from "../types";

// Output-interpretation drills. Outputs are representative lab samples.
export const DRILLS: Drill[] = [
  {
    id: "dr-svc-priority",
    skill: "hypothesis",
    title: "Where do you spend the first hour?",
    context: "Version scan of a single lab host on a host-only network.",
    command: "nmap -sV -p- --min-rate 1000 192.168.56.101",
    output: `PORT     STATE SERVICE     VERSION
21/tcp   open  ftp         vsftpd 2.3.4
22/tcp   open  ssh         OpenSSH 4.7p1 Debian 8ubuntu1 (protocol 2.0)
23/tcp   open  telnet      Linux telnetd
25/tcp   open  smtp        Postfix smtpd
80/tcp   open  http        Apache httpd 2.2.8 ((Ubuntu) DAV/2)
139/tcp  open  netbios-ssn Samba smbd 3.X - 4.X (workgroup: WORKGROUP)
445/tcp  open  netbios-ssn Samba smbd 3.X - 4.X (workgroup: WORKGROUP)
3306/tcp open  mysql       MySQL 5.0.51a-3ubuntu5
5432/tcp open  postgresql  PostgreSQL DB 8.3.0 - 8.3.7
5900/tcp open  vnc         VNC (protocol 3.3)
6667/tcp open  irc         UnrealIRCd
8180/tcp open  http        Apache Tomcat/Coyote JSP engine 1.1
Service Info: Hosts: metasploitable.localdomain; OSs: Unix, Linux`,
    question: "Pick the three services you would investigate first, in order, and justify the ordering. What would you check before trusting any of these version strings?",
    rubric: [
      "Prioritises by impact × likelihood, not by port order",
      "Recognises that some versions are notably old or have well-known historical issues worth researching",
      "Notes that Samba is reported as a range — version is not yet known precisely",
      "Mentions verifying banners manually / that -sV can be wrong",
      "Considers unauthenticated network-reachable services first",
    ],
    modelAnswer:
      "A strong answer prioritises **unauthenticated, remotely reachable services with very old or notable versions** and treats every version string as a claim to verify.\n\n- **vsftpd 2.3.4 (21)** — a specific, well-known version with public history; research it and confirm the banner manually.\n- **Samba (139/445)** — nmap only gives a *range* (`3.X - 4.X`). Pin the exact version (`smb-os-discovery`, smbclient) because risk varies enormously across that range; also check for anonymous access.\n- **Tomcat (8180) / Apache 2.2.8 (80)** — web management interfaces and old web stacks are high-value; check for default manager credentials and exposed applications.\n\nAlso reasonable: UnrealIRCd (unusual on a server, research the build), VNC (protocol 3.3 is weak — check authentication), databases exposed to the network.\n\nBefore trusting versions: connect manually (`nc`, `curl -I`), look for `?` guesses in `-sV` output, and remember backports can make Debian/Ubuntu version strings misleading.",
  },
  {
    id: "dr-filtered",
    skill: "network",
    title: "Filtered, closed, and what's in between",
    context: "Scan of a host you were told is a web server behind a firewall.",
    command: "nmap -Pn -p 21,22,25,80,443,3389,8080 10.10.10.20 --reason",
    output: `PORT     STATE    SERVICE       REASON
21/tcp   filtered ftp           no-response
22/tcp   open     ssh           syn-ack ttl 63
25/tcp   filtered smtp          no-response
80/tcp   open     http          syn-ack ttl 63
443/tcp  closed   https         reset ttl 63
3389/tcp filtered ms-wbt-server no-response
8080/tcp closed   http-proxy    reset ttl 63`,
    question: "What does the mix of open, closed and filtered tell you about the host and what sits between you and it? Why did the scan need -Pn, and what does the TTL suggest?",
    rubric: [
      "Filtered = no response: a firewall dropping packets",
      "Closed = RST from the host: packet reached the host, nothing listening — so the firewall permits 443/8080 through",
      "Inference that the firewall allows some ports and drops others (allow-list behaviour)",
      "-Pn needed because host discovery probes were likely blocked",
      "TTL 63 suggests one routed hop from a Linux-like initial TTL of 64",
    ],
    modelAnswer:
      "- **Filtered (no-response)** on 21/25/3389: something is silently dropping those packets — a filtering firewall.\n- **Closed (reset)** on 443/8080: the packet *reached the host* and the host's stack answered RST. So the firewall **permits** those ports through; nothing is listening. That's useful: an allow-list exists for 22/80/443/8080, and HTTPS is allowed but not running.\n- **Open** 22/80 with `syn-ack`.\n- `-Pn` was needed because the default discovery probes (ICMP echo, TCP 443/80, timestamp) were probably dropped or unanswered, so nmap would have declared the host down.\n- **TTL 63** on replies suggests a Linux-like host (initial TTL 64) **one routed hop away** — consistent with a firewall/router between you and it. All replies share the same TTL, suggesting the RSTs come from the host itself, not the firewall.",
  },
  {
    id: "dr-gobuster",
    skill: "enumeration",
    title: "Which hit matters?",
    context: "Content discovery against a lab web server.",
    command: "gobuster dir -u http://192.168.56.101 -w /usr/share/wordlists/dirb/common.txt -x php,txt",
    output: `/.git/HEAD            (Status: 200) [Size: 23]
/.htaccess            (Status: 403) [Size: 291]
/.htpasswd            (Status: 403) [Size: 291]
/admin                (Status: 301) [Size: 318] [--> http://192.168.56.101/admin/]
/backup               (Status: 301) [Size: 319] [--> http://192.168.56.101/backup/]
/cgi-bin/             (Status: 403) [Size: 290]
/index.php            (Status: 200) [Size: 891]
/phpinfo.php          (Status: 200) [Size: 48211]
/robots.txt           (Status: 200) [Size: 32]
/server-status        (Status: 403) [Size: 299]`,
    question: "Which single result is the most significant and why? How would you verify it without changing anything on the server?",
    rubric: [
      "Identifies /.git/HEAD 200 as most significant (source code / history exposure)",
      "Explains how an exposed .git can reveal source, credentials, history",
      "Verification: fetch HEAD/config read-only and confirm contents",
      "Also notes phpinfo.php (configuration disclosure) and /backup as secondary",
      "Interprets 403s correctly (exist, forbidden) and 301 (directory)",
    ],
    modelAnswer:
      "**`/.git/HEAD` returning 200** is the most significant: an exposed Git directory can let anyone reconstruct the site's **source code and commit history**, which commonly contains credentials, config, and the logic you'd otherwise have to guess.\n\nVerify read-only: `curl -s http://…/.git/HEAD` (expect `ref: refs/heads/...`), then `/.git/config`. Tools can reconstruct the repository from there, but in an assessment you'd confirm exposure, note impact, and pull only what the rules of engagement permit.\n\nSecondary: `phpinfo.php` (48 KB of configuration, paths, module versions), `/backup/` (check for directory listing and archives), `/admin/` (an interface to map). The 403s confirm those paths exist but are blocked — `server-status` being 403 is the secure default.",
  },
  {
    id: "dr-smb-null",
    skill: "enumeration",
    title: "What did the null session give away?",
    context: "Anonymous SMB enumeration against a lab file server.",
    command: "enum4linux -a 192.168.56.101 (excerpt)",
    output: `[+] Server 192.168.56.101 allows sessions using username '', password ''

 ==================( Share Enumeration on 192.168.56.101 )==================
        Sharename       Type      Comment
        ---------       ----      -------
        print$          Disk      Printer Drivers
        tmp             Disk      oh noes!
        opt             Disk
        IPC$            IPC       IPC Service (metasploitable server (Samba 3.0.20-Debian))
//192.168.56.101/tmp    Mapping: OK Listing: OK Writing: N/A
//192.168.56.101/opt    Mapping: DENIED Listing: N/A Writing: N/A

 ==================( Password Policy Information )==================
        Minimum password length: 5
        Password history length: None
        Account Lockout Threshold: None

user:[games] rid:[0x3f2]
user:[nobody] rid:[0x1f5]
user:[msfadmin] rid:[0xbb8]
user:[user] rid:[0x458]
user:[service] rid:[0xbba]`,
    question: "List what an unauthenticated attacker has learned and rank it by how much it helps them. What single configuration change would remove most of it?",
    rubric: [
      "Exact Samba version disclosed (3.0.20) — enables precise vulnerability research",
      "Valid usernames enumerated — enables targeted credential attacks",
      "No lockout + weak min length — credential attacks are low-risk for attacker",
      "Anonymous read access to tmp share",
      "Fix: disable null sessions / restrict anonymous (restrict anonymous, map to guest = never) and upgrade",
    ],
    modelAnswer:
      "Ranked by attacker value:\n\n1. **Valid usernames + no lockout + min length 5** — together these make password guessing cheap and safe for the attacker.\n2. **Exact Samba version (3.0.20)** in the IPC$ comment — precise vulnerability research becomes trivial.\n3. **Anonymous read on `tmp`** — data exposure, and a place to look for files left by other users/processes.\n4. Share names reveal purpose (`opt`, `print$`).\n\nThe biggest single fix: **stop anonymous/null sessions** (e.g. `restrict anonymous = 2`, `map to guest = Never`) — that removes user, policy and share enumeration in one go. Then upgrade Samba and set a lockout policy.",
  },
  {
    id: "dr-tcpdump-scan",
    skill: "defense",
    title: "What is happening on this wire?",
    context: "Capture taken on a lab server's interface.",
    command: "tcpdump -nn -i eth0 'tcp[tcpflags] & (tcp-syn|tcp-rst) != 0' (excerpt)",
    output: `10:14:02.101 IP 192.168.56.50.41822 > 192.168.56.101.443: Flags [S], seq 3021, win 1024, length 0
10:14:02.101 IP 192.168.56.101.443 > 192.168.56.50.41822: Flags [R.], seq 0, ack 3022, win 0, length 0
10:14:02.102 IP 192.168.56.50.41822 > 192.168.56.101.22: Flags [S], seq 3021, win 1024, length 0
10:14:02.102 IP 192.168.56.101.22 > 192.168.56.50.41822: Flags [S.], seq 88123, ack 3022, win 5840, length 0
10:14:02.102 IP 192.168.56.50.41822 > 192.168.56.101.22: Flags [R], seq 3022, win 0, length 0
10:14:02.103 IP 192.168.56.50.41822 > 192.168.56.101.8888: Flags [S], seq 3021, win 1024, length 0
10:14:02.103 IP 192.168.56.101.8888 > 192.168.56.50.41822: Flags [R.], seq 0, ack 3022, win 0, length 0
10:14:02.104 IP 192.168.56.50.41822 > 192.168.56.101.3306: Flags [S], seq 3021, win 1024, length 0
10:14:02.104 IP 192.168.56.101.3306 > 192.168.56.50.41822: Flags [S.], seq 51234, ack 3022, win 5840, length 0
10:14:02.104 IP 192.168.56.50.41822 > 192.168.56.101.3306: Flags [R], seq 3022, win 0, length 0`,
    question: "Describe what is happening and how you know. Which ports are open? Which features would you use to detect this, and what threshold would you start with?",
    rubric: [
      "Identifies a TCP SYN (half-open) scan from .50",
      "Open ports: 22 and 3306 (SYN/ACK then client RST); 443 and 8888 closed (RST/ACK)",
      "Notes scanner fingerprints: same source port, window 1024, identical seq",
      "Detection features: many distinct dst ports from one source in short window, SYN without completed handshake",
      "Sensible threshold with false-positive consideration",
    ],
    modelAnswer:
      "A **SYN (half-open) scan** from `192.168.56.50`: one SYN per port, the client resets immediately after any SYN/ACK, never completing the handshake.\n\n- **Open:** 22 and 3306 (SYN/ACK, then the scanner's RST).\n- **Closed:** 443 and 8888 (the server answers RST/ACK).\n\nFingerprints: **constant source port (41822)**, **window 1024**, **identical sequence number** across ports — typical of a raw-packet scanner, not a normal OS stack.\n\nDetection: count **distinct destination ports per source** over a short window (e.g. >20 ports in 10 s), weighted by **half-open connections** (SYN/ACK answered by RST). False positives: load balancers' health checks, vulnerability scanners you run yourself, busy NAT gateways — maintain an allow-list.",
  },
  {
    id: "dr-authlog",
    skill: "defense",
    title: "Reconstruct the timeline",
    context: "Excerpt from /var/log/auth.log on a lab server.",
    command: "grep sshd /var/log/auth.log (excerpt)",
    output: `Dec  6 02:11:03 lab sshd[2211]: Invalid user admin from 192.168.56.50 port 50122
Dec  6 02:11:05 lab sshd[2211]: Failed password for invalid user admin from 192.168.56.50 port 50122 ssh2
Dec  6 02:11:06 lab sshd[2213]: Failed password for root from 192.168.56.50 port 50126 ssh2
Dec  6 02:11:06 lab sshd[2214]: Failed password for msfadmin from 192.168.56.50 port 50128 ssh2
Dec  6 02:11:07 lab sshd[2215]: Failed password for user from 192.168.56.50 port 50130 ssh2
Dec  6 02:11:09 lab sshd[2216]: Accepted password for user from 192.168.56.50 port 50134 ssh2
Dec  6 02:11:09 lab sshd[2216]: pam_unix(sshd:session): session opened for user user by (uid=0)
Dec  6 02:14:41 lab sudo:     user : TTY=pts/1 ; PWD=/home/user ; USER=root ; COMMAND=/bin/cat /etc/shadow
Dec  6 02:14:41 lab sudo: pam_unix(sudo:auth): authentication failure; logname=user uid=1000 euid=0 tty=/dev/pts/1 ruser= rhost=  user=user`,
    question: "Write the timeline in your own words. What is the most important event, and what would you check next as the responder?",
    rubric: [
      "Recognises password guessing across multiple usernames from one source (valid + invalid users)",
      "Identifies successful login for 'user' at 02:11:09 as the key event",
      "Notes the sudo attempt to read /etc/shadow and that it failed authentication",
      "Next steps: session activity, other sources, the 'user' account's credential, lateral movement, sudoers",
      "Notes the attacker learned which usernames exist (invalid vs failed)",
    ],
    modelAnswer:
      "**Timeline**\n- 02:11:03–07 — rapid password guessing from **192.168.56.50** across `admin` (invalid user), `root`, `msfadmin`, `user`.\n- **02:11:09 — successful password login as `user`** ← the critical event: credentials were guessed.\n- 02:14:41 — `user` tries `sudo cat /etc/shadow`; sudo **authentication fails**, so the attempt to read password hashes did not succeed (this time).\n\n**Next:** contain (disable/reset `user`, block the source), review everything that session did (shell history, process accounting, other logs from 02:11–now), check for persistence (authorized_keys, cron), check the same source against other hosts, and ask why password auth and a guessable password were allowed. Also note `Invalid user` vs `Failed password` told the attacker which accounts exist.",
  },
  {
    id: "dr-nikto",
    skill: "vuln",
    title: "Triage the scanner",
    context: "nikto against a lab web server.",
    command: "nikto -h http://192.168.56.101 (excerpt)",
    output: `+ Server: Apache/2.2.8 (Ubuntu) DAV/2
+ /: Retrieved x-powered-by header: PHP/5.2.4-2ubuntu5.10.
+ /: The anti-clickjacking X-Frame-Options header is not present.
+ /: The X-Content-Type-Options header is not set.
+ Apache/2.2.8 appears to be outdated (current is at least Apache/2.4.54).
+ /index: Uncommon header 'tcn' found, with contents: list.
+ /: HTTP TRACE method is active which suggests the host is vulnerable to XST.
+ /phpinfo.php: Output from the phpinfo() function was found.
+ /doc/: Directory indexing found.
+ /phpMyAdmin/: phpMyAdmin directory found.
+ /test/: Directory indexing found.
+ /icons/README: Apache default file found.`,
    question: "Sort these into: likely significant, worth verifying, and mostly noise. Justify each bucket in one line. Which two would you verify first and how?",
    rubric: [
      "Significant: phpMyAdmin exposed, phpinfo disclosure, outdated Apache/PHP (as research leads)",
      "Verify: directory indexing contents, TRACE (low real-world impact)",
      "Noise/low: missing headers on a lab app, icons/README, tcn header",
      "Understands 'outdated' ≠ vulnerable without specifics; backports",
      "Concrete manual verification steps",
    ],
    modelAnswer:
      "**Likely significant:** `/phpMyAdmin/` (a database admin interface reachable from the network — check for default/weak credentials and version); `phpinfo.php` (full configuration disclosure — paths, modules, sometimes secrets); PHP 5.2.4 / Apache 2.2.8 (very old — strong *research leads*, not findings on their own).\n\n**Verify:** `/doc/` and `/test/` directory indexing (impact depends entirely on what's listed); TRACE (real-world XST risk is low in modern browsers; report as low).\n\n**Mostly noise:** missing X-Frame-Options / X-Content-Type-Options (hardening, low), `tcn` header (content negotiation), `/icons/README` (default file).\n\nVerify first: browse `/phpMyAdmin/` (version, login page, auth behaviour) and read what `phpinfo.php` exposes. Then look at the indexed directories' contents.",
  },
  {
    id: "dr-headers",
    skill: "web",
    title: "What do these headers reveal?",
    context: "Response to a login request against a lab web app.",
    command: "curl -si -X POST http://127.0.0.1:8080/login.php -d 'username=admin&password=password&Login=Login'",
    output: `HTTP/1.1 302 Found
Date: Sun, 06 Dec 2026 10:02:11 GMT
Server: Apache/2.4.25 (Debian)
X-Powered-By: PHP/7.0.30
Set-Cookie: PHPSESSID=9n1ffcv0aqf3v5k2h1shbm4d72; path=/
Set-Cookie: security=low
Expires: Thu, 19 Nov 1981 08:52:00 GMT
Cache-Control: no-store, no-cache, must-revalidate
Location: index.php
Content-Length: 0`,
    question: "What does this response tell you about the application and its session handling? Name every weakness you can justify and one that you can't yet confirm.",
    rubric: [
      "302 to index.php suggests successful login",
      "Session cookie lacks HttpOnly, Secure and SameSite",
      "Plain HTTP — credentials and session in cleartext",
      "Version disclosure (Server, X-Powered-By)",
      "'security=low' cookie is client-controlled — possible trust of client-side setting (needs verification)",
      "Session fixation / rotation can't be confirmed from one response",
    ],
    modelAnswer:
      "- **302 → index.php** after posting credentials: very likely a **successful login** (compare with a failed one to be sure).\n- **Session cookie without `HttpOnly`, `Secure` or `SameSite`**: readable by JavaScript (raises XSS impact), sent over HTTP, and sent cross-site.\n- **Plain HTTP**: credentials and session ID travel in cleartext.\n- **Version disclosure**: `Server` and `X-Powered-By` give exact Apache/PHP versions.\n- **`security=low` cookie**: an application setting stored client-side. If the server trusts it, any user can lower security — **can't confirm** without testing whether changing it changes behaviour.\n- Also unconfirmed: whether the session ID is **rotated at login** (session fixation) — you'd need the pre-login cookie to compare.",
  },
  {
    id: "dr-searchsploit",
    skill: "vuln",
    title: "Which result is actually relevant?",
    context: "Researching a service found during enumeration.",
    command: "searchsploit samba 3.0",
    output: `------------------------------------------------------------------------------- ---------------------------
 Exploit Title                                                                 |  Path
------------------------------------------------------------------------------- ---------------------------
Samba 3.0.10 (OSX) - 'lsa_io_trans_names' Heap Overflow (Metasploit)           | osx/remote/16875.rb
Samba 3.0.10 < 3.3.5 - Format String / Security Bypass                         | multiple/remote/10095.txt
Samba 3.0.20 < 3.0.25rc3 - 'Username' map script' Command Execution (Metasploit)| unix/remote/16320.rb
Samba 3.0.21 < 3.0.24 - LSA trans names Heap Overflow (Metasploit)             | linux/remote/9950.rb
Samba 3.0.24 (Linux) - 'lsa_io_trans_names' Heap Overflow (Metasploit)         | linux/remote/16859.rb
Samba 3.0.24 (Solaris) - 'lsa_io_trans_names' Heap Overflow (Metasploit)       | solaris/remote/16329.rb
Samba 3.0.27a - 'send_mailslot()' Remote Buffer Overflow                       | linux/dos/4732.c
Samba 3.0.29 (Client) - 'receive_smb_raw()' Buffer Overflow (PoC)              | multiple/dos/5712.c
------------------------------------------------------------------------------- ---------------------------`,
    question: "The target runs Samba 3.0.20-Debian on Linux. Which entries are plausibly relevant, which are not, and what would you read or check before considering any of them?",
    rubric: [
      "Selects the 3.0.20 < 3.0.25rc3 username map script entry as the version-matching candidate",
      "Rejects OSX/Solaris platform-specific and client-side entries; DoS as out of normal scope",
      "Notes version range boundaries and Debian backport caveat",
      "Mentions configuration preconditions (e.g. a feature must be enabled)",
      "Reads the exploit/module source/info before any use; considers impact and stability",
    ],
    modelAnswer:
      "**Plausibly relevant:** *Samba 3.0.20 < 3.0.25rc3 – 'Username map script' Command Execution* — the version range includes 3.0.20 and the platform is Unix. The LSA heap overflow for **3.0.21 < 3.0.24** does *not* include 3.0.20 by its title.\n\n**Not relevant:** OSX and Solaris builds (wrong platform), the **client**-side bug (you're attacking a server), and DoS entries (rarely in scope, risky).\n\n**Before considering any:** read the advisory/module (`searchsploit -x`, `info` in msfconsole) to learn its **preconditions** — e.g. whether a specific configuration option must be set — and whether Debian backported a fix (distro version strings can lie). Then assess stability and impact against your rules of engagement.",
  },
  {
    id: "dr-sudo",
    skill: "reporting",
    title: "Turn an observation into a finding",
    context: "Local enumeration on a lab host after obtaining a low-privileged session.",
    command: "id; sudo -l",
    output: `uid=1001(svc_backup) gid=1001(svc_backup) groups=1001(svc_backup)
Matching Defaults entries for svc_backup on lab02:
    env_reset, mail_badpass, secure_path=/usr/local/sbin\\:/usr/local/bin\\:/usr/sbin\\:/usr/bin\\:/sbin\\:/bin

User svc_backup may run the following commands on lab02:
    (root) NOPASSWD: /usr/bin/tar
    (root) NOPASSWD: /usr/bin/rsync /srv/backup/* /mnt/nas/`,
    question: "Write this up as a finding: title, severity, description, evidence, impact and remediation. Why is this a problem even though the commands look like ordinary backup tools?",
    rubric: [
      "Recognises that general-purpose binaries with root sudo can execute arbitrary commands / read any file",
      "Notes unrestricted tar (no argument restriction) vs constrained rsync — and that wildcards weaken restrictions",
      "Assigns high severity (local privilege escalation to root) with justification",
      "Remediation: least privilege — dedicated root-owned wrapper script, restrict arguments, remove NOPASSWD, avoid wildcards",
      "Evidence and clear, actionable finding structure",
    ],
    modelAnswer:
      "**Title:** Unrestricted sudo rights to general-purpose binaries allow privilege escalation to root\n**Severity:** High (local privilege escalation; requires an existing low-privileged session)\n\n**Description:** `svc_backup` can run `/usr/bin/tar` as root **with any arguments** and no password. Many general-purpose utilities (tar, rsync, find, vim…) can read/write arbitrary files or execute commands through their options, so root-level use of them is effectively root access. The rsync rule is constrained by path, but the `*` wildcard can allow additional arguments to be injected.\n\n**Evidence:** output of `id` and `sudo -l` above (include timestamp and host).\n\n**Impact:** Anyone controlling `svc_backup` (or its credentials) can become root on `lab02`.\n\n**Remediation:** Replace both rules with a **root-owned, non-writable wrapper script** that performs the exact backup with fixed arguments; grant sudo only to that script; avoid wildcards in sudoers; review whether the backup needs root at all (use read-only group access instead). Verify with `sudo -l` afterwards.",
  },
  {
    id: "dr-ftp-capture",
    skill: "interpretation",
    title: "Read the stream",
    context: "ASCII view of a capture on a lab segment.",
    command: "tcpdump -nn -A -r lab.pcap 'port 21' (excerpt)",
    output: `10:21:14.330 IP 192.168.56.101.21 > 192.168.56.50.40412: Flags [P.], length 20
220 (vsFTPd 2.3.4)
10:21:16.802 IP 192.168.56.50.40412 > 192.168.56.101.21: Flags [P.], length 14
USER msfadmin
10:21:16.803 IP 192.168.56.101.21 > 192.168.56.50.40412: Flags [P.], length 34
331 Please specify the password.
10:21:18.517 IP 192.168.56.50.40412 > 192.168.56.101.21: Flags [P.], length 14
PASS msfadmin
10:21:18.561 IP 192.168.56.101.21 > 192.168.56.50.40412: Flags [P.], length 23
230 Login successful.
10:21:20.104 IP 192.168.56.50.40412 > 192.168.56.101.21: Flags [P.], length 6
PWD
10:21:20.105 IP 192.168.56.101.21 > 192.168.56.50.40412: Flags [P.], length 32
257 "/home/msfadmin"`,
    question: "Walk through the exchange. What did a passive observer learn, and which parts of what they learned would still be visible if this were FTPS?",
    rubric: [
      "Correctly reads banner, USER/PASS, 331/230 codes, PWD/257",
      "Observer learned server version, valid credentials, successful auth, home directory",
      "Credentials reused as username=password pattern noted",
      "With FTPS (explicit TLS) the banner and possibly AUTH TLS negotiation remain visible, credentials/commands encrypted; metadata (IPs, timing, sizes) visible",
      "Remediation awareness: SFTP/FTPS, disable cleartext auth",
    ],
    modelAnswer:
      "Server banner `220 (vsFTPd 2.3.4)` → client sends `USER msfadmin` → `331` asks for password → `PASS msfadmin` → **`230 Login successful`** → `PWD` → `257 \"/home/msfadmin\"`.\n\nA passive observer learned: the **exact server version**, **valid credentials** (and that username = password — a pattern worth trying elsewhere), that authentication succeeded, and the user's home path.\n\nWith **explicit FTPS**, the initial `220` banner and the `AUTH TLS` negotiation are typically still cleartext, but USER/PASS and commands are encrypted. Metadata stays visible either way: IPs, ports, timing, sizes. Better still: replace FTP with SFTP.",
  },
  {
    id: "dr-scan-critique",
    skill: "methodology",
    title: "Critique a teammate's approach",
    context: "A teammate's shell history from the first 20 minutes of a lab assessment. Scope: 192.168.56.0/24.",
    command: "history | tail -6",
    output: ` 101  nmap -A -T5 192.168.0.0/16
 102  nmap -A -T5 192.168.56.0/24 -oN scan.txt
 103  searchsploit apache
 104  msfconsole -q -x "use exploit/multi/http/...; set RHOSTS 192.168.56.0/24; run"
 105  nikto -h 192.168.56.1
 106  cat scan.txt | grep open`,
    question: "Review this as a senior tester would. List the problems in order of seriousness and say what the teammate should have done instead.",
    rubric: [
      "Most serious: scanning 192.168.0.0/16 — far outside the authorised /24",
      "Running an exploit module against an entire range without validation or target selection",
      "192.168.56.1 is likely the host/gateway (hypervisor host) — probably not a target",
      "-A -T5 as a first move: noisy, slow over large ranges, -T5 can drop accuracy",
      "Unfocused research (searchsploit apache without version); reading results after acting",
      "Better: verify scope, discovery → targeted scans → version verification → research → validated, single-target testing",
    ],
    modelAnswer:
      "In order of seriousness:\n\n1. **`192.168.0.0/16` is out of scope** — 256× the authorised range. In a real engagement this is a contract breach. Stop and report it.\n2. **Exploit module against the whole /24** without knowing which hosts run the service or understanding the module — risks crashing systems, including the hypervisor host.\n3. **`nikto -h 192.168.56.1`** — `.1` on a host-only network is usually the *host machine*, not a target. Confirm before testing.\n4. **`-A -T5` as the first scan** — noisy, slow on large ranges, and T5 trades accuracy for speed.\n5. **Research before reading results** — `searchsploit apache` with no version, and grepping the scan *after* exploiting.\n\nInstead: confirm scope and interface → host discovery → targeted port/version scans per live host → verify versions → research specific versions → validate one issue on one host with understanding → document.",
  },
];

export const DRILL_BY_ID: Record<string, Drill> = Object.fromEntries(DRILLS.map((d) => [d.id, d]));

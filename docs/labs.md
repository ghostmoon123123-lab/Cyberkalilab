# Lab targets

Every practical exercise runs against systems you own. The recommended setup is an **isolated host-only network**: Kali and the target VMs share a virtual network with no route to your LAN or the internet. Web labs run as Docker containers bound to `127.0.0.1` on Kali.

```
             host-only 192.168.56.0/24  (no NAT, no bridge)
   ┌───────────────┐      ┌────────────────────┐      ┌────────────────┐
   │ Kali   .56.10 │──────│ vboxnet0 / vmnet1  │──────│ target .56.101 │
   │ docker        │      └────────────────────┘      └────────────────┘
   │  :3000 juice  │
   │  :8080 dvwa   │
   └───────────────┘
```

Add the network to **Scope & Lab**, attest, and enable loopback for the containers.

## Metasploitable 2

*Vulnerable Linux VM* — Rapid7's intentionally vulnerable Ubuntu VM. Dozens of outdated services — ideal for enumeration, triage and controlled validation.

1. Download Metasploitable 2 from Rapid7 / SourceForge and import it into VirtualBox or VMware.
2. Attach **both** Kali and Metasploitable to a **host-only** network (e.g. `vboxnet0`, `192.168.56.0/24`). Never bridge it to your LAN — it is deliberately insecure.
3. Boot it, log in on the console (`msfadmin` / `msfadmin`) and run `ip a` to note its address.
4. Add that address (or the host-only CIDR) to **Scope & Lab** in CyberLab and attest that you own the lab.

Example scope: `192.168.56.0/24`

## OWASP Juice Shop

*Vulnerable web app (Docker)* — A modern Angular + REST API shop riddled with OWASP Top 10 flaws. Best for web mapping, access control and API testing.

1. On Kali: `sudo apt install docker.io` (if needed), then
   `docker run --rm -p 127.0.0.1:3000:3000 bkimminich/juice-shop`
2. Binding to `127.0.0.1` keeps it off your network. Browse to `http://127.0.0.1:3000`.
3. Loopback is in scope by default in CyberLab; add `juice.lab` too if you map a hostname in `/etc/hosts`.

Example scope: `127.0.0.1`

## DVWA

*Vulnerable web app (Docker)* — Damn Vulnerable Web Application — classic PHP vulnerabilities at selectable security levels, with source you can read side by side.

1. `docker run --rm -p 127.0.0.1:8080:80 vulnerables/web-dvwa`
2. Browse to `http://127.0.0.1:8080`, log in (`admin` / `password`), click **Create / Reset Database**.
3. Set **DVWA Security** to *Low* to start. Use *View Source* to compare levels.

Example scope: `127.0.0.1`

## Your lab network

*Owned VMs on an isolated network* — Any VMs you own and control (Ubuntu server, Windows eval VM, pfSense…) on a host-only or internal network.

1. Create an isolated virtual network (host-only / internal) — no route to your home LAN or the internet is ideal.
2. Deploy the VMs you want to study; you need console access to them for the defensive missions.
3. Add the network CIDR to Scope & Lab.

Example scope: `10.10.10.0/24`

## Unfamiliar boot-to-root VM

*Unseen lab VM (e.g. VulnHub)* — A deliberately vulnerable VM you have never seen and have not read a walkthrough for. Used for the capstone.

1. Pick a boot-to-root VM from VulnHub (or a similar source) that you have not done before. Do not read write-ups.
2. Import it on your host-only network, find its address from the hypervisor's DHCP leases or a discovery sweep of the host-only CIDR.
3. Add its address to scope before you touch it.

Example scope: `192.168.56.0/24`


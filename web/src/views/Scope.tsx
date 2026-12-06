import { useState } from "react";
import { Plus, ShieldCheck, ShieldAlert, Trash2 } from "lucide-react";
import type { ScopeConfig, ScopeVerdict } from "../../../shared/types";
import { api } from "../api";
import { fmtDate, useApp } from "../state";
import { Markdown, Panel } from "../ui";

export function Scope() {
  const { boot, refreshBoot, toast } = useApp();
  const scope = boot.scope;
  const [entries, setEntries] = useState(scope.entries.map((e) => ({ value: e.value, label: e.label })));
  const [attest, setAttest] = useState(scope.attested);
  const [loopback, setLoopback] = useState(scope.allowLoopback);
  const [saving, setSaving] = useState(false);
  const [cmd, setCmd] = useState("nmap -sV -p- 192.168.56.101");
  const [verdict, setVerdict] = useState<ScopeVerdict | null>(null);
  const [lab, setLab] = useState(boot.catalog.labs[0]?.id);

  const changed = entries.map((e) => e.value.trim()).sort().join("|") !== scope.entries.map((e) => e.value).sort().join("|");
  const dirty = changed || attest !== scope.attested || loopback !== scope.allowLoopback || entries.some((e, i) => e.label !== scope.entries[i]?.label);

  async function save() {
    setSaving(true);
    try {
      const clean = entries.filter((e) => e.value.trim());
      await api.put<ScopeConfig>("/scope", { entries: clean, attested: attest, reattest: attest, allowLoopback: loopback });
      await refreshBoot();
      toast(attest && clean.length ? "Scope saved and attested" : "Scope saved — not attested, practical work is blocked", "info");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function test() {
    setVerdict(await api.post<ScopeVerdict>("/scope/check", { command: cmd }));
  }

  const selectedLab = boot.catalog.labs.find((l) => l.id === lab);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="label">Rules of engagement</div>
          <h1>Scope &amp; Lab</h1>
          <p>
            Every practical exercise is restricted to the targets you list here. The bridge refuses commands that name anything else, captures
            mentioning outside addresses are flagged, and the instructor won't guide work against them.
          </p>
        </div>
      </div>

      <div className="grid g-12">
        <div className="span-7 stack" style={{ gap: 14, alignContent: "start" }}>
          <Panel
            title="Authorised targets"
            meta={
              scope.attested ? (
                <span className="badge ok">
                  <ShieldCheck size={12} /> attested {scope.attestedAt && fmtDate(scope.attestedAt)}
                </span>
              ) : (
                <span className="badge crit">
                  <ShieldAlert size={12} /> not attested
                </span>
              )
            }
          >
            <div className="stack" style={{ gap: 8 }}>
              {entries.map((e, i) => (
                <div key={i} className="row" style={{ gap: 8 }}>
                  <input
                    className="input mono"
                    style={{ flex: "0 0 240px" }}
                    placeholder="192.168.56.0/24, 10.10.10.5-20, *.lab"
                    value={e.value}
                    onChange={(ev) => setEntries(entries.map((x, j) => (j === i ? { ...x, value: ev.target.value } : x)))}
                  />
                  <input
                    className="input"
                    placeholder="Label (e.g. Metasploitable2 host-only)"
                    value={e.label}
                    onChange={(ev) => setEntries(entries.map((x, j) => (j === i ? { ...x, label: ev.target.value } : x)))}
                  />
                  <button className="btn icon ghost danger" title="Remove" onClick={() => setEntries(entries.filter((_, j) => j !== i))}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              <div>
                <button className="btn sm" onClick={() => setEntries([...entries, { value: "", label: "" }])}>
                  <Plus size={13} /> Add target
                </button>
              </div>
              <div className="hint">Accepts single IPs, CIDR (/16 or narrower recommended), last-octet ranges (10.0.0.5-20), wildcards (10.0.0.*) and hostnames (dvwa.lab, *.lab).</div>
            </div>

            <div className="divider" />

            <label className="row" style={{ gap: 10, alignItems: "flex-start", cursor: "pointer" }}>
              <input type="checkbox" checked={loopback} onChange={(e) => setLoopback(e.target.checked)} style={{ marginTop: 3 }} />
              <span>
                <b>Allow loopback</b>
                <div className="hint">For containers on this Kali box (Juice Shop on 127.0.0.1:3000, DVWA on :8080). Doesn't need attestation.</div>
              </span>
            </label>

            <div className="callout" style={{ marginTop: 14 }}>
              <label className="row" style={{ gap: 10, alignItems: "flex-start", cursor: "pointer" }}>
                <input type="checkbox" checked={attest} onChange={(e) => setAttest(e.target.checked)} style={{ marginTop: 3 }} />
                <span style={{ fontSize: 13 }}>{scope.attestation}</span>
              </label>
              {changed && scope.attested && <div className="hint amber" style={{ marginTop: 8 }}>The target list changed — saving requires you to attest again.</div>}
            </div>

            <div className="row" style={{ marginTop: 14 }}>
              <span className="spacer" />
              <button className="btn primary" onClick={save} disabled={!dirty || saving}>
                Save scope
              </button>
            </div>
          </Panel>

          <Panel title="Scope tester">
            <div className="row" style={{ gap: 8 }}>
              <input className="input mono" value={cmd} onChange={(e) => setCmd(e.target.value)} onKeyDown={(e) => e.key === "Enter" && test()} />
              <button className="btn" onClick={test}>
                Check
              </button>
            </div>
            <div className="hint" style={{ marginTop: 6 }}>
              Same engine the bridge uses before executing. Tests the saved scope.
            </div>
            {verdict && (
              <div className={`callout ${verdict.status === "out-of-scope" ? "crit" : verdict.status === "in-scope" ? "ok" : ""}`} style={{ marginTop: 12 }}>
                <div className="mono" style={{ fontWeight: 600, textTransform: "uppercase", fontSize: 12 }}>
                  {verdict.status}
                </div>
                {verdict.targets.length > 0 && <div className="mono" style={{ fontSize: 12, marginTop: 4 }}>targets: {verdict.targets.join(", ")}</div>}
                {verdict.reasons.map((r, i) => (
                  <div key={i} style={{ fontSize: 12.5, marginTop: 4 }}>
                    {r}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>

        <div className="span-5">
          <Panel title="Lab guide" flush>
            <div className="row wrap" style={{ margin: 12, gap: 6 }}>
              {boot.catalog.labs.map((l) => (
                <button key={l.id} className={`btn sm ${lab === l.id ? "" : "ghost"}`} onClick={() => setLab(l.id)}>
                  {l.name}
                </button>
              ))}
            </div>
            {selectedLab && (
              <div style={{ padding: "0 16px 16px" }}>
                <div className="label">{selectedLab.kind}</div>
                <p className="ink1" style={{ fontSize: 13, margin: "4px 0 10px" }}>
                  {selectedLab.description}
                </p>
                <Markdown>{selectedLab.setup}</Markdown>
                <div className="row" style={{ marginTop: 10 }}>
                  <span className="mono dim" style={{ fontSize: 12 }}>
                    example scope: {selectedLab.exampleScope}
                  </span>
                  <span className="spacer" />
                  <button
                    className="btn sm"
                    onClick={() => {
                      if (!entries.some((e) => e.value === selectedLab.exampleScope)) setEntries([...entries, { value: selectedLab.exampleScope, label: selectedLab.name }]);
                    }}
                  >
                    <Plus size={12} /> Add to targets
                  </button>
                </div>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

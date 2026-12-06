import { useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, ChevronDown, ChevronUp, Copy, ShieldAlert, ShieldCheck } from "lucide-react";
import type { Capture, SkillId, Severity } from "../../shared/types";
import { levelFor } from "../../shared/catalog/foundation";
import { fmtTime, timeAgo, useApp } from "./state";

export function Panel(props: { title?: ReactNode; meta?: ReactNode; children: ReactNode; flush?: boolean; className?: string }) {
  return (
    <section className={`panel ${props.className ?? ""}`}>
      {props.title !== undefined && (
        <header className="panel-head">
          <span className="label">{props.title}</span>
          {props.meta && <div className="meta">{props.meta}</div>}
        </header>
      )}
      <div className={`panel-body ${props.flush ? "flush" : ""}`}>{props.children}</div>
    </section>
  );
}

export function Markdown({ children }: { children: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{ a: ({ node: _n, ...p }) => <a {...p} target="_blank" rel="noreferrer noopener" /> }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <b>{title}</b>
      {children}
    </div>
  );
}

export function Meter({ name, value, title }: { name: string; value: number; title?: string }) {
  const lvl = levelFor(value);
  return (
    <div className="meter" title={title ?? `${name}: ${value}/100 · ${lvl.label}`}>
      <div className="meter-name">{name}</div>
      <div className="meter-track" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={name}>
        <div className="meter-fill" style={{ width: `${Math.max(1.5, value)}%` }} />
        <div className="ticks" />
      </div>
      <div className="meter-val num">
        {value}
        <span>{lvl.short}</span>
      </div>
    </div>
  );
}

export function SkillMatrix({ skills }: { skills: Record<SkillId, number> }) {
  const { boot } = useApp();
  const domain = boot.catalog.skills.filter((s) => s.kind === "domain");
  const core = boot.catalog.skills.filter((s) => s.kind === "core");
  return (
    <div className="grid" style={{ gridTemplateColumns: "1fr", gap: 14 }}>
      <div>
        <div className="label" style={{ marginBottom: 4 }}>
          Domains
        </div>
        {domain.map((s) => (
          <Meter key={s.id} name={s.label} value={skills[s.id]} title={`${s.label} — ${s.description}`} />
        ))}
      </div>
      <div>
        <div className="label" style={{ marginBottom: 4 }}>
          Core competencies
        </div>
        {core.map((s) => (
          <Meter key={s.id} name={s.label} value={skills[s.id]} title={`${s.label} — ${s.description}`} />
        ))}
      </div>
    </div>
  );
}

export function Pips({ value, max = 5 }: { value: number; max?: number }) {
  return (
    <span className="pips" title={`Difficulty ${value}/${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <i key={i} className={`pip ${i < value ? "on" : ""}`} />
      ))}
    </span>
  );
}

export const UNDERSTANDING_LABEL = ["Not yet", "Misconceptions", "Partial", "Solid", "Expert"];

export function UnderstandingBar({ value }: { value: number }) {
  return (
    <span className="row" style={{ gap: 8 }} title={`Understanding ${value}/4`}>
      <span className="understanding">
        {[1, 2, 3, 4].map((i) => (
          <i key={i} className={i <= value ? "on" : ""} />
        ))}
      </span>
      <span className="mono" style={{ fontSize: 11, color: "var(--ink-1)" }}>
        {UNDERSTANDING_LABEL[value]}
      </span>
    </span>
  );
}

export function SeverityTag({ severity }: { severity: Severity }) {
  return <span className={`sev ${severity}`}>{severity}</span>;
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className={`btn sm ${label ? "" : "icon"} ghost`}
      title="Copy"
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
    >
      {done ? <Check size={13} /> : <Copy size={13} />}
      {label}
    </button>
  );
}

export function ScopeBadge({ capture }: { capture: Capture }) {
  const s = capture.scope.status;
  if (s === "out-of-scope")
    return (
      <span className="badge crit" title={capture.scope.reasons.join("\n")}>
        <ShieldAlert size={11} /> out of scope
      </span>
    );
  if (s === "in-scope")
    return (
      <span className="badge ok" title={capture.scope.targets.join(", ")}>
        <ShieldCheck size={11} /> in scope
      </span>
    );
  return null;
}

export function CaptureCard(props: {
  capture: Capture;
  selected?: boolean;
  onToggle?: () => void;
  actions?: ReactNode;
  compact?: boolean;
}) {
  const c = props.capture;
  const [expanded, setExpanded] = useState(false);
  const blocked = c.scope.status === "out-of-scope";
  const lines = c.output.split("\n").length;
  return (
    <div className={`term ${props.selected ? "selected" : ""} ${blocked ? "blocked" : ""} ${expanded ? "expanded" : ""}`}>
      <div className="term-head">
        {props.onToggle && (
          <label className="checkbox" title={blocked ? "Out-of-scope output can't be submitted" : "Attach to submission"}>
            <input type="checkbox" checked={!!props.selected} disabled={blocked} onChange={props.onToggle} />
          </label>
        )}
        <div className="term-cmd">
          <span className="prompt">{c.command ? "$" : "#"}</span>
          {c.command ?? c.label ?? "output"}
        </div>
        <div className="term-meta">
          <ScopeBadge capture={c} />
          {c.exitCode !== null && <span className={c.exitCode === 0 ? "" : "crit"}>exit {c.exitCode}</span>}
          <span title={new Date(c.createdAt).toLocaleString()}>
            {c.source} · {fmtTime(c.createdAt)}
          </span>
          {lines > 18 && (
            <button className="btn sm icon ghost" onClick={() => setExpanded(!expanded)} title={expanded ? "Collapse" : "Expand"}>
              {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          )}
          <CopyButton text={c.output} />
          {props.actions}
        </div>
      </div>
      {!props.compact && <pre>{c.output || "(no output)"}</pre>}
      {blocked && <div className="term-foot">Targets outside your authorised scope: {c.scope.outOfScope.join(", ")}. The instructor won't analyse it.</div>}
      {!blocked && c.outputWarnings.length > 0 && (
        <div className="term-foot" style={{ color: "var(--amber)", background: "var(--amber-dim)" }}>
          Output mentions addresses outside scope: {c.outputWarnings.join(", ")} — don't pursue them.
        </div>
      )}
    </div>
  );
}

export function LastSeen({ iso }: { iso: string | null }) {
  return <span>{timeAgo(iso)}</span>;
}

export function Tabs<T extends string>(props: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode; count?: number }[] }) {
  return (
    <div className="tabs" role="tablist">
      {props.items.map((t) => (
        <button key={t.id} role="tab" aria-selected={props.value === t.id} className={`tab ${props.value === t.id ? "active" : ""}`} onClick={() => props.onChange(t.id)}>
          {t.label}
          {t.count !== undefined && <span className="count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

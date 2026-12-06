import { useEffect, useState, type ReactNode } from "react";
import {
  BookOpenText,
  Crosshair,
  FileStack,
  GaugeCircle,
  MessagesSquare,
  Radar,
  ScanLine,
  ShieldCheck,
  TerminalSquare,
  UserRound,
} from "lucide-react";
import { AppProvider, timeAgo, useApp, type Route } from "./state";
import { Dashboard } from "./views/Dashboard";
import { Missions } from "./views/Missions";
import { Workspace } from "./views/Workspace";
import { Investigations } from "./views/Investigations";
import { Notes } from "./views/Notes";
import { Instructor } from "./views/Instructor";
import { DrillView } from "./views/Drill";
import { Bridge } from "./views/Bridge";
import { Scope } from "./views/Scope";
import { ProfileView } from "./views/Profile";

const NAV: { section: string; items: { route: Route; label: string; icon: ReactNode; key: string }[] }[] = [
  {
    section: "Operations",
    items: [
      { route: { name: "dashboard" }, label: "Ops Center", icon: <GaugeCircle size={16} />, key: "1" },
      { route: { name: "missions" }, label: "Missions", icon: <Crosshair size={16} />, key: "2" },
      { route: { name: "investigations" }, label: "Investigations", icon: <FileStack size={16} />, key: "3" },
      { route: { name: "drill" }, label: "Drills", icon: <ScanLine size={16} />, key: "4" },
    ],
  },
  {
    section: "Knowledge",
    items: [
      { route: { name: "instructor" }, label: "Instructor", icon: <MessagesSquare size={16} />, key: "5" },
      { route: { name: "notes" }, label: "Field Notes", icon: <BookOpenText size={16} />, key: "6" },
    ],
  },
  {
    section: "Environment",
    items: [
      { route: { name: "bridge" }, label: "Kali Bridge", icon: <TerminalSquare size={16} />, key: "7" },
      { route: { name: "scope" }, label: "Scope & Lab", icon: <ShieldCheck size={16} />, key: "8" },
      { route: { name: "profile" }, label: "Operator Profile", icon: <UserRound size={16} />, key: "9" },
    ],
  },
];

function isActive(current: Route, target: Route) {
  if (target.name === "missions") return current.name === "missions" || current.name === "mission";
  return current.name === target.name;
}

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="clock">
      <b>{now.toISOString().slice(11, 16)}</b> UTC · {now.toLocaleDateString(undefined, { weekday: "short", day: "2-digit", month: "short" })}
    </span>
  );
}

function Rail() {
  const { route, go, boot } = useApp();
  const bridgeFresh = boot.bridge.lastSeen && Date.now() - new Date(boot.bridge.lastSeen).getTime() < 15 * 60_000;
  const scopeReady = boot.scope.attested && boot.scope.entries.length > 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (!e.altKey || el.tagName === "INPUT" || el.tagName === "TEXTAREA") return;
      const item = NAV.flatMap((s) => s.items).find((i) => i.key === e.key);
      if (item) {
        e.preventDefault();
        go(item.route);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  return (
    <aside className="rail">
      <div className="brand">
        <span className="brand-mark" />
        <span className="brand-name">CYBERLAB</span>
        <span className="brand-sub">KALI</span>
      </div>
      <nav className="nav" aria-label="Main">
        {NAV.map((s) => (
          <div key={s.section}>
            <div className="nav-section label">{s.section}</div>
            {s.items.map((i) => (
              <button key={i.label} className={`nav-item ${isActive(route, i.route) ? "active" : ""}`} onClick={() => go(i.route)} title={`Alt+${i.key}`}>
                {i.icon}
                {i.label}
                <span className="kbd">{i.key}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="rail-status">
        <button className="status-row" onClick={() => go({ name: "profile" })} title={boot.instructor.detail}>
          <span className={`led ${boot.instructor.online ? "on" : "off"}`} />
          <span className="label">Instructor</span>
          <span className="val">{boot.instructor.online ? "online" : "offline"}</span>
        </button>
        <button className="status-row" onClick={() => go({ name: "bridge" })}>
          <span className={`led ${bridgeFresh ? "on" : boot.bridge.lastSeen ? "warn" : "off"}`} />
          <span className="label">Bridge</span>
          <span className="val">{boot.bridge.lastSeen ? timeAgo(boot.bridge.lastSeen) : "not linked"}</span>
        </button>
        <button className="status-row" onClick={() => go({ name: "scope" })}>
          <span className={`led ${scopeReady ? "on" : "off"}`} />
          <span className="label">Scope</span>
          <span className="val">{scopeReady ? `${boot.scope.entries.length} target${boot.scope.entries.length === 1 ? "" : "s"}` : "not attested"}</span>
        </button>
      </div>
    </aside>
  );
}

function Crumbs() {
  const { route, mission, boot, go } = useApp();
  let trail: ReactNode = null;
  const label = NAV.flatMap((s) => s.items).find((i) => isActive(route, i.route))?.label ?? "";
  if (route.name === "mission") {
    const m = mission(route.id);
    trail = (
      <>
        <a href="#/missions">Missions</a>
        <span className="dim">/</span>
        <b>
          <span className="mono amber">{m?.code}</span> {m?.title}
        </b>
      </>
    );
  } else trail = <b>{label}</b>;
  const active = boot.activeMissionId ? mission(boot.activeMissionId) : null;
  return (
    <header className="topbar">
      <div className="crumbs">{trail}</div>
      <div className="topbar-right">
        {active && !(route.name === "mission" && route.id === active.id) && (
          <button className="btn sm ghost" onClick={() => go({ name: "mission", id: active.id })} title="Return to active investigation">
            <Radar size={13} className="amber" />
            <span className="mono">{active.code}</span>
            <span className="muted">active</span>
          </button>
        )}
        <Clock />
      </div>
    </header>
  );
}

function Router() {
  const { route } = useApp();
  switch (route.name) {
    case "dashboard":
      return <Dashboard />;
    case "missions":
      return <Missions />;
    case "mission":
      return <Workspace key={route.id} missionId={route.id} />;
    case "investigations":
      return <Investigations />;
    case "notes":
      return <Notes selectedId={route.id} />;
    case "instructor":
      return <Instructor />;
    case "drill":
      return <DrillView drillId={route.id} />;
    case "bridge":
      return <Bridge />;
    case "scope":
      return <Scope />;
    case "profile":
      return <ProfileView />;
  }
}

export function App() {
  return (
    <AppProvider>
      {(ready) =>
        ready ? (
          <div className="shell">
            <Rail />
            <main className="main">
              <Crumbs />
              <div className="content">
                <Router />
              </div>
            </main>
          </div>
        ) : (
          <div className="boot">CYBERLAB · CONNECTING</div>
        )
      }
    </AppProvider>
  );
}

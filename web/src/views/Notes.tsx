import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, PenLine, Pin, Plus, Search, Trash2 } from "lucide-react";
import type { Note } from "../../../shared/types";
import { api } from "../api";
import { timeAgo, useApi, useApp } from "../state";
import { Empty, Markdown } from "../ui";

export function Notes({ selectedId }: { selectedId?: string }) {
  const { data: notes, reload } = useApi<Note[]>("/notes");
  const { go, boot, mission } = useApp();
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const term = q.toLowerCase();
    return (notes ?? [])
      .filter((n) => !term || n.title.toLowerCase().includes(term) || n.body.toLowerCase().includes(term) || n.tags.some((t) => t.includes(term)))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
  }, [notes, q]);
  const current = (notes ?? []).find((n) => n.id === selectedId) ?? null;

  async function create() {
    const n = await api.post<Note>("/notes", { title: "Untitled note", body: "", missionId: boot.activeMissionId });
    reload();
    go({ name: "notes", id: n.id });
  }

  return (
    <div className="notes">
      <div className="notes-list">
        <div className="row" style={{ padding: 12, borderBottom: "1px solid var(--line)" }}>
          <div style={{ position: "relative", flex: 1 }}>
            <Search size={13} className="dim" style={{ position: "absolute", left: 9, top: 9 }} />
            <input className="input" style={{ paddingLeft: 28 }} placeholder="Search notes" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button className="btn icon" onClick={create} title="New note">
            <Plus size={14} />
          </button>
        </div>
        <div style={{ overflowY: "auto", flex: 1 }}>
          {list.length === 0 && <Empty title={q ? "No matches" : "No field notes yet"}>Methodology, commands that worked, lessons learned.</Empty>}
          {list.map((n) => (
            <div key={n.id} className={`note-item ${n.id === selectedId ? "active" : ""}`} onClick={() => go({ name: "notes", id: n.id })}>
              <div className="t">
                {n.pinned && <Pin size={11} className="amber" />}
                {n.title}
              </div>
              <div className="s">
                {n.missionId ? <span className="mono amber">{mission(n.missionId)?.code} · </span> : null}
                {timeAgo(n.updatedAt)} · {n.body.replace(/\s+/g, " ").slice(0, 80) || "empty"}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="notes-editor">
        {current ? (
          <Editor key={current.id} note={current} onDeleted={() => go({ name: "notes" })} />
        ) : (
          <Empty title="Select or create a note">
            Notes linked to a mission also appear in that mission's workspace.
            <div style={{ marginTop: 12 }}>
              <button className="btn" onClick={create}>
                <Plus size={13} /> New note
              </button>
            </div>
          </Empty>
        )}
      </div>
    </div>
  );
}

function Editor({ note, onDeleted }: { note: Note; onDeleted: () => void }) {
  const { boot } = useApp();
  const [n, setN] = useState(note);
  const [preview, setPreview] = useState(false);
  const [saved, setSaved] = useState(true);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (saved) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      await api.patch(`/notes/${n.id}`, { title: n.title, body: n.body, tags: n.tags, missionId: n.missionId, pinned: n.pinned });
      setSaved(true);
    }, 600);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [n, saved]);

  const update = (patch: Partial<Note>) => {
    setN((x) => ({ ...x, ...patch }));
    setSaved(false);
  };

  return (
    <>
      <div style={{ padding: "20px 28px 12px", borderBottom: "1px solid var(--line)" }}>
        <input className="note-title-input" value={n.title} onChange={(e) => update({ title: e.target.value })} placeholder="Title" />
        <div className="row wrap" style={{ marginTop: 10, gap: 10 }}>
          <select className="select" style={{ width: 260, height: 28, padding: "0 8px" }} value={n.missionId ?? ""} onChange={(e) => update({ missionId: e.target.value || null })}>
            <option value="">No mission</option>
            {boot.catalog.missions.map((m) => (
              <option key={m.id} value={m.id}>
                {m.code} · {m.title}
              </option>
            ))}
          </select>
          <input
            className="input mono"
            style={{ width: 240, height: 28 }}
            placeholder="tags, comma separated"
            value={n.tags.join(", ")}
            onChange={(e) => update({ tags: e.target.value.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean) })}
          />
          <button className={`btn sm ${n.pinned ? "" : "ghost"}`} onClick={() => update({ pinned: !n.pinned })}>
            <Pin size={12} /> {n.pinned ? "Pinned" : "Pin"}
          </button>
          <span className="spacer" />
          <span className="mono dim" style={{ fontSize: 11 }}>
            {saved ? "saved" : "saving…"}
          </span>
          <div className="segmented">
            <button className={!preview ? "active" : ""} onClick={() => setPreview(false)}>
              <PenLine size={12} /> Write
            </button>
            <button className={preview ? "active" : ""} onClick={() => setPreview(true)}>
              <Eye size={12} /> Preview
            </button>
          </div>
          <button
            className="btn sm icon ghost danger"
            title="Delete note"
            onClick={async () => {
              if (!confirm("Delete this note?")) return;
              await api.del(`/notes/${n.id}`);
              onDeleted();
            }}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column" }}>
        {preview ? (
          <div style={{ padding: "18px 28px 40px", maxWidth: 860 }}>
            <Markdown>{n.body || "_Empty note._"}</Markdown>
          </div>
        ) : (
          <textarea
            className="note-body"
            value={n.body}
            onChange={(e) => update({ body: e.target.value })}
            placeholder={"## Context\n\n## What I ran and why\n\n## What it showed\n\n## Lessons / reusable method"}
          />
        )}
      </div>
    </>
  );
}

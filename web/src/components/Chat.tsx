import { useEffect, useRef, useState } from "react";
import { ArrowUp, Square, Terminal, Trash2, X } from "lucide-react";
import type { Capture, ChatMessage } from "../../../shared/types";
import { api, streamChat } from "../api";
import { fmtTime, useApi, useApp } from "../state";
import { Empty, Markdown } from "../ui";

export interface ChatHandle {
  ask: (text: string, captureId?: string | null) => void;
}

export function Chat(props: {
  /** "/missions/<id>/chat" or "/instructor/chat" */
  endpoint: string;
  prompts: string[];
  attachment?: Capture | null;
  onClearAttachment?: () => void;
  placeholder?: string;
  register?: (h: ChatHandle) => void;
  emptyHint?: string;
}) {
  const { boot, toast } = useApp();
  const { data: messages, reload } = useApi<ChatMessage[]>(props.endpoint);
  const [text, setText] = useState("");
  const [pending, setPending] = useState<{ user: ChatMessage; reply: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const online = boot.instructor.online;

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [messages, pending?.reply]);

  async function send(raw: string, captureId: string | null = props.attachment?.id ?? null) {
    const msg = raw.trim();
    if (!msg || pending) return;
    const user: ChatMessage = { id: "pending", role: "user", content: msg, createdAt: new Date().toISOString(), captureId };
    setPending({ user, reply: "" });
    setText("");
    props.onClearAttachment?.();
    const abort = new AbortController();
    abortRef.current = abort;
    try {
      await streamChat(
        props.endpoint,
        { text: msg, captureId },
        {
          onDelta: (d) => setPending((p) => (p ? { ...p, reply: p.reply + d } : p)),
          onReset: () => setPending((p) => (p ? { ...p, reply: "" } : p)),
        },
        abort.signal,
      );
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        toast((e as Error).message, "error");
        setText(msg);
      }
    } finally {
      setPending(null);
      abortRef.current = null;
      reload();
    }
  }

  useEffect(() => {
    props.register?.({ ask: (t, cid) => send(t, cid ?? null) });
  });

  const all = [...(messages ?? []), ...(pending ? [pending.user] : [])];

  return (
    <div className="chat">
      <div className="chat-log" ref={logRef}>
        {!online && (
          <div className="callout crit" style={{ marginBottom: 14 }}>
            <span className="label">Instructor offline</span>
            {boot.instructor.detail}
          </div>
        )}
        {all.length === 0 && !pending && <Empty title="Your instructor is listening">{props.emptyHint ?? "Ask about your output, your next move, or why something works."}</Empty>}
        {all.map((m) => (
          <Message key={m.id + m.createdAt} m={m} />
        ))}
        {pending && (
          <div className="msg assistant">
            <div className="msg-who">
              <span className="label amber">Instructor</span>
            </div>
            <div className="msg-body">
              {pending.reply ? <Markdown>{pending.reply}</Markdown> : <span className="muted">Thinking</span>} <span className="cursor" />
            </div>
          </div>
        )}
      </div>

      {all.length < 2 && online && (
        <div className="chat-prompts">
          {props.prompts.map((p) => (
            <button key={p} onClick={() => send(p)} disabled={!!pending}>
              {p}
            </button>
          ))}
        </div>
      )}

      <div className="chat-input">
        <div className="chat-box">
          <textarea
            value={text}
            rows={2}
            placeholder={online ? (props.placeholder ?? "Ask the instructor…  (Ctrl+Enter to send)") : "Instructor offline"}
            disabled={!online}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                send(text);
              }
            }}
          />
          <div className="chat-box-foot">
            {props.attachment && (
              <span className="attach" title={props.attachment.output.slice(0, 400)}>
                <Terminal size={11} />
                <span>{props.attachment.command ?? props.attachment.label ?? "capture"}</span>
                <button onClick={props.onClearAttachment} aria-label="Remove attachment">
                  <X size={11} />
                </button>
              </span>
            )}
            <div className="spacer" />
            {(messages?.length ?? 0) > 0 && !pending && (
              <button
                className="btn sm icon ghost"
                title="Clear conversation"
                onClick={async () => {
                  if (!confirm("Clear this conversation?")) return;
                  await api.del(props.endpoint);
                  reload();
                }}
              >
                <Trash2 size={13} />
              </button>
            )}
            {pending ? (
              <button className="btn sm" onClick={() => abortRef.current?.abort()}>
                <Square size={11} /> Stop
              </button>
            ) : (
              <button className="btn sm primary" disabled={!text.trim() || !online} onClick={() => send(text)}>
                <ArrowUp size={13} /> Send
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Message({ m }: { m: ChatMessage }) {
  return (
    <div className={`msg ${m.role} ${m.refused ? "refused" : ""}`}>
      <div className="msg-who">
        <span className={`label ${m.role === "assistant" ? "amber" : ""}`}>{m.role === "assistant" ? "Instructor" : "You"}</span>
        {m.captureId && (
          <span className="badge" style={{ height: 18 }}>
            <Terminal size={10} /> output attached
          </span>
        )}
        <span className="time">{m.id === "pending" ? "" : fmtTime(m.createdAt)}</span>
      </div>
      <div className="msg-body">{m.role === "assistant" ? <Markdown>{m.content}</Markdown> : m.content}</div>
    </div>
  );
}

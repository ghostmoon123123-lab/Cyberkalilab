# Architecture

```
shared/               types + catalog (missions, drills, skills, tracks, labs) used by both sides
server/
  index.ts            Express app, loopback guard, static UI, startup banner
  routes.ts           REST + SSE API (/api), token-authenticated agent API (/api/agent), /bridge/cyberlab.py
  store.ts            JSON store, atomic debounced writes, migrations, activity log
  scope.ts            scope parsing, target extraction, verdicts, output warnings (+ tests)
  missions.ts         mission lifecycle, submissions, captures, findings, chat
  progress.ts         skill updates, recommendations, streaks, daily directives, dashboard
  report.ts           Markdown investigation report
  events.ts           server-sent events broadcast
  instructor/
    claude.ts         Anthropic client: streaming, structured outputs, refusal + error handling
    prompts.ts        instructor / assessor / drill / debrief prompts, context builders
    reviews.ts        JSON schemas, validation, online + offline review/drill/debrief
bridge/cyberlab.py    Kali CLI (stdlib only)
web/src/              React UI: state.tsx (routing, app context, data hooks), ui.tsx, views/*
```

## A submission, end to end

1. **Capture.** The bridge posts the output to `/api/agent/captures` with the command, exit code, host and locally resolved hostnames. The server records a scope verdict and output warnings, files the capture to the active mission and broadcasts `capture.created`. The workspace updates live.
2. **Submit.** You select captures and write your analysis. `POST /api/missions/:id/submit` rejects out-of-scope captures and takes a per-mission lock.
3. **Review.** `reviewWithInstructor` sends Claude the mission, the authored path, prior submissions, your skill profile, the current task and the captures (each clipped to a head and tail with a visible omission marker). The assessor answers with a **structured output** (JSON schema), which is checked again with zod. Skill changes are clamped, and the next task is either the instructor's adapted task or the next authored step.
4. **Apply.** Objectives are marked, suggested findings are offered, skills move with diminishing returns, the next task becomes current, and `review.finished` is broadcast.
5. **Offline.** If no credentials are available, `reviewOffline` produces a structured self-review and advances along the authored path.

## Claude usage

- Model `claude-opus-5-5` with adaptive thinking. Effort is `medium` for chat and `high` for reviews and debriefs.
- Chat uses streaming over SSE. If a server-side fallback block arrives mid-stream, the partial text is reset.
- Assessments, drill grading and debriefs use structured outputs (`output_config.format`).
- The system prompt is cached (`cache_control`). The mission context goes in the user turn.
- Refusals (`stop_reason: "refusal"`) appear as refusals. SDK errors are translated into actionable status messages, and the instructor status check is cached for 5 minutes.

## Frontend

React 19 and Vite, with no UI framework. The design system lives in `web/src/styles.css`: graphite surfaces, one amber accent, IBM Plex Sans for UI text and JetBrains Mono for data and micro-labels. Status colours are reserved for state and always come with an icon or label. Routing is hash-based and global keyboard shortcuts are Alt+1…9. One `EventSource` keeps every view live.

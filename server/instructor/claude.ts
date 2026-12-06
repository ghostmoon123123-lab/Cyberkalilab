import Anthropic from "@anthropic-ai/sdk";
import type { InstructorStatus } from "../../shared/types";

export const MODEL = process.env.CYBERLAB_MODEL ?? "claude-opus-5-5";
type Effort = "low" | "medium" | "high" | "xhigh" | "max";
const CHAT_EFFORT = (process.env.CYBERLAB_CHAT_EFFORT as Effort) ?? "medium";
const REVIEW_EFFORT = (process.env.CYBERLAB_REVIEW_EFFORT as Effort) ?? "high";
// Server-side refusal fallbacks (Claude API). Set CYBERLAB_FALLBACKS=off on platforms without them.
const FALLBACKS_ON = (process.env.CYBERLAB_FALLBACKS ?? "on") !== "off";

export class InstructorUnavailable extends Error {}
export class InstructorRefusal extends Error {
  constructor(public category: string | null, public explanation: string | null) {
    super(
      `The instructor declined this request${category ? ` (${category})` : ""}. Rephrase it with your lab context, or narrow the question.`,
    );
  }
}

let client: Anthropic | null = null;
let clientError: string | null = null;

function getClient(): Anthropic {
  if (client) return client;
  try {
    // Resolves ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, or an `ant auth login` profile.
    client = new Anthropic();
    clientError = null;
    return client;
  } catch (err) {
    clientError = err instanceof Error ? err.message : String(err);
    throw new InstructorUnavailable(clientError);
  }
}

let cachedStatus: { at: number; status: InstructorStatus } | null = null;

export async function instructorStatus(force = false): Promise<InstructorStatus> {
  if (!force && cachedStatus && Date.now() - cachedStatus.at < 5 * 60_000) return cachedStatus.status;
  let status: InstructorStatus;
  try {
    const c = getClient();
    await c.models.retrieve(MODEL);
    status = { online: true, model: MODEL, detail: "Connected" };
  } catch (err) {
    status = { online: false, model: MODEL, detail: describeError(err) };
  }
  cachedStatus = { at: Date.now(), status };
  return status;
}

export function markOffline(err: unknown) {
  cachedStatus = { at: Date.now(), status: { online: false, model: MODEL, detail: describeError(err) } };
}

export function describeError(err: unknown): string {
  if (err instanceof InstructorUnavailable || err instanceof Anthropic.CredentialsError)
    return "No Anthropic credentials found. Run: ant auth login (or set ANTHROPIC_API_KEY), then restart CyberLab.";
  if (err instanceof Anthropic.AuthenticationError) return "Anthropic credentials were rejected. Check ANTHROPIC_API_KEY or run: ant auth login";
  if (err instanceof Anthropic.PermissionDeniedError) return "These credentials do not have access to the configured model.";
  if (err instanceof Anthropic.NotFoundError) return `Model ${MODEL} is not available to these credentials (set CYBERLAB_MODEL).`;
  if (err instanceof Anthropic.RateLimitError) return "Rate limited by the Anthropic API — try again shortly.";
  if (err instanceof Anthropic.APIConnectionError) return "Cannot reach the Anthropic API (offline lab network?).";
  if (err instanceof Anthropic.APIError) return `Anthropic API error ${err.status ?? ""}: ${err.message}`;
  if (err instanceof Error) return err.message;
  return String(err);
}

type System = Anthropic.Beta.BetaTextBlockParam[];
type Messages = Anthropic.Beta.BetaMessageParam[];

function systemBlocks(text: string): System {
  return [{ type: "text", text, cache_control: { type: "ephemeral" } }];
}

function baseParams(system: string, messages: Messages, effort: Effort, maxTokens: number) {
  return {
    model: MODEL,
    max_tokens: maxTokens,
    system: systemBlocks(system),
    messages,
    thinking: { type: "adaptive" as const },
    output_config: { effort },
    ...(FALLBACKS_ON ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  };
}

/** Text produced by the model that finally answered (after the last fallback hop). */
function finalText(message: Anthropic.Beta.BetaMessage): string {
  let start = 0;
  message.content.forEach((b, i) => {
    if (b.type === "fallback") start = i + 1;
  });
  return message.content
    .slice(start)
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}

export interface StreamResult {
  text: string;
  refused: boolean;
  refusalCategory: string | null;
  model: string;
}

export async function streamText(opts: {
  system: string;
  messages: Messages;
  onText: (delta: string) => void;
  onReset?: () => void;
  signal?: AbortSignal;
  effort?: Effort;
}): Promise<StreamResult> {
  const c = getClient();
  try {
    const stream = c.beta.messages.stream(baseParams(opts.system, opts.messages, opts.effort ?? CHAT_EFFORT, 64_000), {
      signal: opts.signal,
    });
    for await (const event of stream) {
      if (event.type === "content_block_start" && event.content_block.type === "fallback") {
        // A fallback model takes over from here; discard the partial answer already shown.
        opts.onReset?.();
      } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        opts.onText(event.delta.text);
      }
    }
    const message = await stream.finalMessage();
    const refused = message.stop_reason === "refusal";
    return {
      text: refused ? "" : finalText(message),
      refused,
      refusalCategory: message.stop_details?.category ?? null,
      model: message.model,
    };
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.APIConnectionError || err instanceof Anthropic.CredentialsError)
      markOffline(err);
    throw err;
  }
}

/** Structured request: JSON constrained by `schema`, validated by `parse`. */
export async function structured<T>(opts: {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  parse: (value: unknown) => T;
  effort?: Effort;
}): Promise<{ value: T; model: string }> {
  const c = getClient();
  const params = {
    ...baseParams(opts.system, [{ role: "user", content: opts.prompt }], opts.effort ?? REVIEW_EFFORT, 32_000),
    output_config: { effort: opts.effort ?? REVIEW_EFFORT, format: { type: "json_schema" as const, schema: opts.schema } },
  };
  try {
    const message = await c.beta.messages.stream(params).finalMessage();
    if (message.stop_reason === "refusal") {
      throw new InstructorRefusal(message.stop_details?.category ?? null, message.stop_details?.explanation ?? null);
    }
    if (message.stop_reason === "max_tokens") throw new Error("The instructor's response was cut off (max_tokens). Try again.");
    const text = finalText(message);
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error("The instructor returned malformed JSON. Try again.");
    }
    return { value: opts.parse(json), model: message.model };
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.APIConnectionError || err instanceof Anthropic.CredentialsError)
      markOffline(err);
    throw err;
  }
}

export { Anthropic };

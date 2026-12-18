// AI operators through the user's existing plans: the Claude Code CLI (Claude plan), the
// Codex CLI (ChatGPT plan) and xAI's Grok Build CLI (SuperGrok plan), already logged in on this machine. No API key is used: provider keys
// are removed from the child environment so the CLI cannot bill them instead of the plan.
// Calls run without a shell, in an empty temp folder, with tools off where the CLI allows it.
import { spawn as nodeSpawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

export const subscriptions = {
  "claude-code": {
    label: "Claude subscription",
    cli: "claude",
    env: "TTC_CLAUDE_CODE_MODELS",
    models: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
    effortEnv: "TTC_CLAUDE_CODE_EFFORT",
    efforts: ["low", "medium", "high", "xhigh", "max"],
  },
  codex: {
    label: "ChatGPT subscription",
    cli: "codex",
    env: "TTC_CODEX_MODELS",
    // Only models Codex accepts with a ChatGPT login. gpt-5.4-mini is API-only there.
    models: ["gpt-6-astra"],
    effortEnv: "TTC_CODEX_EFFORT",
    efforts: ["minimal", "low", "medium", "high", "xhigh", "max", "ultra"],
  },
  // xAI's Grok Build CLI after `grok login`. It documents no effort, system prompt or tools-off flag.
  "grok-build": {
    label: "SuperGrok subscription",
    cli: "grok",
    env: "TTC_GROK_MODELS",
    models: ["grok-4.7", "grok-4.6"],
  },
};
const MODEL_ID = /^[A-Za-z0-9._:\/-]{1,80}$/;
// Optional reasoning effort per CLI (TTC_CLAUDE_CODE_EFFORT, TTC_CODEX_EFFORT). Unset or unknown
// keeps the CLI or model default. The level is recorded with the model identity.
export function effortFor(provider, env = process.env) {
  const s = subscriptions[provider];
  if (!s?.effortEnv) return undefined;
  const level = (env[s.effortEnv] || "").trim().toLowerCase();
  return s.efforts.includes(level) ? level : undefined;
}
const KEYS = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "OPENAI_API_KEY", "CODEX_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "XAI_API_KEY", "GROK_API_KEY"];
const LIMIT = 2_000_000;

export const onPath = (cmd, env = process.env) =>
  (env.PATH || "").split(delimiter).some((dir) => dir && existsSync(join(dir, cmd)));

// Listed only when the CLI is installed. Never reads or returns credentials.
export function subscriptionCatalog(env = process.env, found = onPath) {
  return Object.entries(subscriptions).flatMap(([provider, s]) => {
    if (!found(s.cli, env)) return [];
    const list = (env[s.env] || "")
      .split(",")
      .map((x) => x.trim())
      .filter((x) => MODEL_ID.test(x));
    const effort = effortFor(provider, env);
    return (list.length ? list : s.models).map((name) => ({
      id: provider + ":" + name,
      provider,
      label: s.label,
      name,
      cli: s.cli,
      hosted: false,
      subscription: true,
      ...(effort ? { effort } : {}),
    }));
  });
}

// Runs a command with an argument array (no shell). Stdin is closed after the input, so a CLI
// that asks a question fails instead of waiting. Abort kills the child.
function run(cmd, args, input, { cwd, env, signal, spawn = nodeSpawn }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Error("Run stopped"));
    const child = spawn(cmd, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "",
      stderr = "";
    const kill = () => child.kill("SIGTERM");
    signal?.addEventListener("abort", kill, { once: true });
    child.stdout.on("data", (d) => {
      if (stdout.length < LIMIT) stdout += d;
    });
    child.stderr.on("data", (d) => {
      if (stderr.length < LIMIT) stderr += d;
    });
    child.on("error", (e) => {
      signal?.removeEventListener("abort", kill);
      reject(e.code === "ENOENT" ? Error(cmd + " is not installed or not on PATH") : e);
    });
    child.on("close", (code) => {
      signal?.removeEventListener("abort", kill);
      if (signal?.aborted) return reject(Error("Run stopped"));
      resolve({ code, stdout, stderr });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

const short = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 200);
const versions = new Map();
async function cliVersion(cmd, opts) {
  if (opts.spawn) return read(cmd, opts); // tests: no caching across fakes
  if (!versions.has(cmd)) versions.set(cmd, read(cmd, opts));
  return versions.get(cmd);
}
// The version lookup ignores the run's abort signal, so a cancelled first run can't cache "unknown".
function read(cmd, opts) {
  return run(cmd, ["--version"], "", { ...opts, signal: AbortSignal.timeout(10000) })
    .then((r) => short(r.stdout).slice(0, 60) || "unknown")
    .catch(() => "unknown");
}

// Pulls the JSON object out of a reply that may be wrapped in a code fence or short prose.
export function jsonFrom(text) {
  const t = String(text || "").trim();
  const fenced = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : t;
  const a = body.indexOf("{"),
    b = body.lastIndexOf("}");
  if (a < 0 || b < a) throw Error("Invalid decision envelope. Run stopped.");
  try {
    return JSON.parse(body.slice(a, b + 1));
  } catch {
    throw Error("Invalid decision envelope. Run stopped.");
  }
}

function claudeArgs(name, system, effort) {
  return [
    "-p",
    "--model",
    name,
    "--output-format",
    "json",
    "--system-prompt",
    system,
    "--tools",
    "",
    "--safe-mode",
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--no-session-persistence",
    ...(effort ? ["--effort", effort] : []),
  ];
}

function codexArgs(name, dir, effort) {
  return [
    "exec",
    "-m",
    name,
    ...(effort ? ["-c", `model_reasoning_effort="${effort}"`] : []),
    "--json",
    "-s",
    "read-only",
    "--ephemeral",
    "--skip-git-repo-check",
    "--ignore-user-config",
    "--ignore-rules",
    "--disable",
    "apps",
    "--disable",
    "browser_use",
    "--disable",
    "plugins",
    "-C",
    dir,
    "-",
  ];
}

// Grok Build: one headless turn in the empty folder, plain text out. The prompt is the -p argument
// (no shell, so nothing is interpreted). Tool calls are never auto-approved (no --always-approve),
// so a tool request ends the turn instead of running.
function grokArgs(name, dir, prompt) {
  return ["--no-auto-update", "-p", prompt, "-m", name, "--output-format", "plain", "--max-turns", "1", "--cwd", dir];
}

function readGrok({ code, stdout, stderr }) {
  if (code !== 0 || !String(stdout).trim())
    throw Error(`Grok Build stopped (exit ${code}). ${short(stderr || stdout) || "No reply."}`);
  return { text: stdout, usage: { input: null, cached: null, output: null, reasoning: null } };
}

// Claude Code may also make small side calls with another model (Haiku) in the same run, and
// lists every model in modelUsage. The reply comes from the requested model; failing that, from
// the model that wrote the most output.
function answeredBy(modelUsage, name) {
  const list = Object.entries(modelUsage || {});
  const asked = list.find(([k, v]) => k === name || v?.canonicalModel === name || k.startsWith(name + "-"));
  if (asked) return asked[0];
  return list.sort((a, b) => (b[1]?.outputTokens ?? 0) - (a[1]?.outputTokens ?? 0))[0]?.[0];
}

function readClaude({ code, stdout, stderr }, name) {
  let out;
  try {
    out = JSON.parse(stdout);
  } catch {
    throw Error(`Claude Code failed (exit ${code}). ${short(stderr || stdout) || "No output."}`);
  }
  if (out.is_error || out.subtype !== "success")
    throw Error("Claude Code stopped: " + (short(out.result) || out.subtype || "unknown error"));
  const u = out.usage || {};
  return {
    text: out.result,
    id: answeredBy(out.modelUsage, name),
    // `usage` covers the answering model only. Newer CLIs report thinking inside output.
    usage: {
      input: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) || null,
      cached: u.cache_read_input_tokens ?? null,
      output: u.output_tokens ?? null,
      reasoning: u.output_tokens_details?.thinking_tokens ?? null,
    },
  };
}

function readCodex({ code, stdout, stderr }) {
  let text = null,
    usage = null,
    error = null;
  for (const line of stdout.split("\n")) {
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.type === "item.completed" && e.item?.type === "agent_message") text = e.item.text;
    else if (e.type === "turn.completed") usage = e.usage;
    else if (e.type === "error") error = e.message;
    else if (e.type === "turn.failed") error = e.error?.message;
  }
  if (error || text == null)
    throw Error(`Codex stopped (exit ${code}). ${short(error || stderr) || "No reply."}`);
  return {
    text,
    usage: {
      input: usage?.input_tokens ?? null,
      cached: usage?.cached_input_tokens ?? null,
      output: usage?.output_tokens ?? null,
      reasoning: usage?.reasoning_output_tokens ?? null,
    },
  };
}

// One annual decision through a subscription CLI. Returns raw reply text plus identity notes.
export async function askSubscription(provider, name, system, observation, signal, deps = {}) {
  const s = subscriptions[provider];
  if (!s || !MODEL_ID.test(name)) throw Error("Operator unavailable. Check the subscription model list.");
  const env = { ...(deps.env ?? process.env) };
  for (const k of KEYS) delete env[k];
  const dir = await mkdtemp(join(tmpdir(), "ttc-operator-"));
  const opts = { cwd: dir, env, signal, spawn: deps.spawn };
  const effort = effortFor(provider, env);
  try {
    const cli = await cliVersion(s.cli, opts);
    const warnings = ["Temperature and seed are not supported through the " + s.cli + " tool"];
    let reply;
    if (provider === "claude-code") {
      reply = readClaude(await run(s.cli, claudeArgs(name, system, effort), JSON.stringify(observation), opts), name);
    } else if (provider === "grok-build") {
      warnings.push(
        "System prompt sent at the start of the message",
        "Grok Build documents no switch to turn tools off; tools are not auto-approved and the run is limited to one turn",
        "Token usage is not reported by the grok tool",
      );
      const prompt =
        system + "\n\nDo not run commands or read files. Reply with the JSON object only.\n\nObservation:\n" +
        JSON.stringify(observation);
      reply = readGrok(await run(s.cli, grokArgs(name, dir, prompt), "", opts));
    } else {
      // Codex has no system prompt flag here, so the same prompt leads the message.
      warnings.push("System prompt sent at the start of the message", "Codex keeps a read-only shell tool");
      const input =
        system + "\n\nDo not run commands or read files. Reply with the JSON object only.\n\nObservation:\n" +
        JSON.stringify(observation);
      reply = readCodex(await run(s.cli, codexArgs(name, dir, effort), input, opts));
    }
    return {
      value: jsonFrom(reply.text),
      model: { provider, name, id: reply.id ?? name, digest: null, cli, ...(effort ? { effort } : {}) },
      warnings,
      usage: reply.usage,
    };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

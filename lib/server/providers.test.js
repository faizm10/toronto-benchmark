import test from "node:test";
import { EventEmitter } from "node:events";
import assert from "node:assert/strict";
import { MockLanguageModelV4 } from "ai/test";
import { operate, operators, promptDigest, split, system } from "./operator.js";
import { start, observe, advance, defaults, version } from "../engine/simulator.js";
import network from "../../public/data/network.json" with { type: "json" };
import history from "../../public/data/incidents.json" with { type: "json" };
import demand from "../../public/data/demand.json" with { type: "json" };
network.census = demand;

const reply = (text) =>
  new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text }],
      finishReason: { unified: "stop", raw: undefined },
      usage: {
        inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 20, text: 20, reasoning: undefined },
      },
      warnings: [],
    }),
  });
const offline = async () => {
  throw Error("Ollama offline");
};

test("hosted providers are listed only when their key is set, without exposing keys", async (t) => {
  t.mock.method(globalThis, "fetch", offline);
  const none = await operators({});
  assert.deepEqual(none, { ollama: false, operators: [] });
  const some = await operators({
    ANTHROPIC_API_KEY: "sk-test-secret",
    TTC_OPENAI_MODELS: "gpt-x",
  });
  assert.ok(some.operators.every((m) => m.provider === "anthropic" && m.hosted));
  assert.ok(!JSON.stringify(some).includes("sk-test-secret"));
  const custom = await operators({
    OPENAI_API_KEY: "k",
    TTC_OPENAI_MODELS: "gpt-x, bad id!,gpt-y",
  });
  assert.deepEqual(custom.operators.map((m) => m.id), ["openai:gpt-x", "openai:gpt-y"]);
  const grok = await operators({ XAI_API_KEY: "k", TTC_XAI_EFFORT: "HIGH" });
  assert.deepEqual(
    grok.operators.map((m) => m.id),
    ["xai:grok-4.7", "xai:grok-4.6"],
  );
  assert.equal(grok.operators[0].effort, "high");
  const plain = await operators({ XAI_API_KEY: "k", TTC_XAI_EFFORT: "none" });
  assert.equal(plain.operators[0].effort, undefined);
});

test("a hosted operator returns validated actions, identity and prompt digest via a mock model", async () => {
  const r = start(network, history, defaults, "ai");
  const env = { ANTHROPIC_API_KEY: "k" };
  const out = await operate("anthropic:claude-haiku-5-5", observe(r), AbortSignal.timeout(1000), {
    env,
    model: reply(JSON.stringify({ actions: [{ line: 1, type: "repair", amount: 40, reason: "Test" }] })),
  });
  assert.equal(out.version, version);
  assert.equal(out.model.provider, "anthropic");
  assert.equal(out.model.name, "claude-haiku-5-5");
  assert.equal(out.model.digest, null);
  assert.equal(out.promptDigest, promptDigest);
  assert.match(promptDigest, /^[0-9a-f]{64}$/);
  assert.equal(advance(r, out.actions).log[0].status, "Completed");
  assert.equal(out.summary, null, "a missing summary is recorded as null");
  const grok = await operate("xai:grok-4.7", observe(r), undefined, {
    env: { XAI_API_KEY: "k", TTC_XAI_EFFORT: "high" },
    model: reply(JSON.stringify({ summary: "Hold service.", actions: [] })),
  });
  assert.equal(grok.model.provider, "xai");
  assert.equal(grok.model.name, "grok-4.7");
  assert.equal(grok.model.effort, "high");
  assert.equal(grok.summary, "Hold service.");
  const unset = await operate("xai:grok-4.6", observe(r), undefined, {
    env: { XAI_API_KEY: "k" },
    model: reply(JSON.stringify({ summary: "Hold.", actions: [] })),
  });
  assert.equal(unset.model.effort, undefined);
});

test("hosted replies record the public summary and token detail, and accept up to 16 actions", async () => {
  const r = start(network, history, defaults, "ai");
  const many = Array.from({ length: 16 }, () => ({ type: "fare", amount: 25, reason: "Test" }));
  const model = new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text: JSON.stringify({ summary: "  Build where   people live.  ", actions: many }) }],
      finishReason: { unified: "stop", raw: undefined },
      usage: {
        inputTokens: { total: 900, noCache: 300, cacheRead: 600, cacheWrite: undefined },
        outputTokens: { total: 120, text: 40, reasoning: 80 },
      },
      warnings: [],
    }),
  });
  const out = await operate("anthropic:claude-haiku-5-5", observe(r), undefined, { env: { ANTHROPIC_API_KEY: "k" }, model });
  assert.equal(out.summary, "Build where people live.");
  assert.equal(out.actions.length, 16);
  assert.deepEqual(out.usage, { input: 900, cached: 600, output: 120, reasoning: 80 });
  assert.ok(Number.isInteger(out.ms));
  assert.match(system, /addstop/);
  assert.match(system, /"summary"/);
  await assert.rejects(
    operate("anthropic:claude-haiku-5-5", observe(r), undefined, {
      env: { ANTHROPIC_API_KEY: "k" },
      model: reply(JSON.stringify({ actions: [...many, many[0]] })),
    }),
    /Invalid decision envelope/,
  );
});

test("hosted failures stop the run instead of falling back", async () => {
  const r = start(network, history, defaults, "ai");
  const env = { OPENAI_API_KEY: "k" };
  await assert.rejects(
    operate("openai:gpt-6-astra", observe(r), undefined, { env, model: reply('{"actions":"nope"}') }),
    /Invalid decision envelope/,
  );
  await assert.rejects(
    operate("google:gemini-4-argon", observe(r), undefined, { env, model: reply("{}") }),
    /Operator unavailable/,
  );
  assert.throws(() => split("nocolon"), /Choose an operator/);
  assert.deepEqual(split("ollama:qwen3.5:4b"), ["ollama", "qwen3.5:4b"]);
});

// A fake CLI process: records the call and replies on stdout. No real CLI or plan is used.
function fakeSpawn(reply, calls = []) {
  return (cmd, args, opts) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.killed = false;
    child.kill = () => {
      child.killed = true;
      setImmediate(() => child.emit("close", null));
    };
    const call = { cmd, args, opts, input: "", child };
    calls.push(call);
    child.stdin = {
      on() {},
      end(input) {
        call.input = input;
        if (args[0] === "--version") return setImmediate(() => (child.stdout.emit("data", cmd + " 9.9.9"), child.emit("close", 0)));
        const r = reply(call);
        if (r === "hang") return;
        setImmediate(() => {
          child.stdout.emit("data", r.stdout ?? "");
          if (r.stderr) child.stderr.emit("data", r.stderr);
          child.emit("close", r.code ?? 0);
        });
      },
    };
    return child;
  };
}
const actions = { actions: [{ line: 1, type: "repair", amount: 40, reason: "Test" }] };
const installed = () => true;

test("subscription CLIs are listed only when installed and never expose keys", async (t) => {
  t.mock.method(globalThis, "fetch", offline);
  const none = await operators({}, () => false);
  assert.deepEqual(none.operators, []);
  const some = await operators({ ANTHROPIC_API_KEY: "sk-test-secret", TTC_CODEX_MODELS: "gpt-x, bad id!" }, (cmd) => cmd === "codex");
  const subs = some.operators.filter((m) => m.subscription);
  assert.deepEqual(subs.map((m) => m.id), ["codex:gpt-x"]);
  assert.equal(subs[0].label, "ChatGPT subscription");
  assert.equal(subs[0].hosted, false);
  assert.ok(!JSON.stringify(some).includes("sk-test-secret"));
});

test("claude-code runs without a shell, with the same prompt, tools off and no API key", async () => {
  const r = start(network, history, defaults, "ai");
  const calls = [];
  const spawn = fakeSpawn(
    () => ({
      stdout: JSON.stringify({
        type: "result",
        subtype: "success",
        is_error: false,
        result: "```json\n" + JSON.stringify(actions) + "\n```",
        usage: { input_tokens: 5, cache_read_input_tokens: 100, output_tokens: 20 },
        modelUsage: { "claude-haiku-5-5-20261101": {} },
      }),
    }),
    calls,
  );
  const env = { PATH: "/x", ANTHROPIC_API_KEY: "sk-secret", OPENAI_API_KEY: "sk-other" };
  const out = await operate("claude-code:claude-haiku-5-5", observe(r), AbortSignal.timeout(1000), { env, spawn, found: installed });
  const call = calls.find((c) => c.args[0] === "-p");
  assert.equal(call.cmd, "claude");
  assert.equal(call.args[call.args.indexOf("--system-prompt") + 1], system);
  assert.equal(call.args[call.args.indexOf("--tools") + 1], "");
  for (const flag of ["--safe-mode", "--no-session-persistence", "--strict-mcp-config"]) assert.ok(call.args.includes(flag));
  assert.ok(!call.args.includes("--bare"), "--bare would skip the subscription login");
  assert.equal(call.opts.shell, undefined);
  assert.equal(call.opts.env.ANTHROPIC_API_KEY, undefined);
  assert.equal(call.opts.env.OPENAI_API_KEY, undefined);
  assert.deepEqual(JSON.parse(call.input), observe(r));
  assert.equal(out.model.provider, "claude-code");
  assert.equal(out.model.id, "claude-haiku-5-5-20261101");
  assert.equal(out.model.cli, "claude 9.9.9");
  assert.equal(out.promptDigest, promptDigest);
  assert.deepEqual(out.usage, { input: 105, cached: 100, output: 20, reasoning: null });
  assert.ok(Number.isInteger(out.ms) && out.ms >= 0);
  assert.match(out.warnings.join(" "), /Temperature and seed are not supported/);
  assert.equal(advance(r, out.actions).log[0].status, "Completed");
});

test("claude-code credits the requested model, not a side call listed first, and reads thinking tokens", async () => {
  const r = start(network, history, defaults, "ai");
  const spawn = fakeSpawn(() => ({
    stdout: JSON.stringify({
      subtype: "success",
      result: JSON.stringify(actions),
      usage: { input_tokens: 2, cache_read_input_tokens: 6304, cache_creation_input_tokens: 604, output_tokens: 3516, output_tokens_details: { thinking_tokens: 2122 } },
      modelUsage: {
        "claude-haiku-5-5": { inputTokens: 4838, outputTokens: 125, canonicalModel: "claude-haiku-5-5" },
        "claude-opus-5-5": { inputTokens: 2, outputTokens: 3516, canonicalModel: "claude-opus-5-5" },
      },
    }),
  }));
  const env = { PATH: "/x" };
  const out = await operate("claude-code:claude-opus-5-5", observe(r), AbortSignal.timeout(1000), { env, spawn, found: installed });
  assert.equal(out.model.id, "claude-opus-5-5");
  assert.deepEqual(out.usage, { input: 6910, cached: 6304, output: 3516, reasoning: 2122 });
});

test("TTC_CLAUDE_CODE_EFFORT passes --effort to claude and is recorded with the model", async () => {
  const r = start(network, history, defaults, "ai");
  const reply = () => ({ stdout: JSON.stringify({ subtype: "success", result: JSON.stringify(actions), modelUsage: { "claude-opus-5-5": {} } }) });
  const ask = async (env) => {
    const calls = [];
    const out = await operate("claude-code:claude-opus-5-5", observe(r), undefined, { env, spawn: fakeSpawn(reply, calls), found: installed });
    return { out, args: calls.find((c) => c.args[0] === "-p").args };
  };
  const low = await ask({ PATH: "/x", TTC_CLAUDE_CODE_EFFORT: "Low" });
  assert.equal(low.args[low.args.indexOf("--effort") + 1], "low");
  assert.equal(low.out.model.effort, "low");
  const opus = (await operators({ PATH: "/x", TTC_CLAUDE_CODE_EFFORT: "low" }, installed)).operators.find((m) => m.id === "claude-code:claude-opus-5-5");
  assert.equal(opus.effort, "low");
  for (const env of [{ PATH: "/x" }, { PATH: "/x", TTC_CLAUDE_CODE_EFFORT: "--bogus" }]) {
    const plain = await ask(env);
    assert.ok(!plain.args.includes("--effort"));
    assert.equal(plain.out.model.effort, undefined);
  }
});

test("TTC_CODEX_EFFORT sets model_reasoning_effort for codex only", async () => {
  const r = start(network, history, defaults, "ai");
  const reply = () => ({
    stdout: [
      { type: "item.completed", item: { type: "agent_message", text: JSON.stringify(actions) } },
      { type: "turn.completed", usage: { input_tokens: 1, output_tokens: 1 } },
    ]
      .map((e) => JSON.stringify(e))
      .join("\n"),
  });
  const ask = async (env) => {
    const calls = [];
    const out = await operate("codex:gpt-6-astra", observe(r), undefined, { env, spawn: fakeSpawn(reply, calls), found: installed });
    return { out, args: calls.find((c) => c.args[0] === "exec").args };
  };
  const med = await ask({ PATH: "/x", TTC_CODEX_EFFORT: "medium", TTC_CLAUDE_CODE_EFFORT: "max" });
  assert.equal(med.args[med.args.indexOf("-c") + 1], 'model_reasoning_effort="medium"');
  assert.ok(med.args.indexOf("-c") < med.args.indexOf("-"), "config flag must precede the stdin marker");
  assert.equal(med.out.model.effort, "medium");
  for (const env of [{ PATH: "/x" }, { PATH: "/x", TTC_CODEX_EFFORT: 'high" --x' }, { PATH: "/x", TTC_CLAUDE_CODE_EFFORT: "low" }]) {
    const plain = await ask(env);
    assert.ok(!plain.args.includes("-c"));
    assert.equal(plain.out.model.effort, undefined);
  }
});

test("codex reads the JSONL reply and failures stop the run", async () => {
  const r = start(network, history, defaults, "ai");
  const calls = [];
  const ok = fakeSpawn(
    () => ({
      stdout: [
        { type: "thread.started", thread_id: "t" },
        { type: "item.completed", item: { type: "agent_message", text: JSON.stringify(actions) } },
        { type: "turn.completed", usage: { input_tokens: 7, cached_input_tokens: 4, output_tokens: 9, reasoning_output_tokens: 6 } },
      ]
        .map((e) => JSON.stringify(e))
        .join("\n"),
    }),
    calls,
  );
  const out = await operate("codex:gpt-6-astra", observe(r), undefined, { env: { OPENAI_API_KEY: "k" }, spawn: ok, found: installed });
  const call = calls.find((c) => c.args[0] === "exec");
  assert.ok(call.input.startsWith(system));
  assert.equal(call.opts.env.OPENAI_API_KEY, undefined);
  assert.equal(call.args[call.args.indexOf("-s") + 1], "read-only");
  assert.deepEqual(out.usage, { input: 7, cached: 4, output: 9, reasoning: 6 });
  assert.match(out.warnings.join(" "), /read-only shell/);

  const deps = (reply) => ({ env: {}, spawn: fakeSpawn(reply), found: installed });
  await assert.rejects(
    operate("codex:gpt-6-astra", observe(r), undefined, deps(() => ({ stdout: JSON.stringify({ type: "turn.failed", error: { message: "Usage limit reached" } }) }))),
    /Usage limit reached/,
  );
  await assert.rejects(
    operate("claude-code:claude-haiku-5-5", observe(r), undefined, deps(() => ({ stdout: JSON.stringify({ subtype: "success", is_error: true, result: "Not logged in" }) }))),
    /Not logged in/,
  );
  await assert.rejects(
    operate("claude-code:claude-haiku-5-5", observe(r), undefined, deps(() => ({ stdout: JSON.stringify({ subtype: "success", result: "I would repair line 1" }) }))),
    /Invalid decision envelope/,
  );
  await assert.rejects(
    operate("claude-code:claude-haiku-5-5", observe(r), undefined, deps(() => ({ code: 1, stderr: "boom" }))),
    /exit 1\)\. boom/,
  );
  await assert.rejects(
    operate("claude-code:other-model", observe(r), undefined, deps(() => ({ stdout: "{}" }))),
    /Operator unavailable/,
  );
});

test("grok-build runs one turn without auto-approved tools, no xAI key, and failures stop the run", async () => {
  const r = start(network, history, defaults, "ai");
  const calls = [];
  const spawn = fakeSpawn(() => ({ stdout: "Here is the plan:\n" + JSON.stringify(actions) + "\n" }), calls);
  const env = { PATH: "/x", XAI_API_KEY: "xai-secret", TTC_GROK_MODELS: "grok-4.7" };
  const listed = (await operators(env, (cmd) => cmd === "grok")).operators.filter((m) => m.subscription);
  assert.deepEqual(listed.map((m) => [m.id, m.label, m.cli]), [["grok-build:grok-4.7", "SuperGrok subscription", "grok"]]);
  const out = await operate("grok-build:grok-4.7", observe(r), undefined, { env, spawn, found: installed });
  const call = calls.find((c) => c.args.includes("-p"));
  assert.equal(call.cmd, "grok");
  assert.equal(call.opts.shell, undefined);
  assert.equal(call.opts.env.XAI_API_KEY, undefined);
  assert.ok(call.args[call.args.indexOf("-p") + 1].startsWith(system));
  assert.equal(call.args[call.args.indexOf("-m") + 1], "grok-4.7");
  assert.equal(call.args[call.args.indexOf("--max-turns") + 1], "1");
  assert.equal(call.args[call.args.indexOf("--cwd") + 1], call.opts.cwd);
  assert.ok(!call.args.includes("--always-approve"));
  assert.equal(out.model.provider, "grok-build");
  assert.equal(out.model.effort, undefined);
  assert.deepEqual(out.usage, { input: null, cached: null, output: null, reasoning: null });
  assert.match(out.warnings.join(" "), /no switch to turn tools off/);

  const deps = (reply) => ({ env: {}, spawn: fakeSpawn(reply), found: installed });
  await assert.rejects(operate("grok-build:grok-4.7", observe(r), undefined, deps(() => ({ code: 1, stderr: "Not logged in. Run grok login." }))), /Grok Build stopped \(exit 1\)\. Not logged in/);
  await assert.rejects(operate("grok-build:grok-4.7", observe(r), undefined, deps(() => ({ stdout: "I would repair line 1" }))), /Invalid decision envelope/);
});

test("aborting a subscription call kills the CLI", async () => {
  const r = start(network, history, defaults, "ai");
  const calls = [];
  const ctrl = new AbortController();
  const pending = operate("claude-code:claude-haiku-5-5", observe(r), ctrl.signal, {
    env: {},
    spawn: fakeSpawn(() => "hang", calls),
    found: installed,
  });
  await new Promise((ok) => setTimeout(ok, 20));
  ctrl.abort();
  await assert.rejects(pending, /Run stopped/);
  assert.ok(calls.find((c) => c.args[0] === "-p").child.killed);
});

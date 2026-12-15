import test from "node:test";
import assert from "node:assert/strict";
import { MockLanguageModelV4 } from "ai/test";
import { operate, operators, promptDigest, split } from "./operator.js";
import { start, observe, advance, defaults, version } from "../engine/simulator.js";
import network from "../../public/data/network.json" with { type: "json" };
import history from "../../public/data/incidents.json" with { type: "json" };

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

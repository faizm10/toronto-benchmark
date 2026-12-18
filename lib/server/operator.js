import { createHash } from "node:crypto";
import { generateText, Output } from "ai";
import { models as ollamaModels } from "./runner.js";
import { askSubscription, subscriptionCatalog, subscriptions } from "./subscriptions.js";
import { economy, version } from "../engine/simulator.js";
// This adapter cannot select an arbitrary endpoint or receive an arbitrary system prompt.
// Every provider receives the same system prompt, observation and validation.
export const system = `Lead a hypothetical Toronto transit authority over many years. Manage capital, geography, service and assets jointly. Maximize completed weekday journeys under uncertain demand while sustaining the network. Decide where and when to build or withdraw services. You may choose no construction. Every year choose up to 16 ordered tool calls as actions. Prior status, quotes and outcomes are in projects. A rejected tool has no effect. No automatic retry.
Executive tools (each requires type and reason):
propose: unique id (letter followed by at most 15 letters, digits, _ or -), kind, name, expected (integer additional completed weekday trips), stops. Example {"type":"propose","kind":"extend","id":"E1","name":"East","expected":12500,"stops":["KENNEDY",{"name":"East stop","xy":[-79.25,43.75]}],"reason":"Serve an eastern catchment"}. Use geography ordered by line as [ID,longitude,latitude]. New xy within bounds [west,south,east,north]. Space stops 0.3-4 km, away from existing stops, no crossings within a path. Max 8 stops, 18 km, 8 projects. kind new: 3+ stops including TTC ID and new coordinate. extend: terminal ID then new stops. infill: adjacent TTC IDs around a new midpoint. transfer: two different-line TTC IDs within 1.6km. revise: same fields before commitment, discards quote.
Other tools require id: quote obtains construction cost, trains and duration. commit only after quote year with first instalment available. Equal capital draws start next year. pause, resume, cancel before opening. equip buys amount dedicated trains $45M each from capital delivered next year, up to quote.trains plus due replacements. Dedicated trains retire after 20 years. Order replacements equal to due before retirement to avoid losing service. After opening dispatch amount 50 or 100 percent using operating funds, all trains required. pattern with skip array of zero-based interior new stop indices on an open or closed new line or extension changes stopping pattern, [] restores all. Skipping loses that catchment and raises capacity 4% per bypass. maintain spends integer amount of operating funds on project backlog. close suspends open project, dispatch restores, remove permanently retires closed project for 5% build plus backlog. Only additions can be closed. allocate without id shifts amount up to 150M capital per year into operating funds for core repairs, fleet or new services. Capital accumulates separately. Dispatch only after works finish. Demand = nominal times synthetic times uncertainty 0.75-1.25 with growth. Annual operating cost = quote.annual times service fraction. Include a short benefit field for anticipated effects.
 Use only the supplied data. Maximize delivered trips up to reference service, keep demand below capacity, improve reliability, avoid negative closing cash and reduce maintenance backlog. All money is CAD millions. Funds include opening cash. Committed is this year's ongoing operations before changes. Unspent operating funds carry up to 150; deficits persist. Per line service is percent of base trips. Change by -5 or 5 within 85-115. Annual operating cost scales as .4+.006*service times the line share of base operating cost. Repair 1-80 million up to opening backlog to remove work before wear. Renew 1-3 trains at 45 each paid now, delivered next year to reduce age. Event means extra wear of 12, shock multiplies incidents. Higher backlog and age reduce reliability. Demand and capacity are weekday boardings. New wear approximates (36+.55*age)*service/100*wear. One approved action of each type per line. Actions execute in order. Return JSON only {"summary":"One to three sentences for the public on this year's plan and why","actions":[{"line":1,"type":"repair","amount":45,"reason":"Reduce overdue work"}]}. Use service, repair and renew for the protected lines in the observation (1 and 2; engine toronto-network-6 adds Line 4 Sheppard, a short five-station line that starts well below capacity), or the executive tools above. Use integer amounts. Give a short public rationale per request under 320 characters. Omit private reasoning. Empty actions means hold. The provincial Ontario Line is outside your control. Its observation field reports construction status only until it opens. After opening it relieves part of Line 1 demand at the busiest point.
Engine 4 levers. Riders choose between the subway and other modes: each line's demand is its commuter market times the subway share. Share moves about 40% of the way each year toward a level set by the average fare and trip time. Trip time rises with slow zones and crowding above capacity. Operating funds are a fixed subsidy plus last year's fare revenue (fare times completed trips times 310 days). fare: {"type":"fare","amount":25,"reason":"..."} changes the average fare by -50, -25, 25 or 50 cents within fareBounds, once a year. Each line's track lists sections with condition 0-100. Sections wear every year at rates you are not told, faster with more service and disruptions. Below slowBelow a section is a slow zone, below severeBelow a severe slow zone, and both lengthen trips. track: {"type":"track","line":1,"section":0,"method":"weekend","reason":"..."} renews one section to 100 from operating funds, up to trackLimit per line per year. weekend costs less but closes the line on weekends and loses about 1.5% of that line's riders this year, and a few do not return. overnight costs more with no daytime closures. borrow: {"type":"borrow","amount":200,"reason":"..."} adds capital now, once a year, within debtLimit. From next year interestRate plus principalShare of the debt is due from operating funds as debtService. repay: {"type":"repay","amount":100,"reason":"..."} pays debt from capital. Score: completed weekday trips minus penalties for operating deficits, debt service above 15% of funds, severe slow zones and maintenance backlog above $400M, averaged over all years.
Engine 5 demand and stops. demandMap lists the 1 km blocks with the most 2021 Census residents living more than 800 m from any station or live project stop, as [longitude, latitude, residents, km to nearest stop]. Residents show where people live, not jobs or other destinations. A new stop's catchment is the unserved residents within 800 m who are nearest to it, divided by demandReference (residents near a typical existing station), capped at 2. Nominal trips are 13500 per 1.0 of catchment, so place stops where unserved residents are. A stop of your committed or built new line or extension can anchor a new line or extension as "projectId:stopIndex"; an extension may start from that line's first or last stop. addstop: {"type":"addstop","id":"E1","at":3,"stop":{"name":"New stop","xy":[-79.4,43.7]},"reason":"..."} inserts a stop before index at; at equal to the number of stops appends. Before commitment it redraws the plan and voids the quote. During construction it adds 120 plus 230 per added km to the build cost. On a built line it is paid now from capital, opens two years later, and the line may need more trains at once. dropstop: {"type":"dropstop","id":"E1","at":2,"reason":"..."} closes a non-anchor stop permanently with no refund. One stop edit per project per year, at most 10 stops per line.`;
export const promptDigest = createHash("sha256").update(system).digest("hex");

// Hosted providers appear only when their key is set on the server (.env.local).
// Override a provider's list with TTC_<PROVIDER>_MODELS="id-a,id-b".
export const hosted = {
  anthropic: {
    label: "Anthropic",
    env: "ANTHROPIC_API_KEY",
    models: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
  },
  openai: {
    label: "OpenAI",
    env: "OPENAI_API_KEY",
    models: ["gpt-6-astra", "gpt-5.4-mini"],
  },
  google: {
    label: "Google",
    env: "GOOGLE_GENERATIVE_AI_API_KEY",
    models: ["gemini-4-argon", "gemini-3.5-flash"],
  },
  xai: {
    label: "xAI",
    env: "XAI_API_KEY",
    models: ["grok-4.7", "grok-4.6"],
    // Reasoning tokens count toward the output cap. A high-effort year can use well over 1,600.
    maxOutputTokens: 128000,
    effortEnv: "TTC_XAI_EFFORT",
    efforts: ["low", "medium", "high", "xhigh"],
  },
};
// Optional reasoning effort (TTC_XAI_EFFORT). Unset or unknown keeps the provider default and
// records no effort, so a default run stays distinct from one that asked for a level.
export function hostedEffort(provider, env = process.env) {
  const spec = hosted[provider];
  if (!spec?.efforts) return undefined;
  const level = (env[spec.effortEnv] || "").trim().toLowerCase();
  return spec.efforts.includes(level) ? level : undefined;
}
const settings = { temperature: 0.2, maxOutputTokens: 1600 };
// Node's HTTP/2 client gives up after 5 minutes without response headers. A high-effort
// Grok year can think longer than that, so the xAI client waits until the run's own abort.
let xaiDispatcher;
async function xaiModel(name, key) {
  const { createXai } = await import("@ai-sdk/xai");
  if (!xaiDispatcher) {
    const { Agent } = await import("undici");
    xaiDispatcher = new Agent({ headersTimeout: 40 * 60 * 1000, bodyTimeout: 40 * 60 * 1000 });
  }
  return createXai({
    apiKey: key,
    fetch: (input, init) => fetch(input, { ...init, dispatcher: xaiDispatcher }),
  })(name);
}
const MODEL_ID = /^[A-Za-z0-9._:\/-]{1,80}$/;

function catalog(env = process.env) {
  return Object.entries(hosted).flatMap(([provider, p]) => {
    if (!env[p.env]?.trim()) return [];
    const list = (env["TTC_" + provider.toUpperCase() + "_MODELS"] || "")
      .split(",")
      .map((x) => x.trim())
      .filter((x) => MODEL_ID.test(x));
    const effort = hostedEffort(provider, env);
    return (list.length ? list : p.models).map((name) => ({
      id: provider + ":" + name,
      provider,
      label: p.label,
      name,
      hosted: true,
      ...(effort ? { effort } : {}),
    }));
  });
}

// Lists local Ollama models (if running), subscription CLIs (if installed) and hosted models
// (if keyed). Never returns keys. `found` lets tests fake which CLIs are installed.
export async function operators(env = process.env, found) {
  let local = [],
    ollama = true;
  try {
    local = (await ollamaModels()).map((m) => ({
      id: "ollama:" + m.name,
      provider: "ollama",
      label: "Ollama",
      name: m.name,
      digest: m.digest,
      hosted: false,
    }));
  } catch {
    ollama = false;
  }
  return { ollama, operators: [...local, ...subscriptionCatalog(env, found), ...catalog(env)] };
}

export function split(id) {
  const at = typeof id === "string" ? id.indexOf(":") : -1;
  if (at < 1) throw Error("Choose an operator");
  return [id.slice(0, at), id.slice(at + 1)];
}

// The reply: ordered actions plus an optional public summary of the year's plan.
function envelope(value) {
  const actions = value?.actions;
  if (!Array.isArray(actions) || actions.length > economy.actions)
    throw Error("Invalid decision envelope. Run stopped.");
  const summary =
    typeof value.summary === "string" && value.summary.trim()
      ? value.summary.trim().replace(/\s+/g, " ").slice(0, 600)
      : null;
  return { actions, summary };
}

async function providerModel(provider, name, env) {
  const key = env[hosted[provider].env]?.trim();
  if (provider === "anthropic")
    return (await import("@ai-sdk/anthropic")).createAnthropic({ apiKey: key })(name);
  if (provider === "openai")
    return (await import("@ai-sdk/openai")).createOpenAI({ apiKey: key })(name);
  if (provider === "xai") return xaiModel(name, key);
  return (await import("@ai-sdk/google")).createGoogleGenerativeAI({ apiKey: key })(name);
}

async function local(name, observation, signal) {
  const model = (await ollamaModels()).find((x) => x.name === name);
  if (!model) throw Error("Check local model and observation");
  const res = await fetch("http://127.0.0.1:11434/api/generate", {
    method: "POST",
    signal,
    body: JSON.stringify({
      model: name,
      system,
      prompt: JSON.stringify(observation),
      stream: false,
      format: "json",
      ...(name.startsWith("qwen3.5") ? { think: false } : {}),
      options: {
        temperature: 0.2,
        seed: observation.year,
        num_predict: 1600,
        num_ctx: 16384,
      },
    }),
  });
  if (!res.ok) throw Error("Local inference failed");
  const output = await res.json();
  return {
    ...envelope(JSON.parse(output.response)),
    model: { provider: "ollama", name, digest: model.digest },
    usage: { input: output.prompt_eval_count ?? null, cached: null, output: output.eval_count ?? null, reasoning: null },
  };
}

// `deps.model` lets tests pass a mock language model. Production builds the provider client.
export async function operate(id, observation, signal, deps = {}) {
  const env = deps.env ?? process.env;
  if (!Number.isInteger(observation?.year) || !Array.isArray(observation.lines))
    throw Error("Check local model and observation");
  const [provider, name] = split(id);
  const began = performance.now();
  let result;
  if (provider === "ollama") result = await local(name, observation, signal);
  else if (subscriptions[provider]) {
    if (!subscriptionCatalog(env, deps.found).some((m) => m.id === id))
      throw Error("Operator unavailable. Check that the CLI is installed and the model is listed.");
    const reply = await askSubscription(provider, name, system, observation, signal, deps);
    result = { ...reply, ...envelope(reply.value) };
    delete result.value;
  } else {
    if (!catalog(env).some((m) => m.id === id))
      throw Error("Operator unavailable. Check the provider key and model list.");
    const effort = hostedEffort(provider, env);
    const response = await generateText({
      model: deps.model ?? (await providerModel(provider, name, env)),
      instructions: system,
      prompt: JSON.stringify(observation),
      output: Output.json(),
      ...settings,
      ...(hosted[provider].maxOutputTokens ? { maxOutputTokens: hosted[provider].maxOutputTokens } : {}),
      // Do not keep the response, including private reasoning, on the provider.
      ...(provider === "xai"
        ? { providerOptions: { xai: { store: false, ...(effort ? { reasoningEffort: effort } : {}) } } }
        : {}),
      seed: observation.year,
      // One retry for a fast provider error. xAI calls can run for many minutes, so a retry
      // would repeat that wait; a failed year is resumed from the sidecar instead.
      maxRetries: provider === "xai" ? 0 : 1,
      abortSignal: signal,
    });
    result = {
      ...envelope(response.output),
      model: {
        provider,
        name,
        id: response.response?.modelId ?? name,
        digest: null,
        ...(effort ? { effort } : {}),
      },
      // Providers may ignore temperature or seed. Record what they reported.
      warnings: (response.warnings ?? []).map((w) =>
        String(w.message ?? w.feature ?? w.setting ?? w.type).slice(0, 160),
      ),
      // Reasoning tokens are part of output; cached tokens are part of input.
      usage: {
        input: response.usage?.inputTokens ?? null,
        cached: response.usage?.inputTokenDetails?.cacheReadTokens ?? null,
        output: response.usage?.outputTokens ?? null,
        reasoning: response.usage?.outputTokenDetails?.reasoningTokens ?? null,
      },
    };
  }
  return { ...result, ms: Math.round(performance.now() - began), version, system, promptDigest };
}

import { models } from "./runner.js";
import { version } from "./simulator.js";
// This adapter cannot select a remote endpoint or receive an arbitrary system prompt.
export const system = `Lead a hypothetical Toronto transit authority over many years. Manage capital, geography, service and assets jointly. Maximize completed weekday journeys under uncertain demand while sustaining the network. Decide where and when to build or withdraw services. You may choose no construction. Every year choose up to 12 ordered tool calls as actions. Prior status, quotes and outcomes are in projects. A rejected tool has no effect. No automatic retry.
Executive tools (each requires type and reason):
propose: unique id (letter followed by at most 15 letters, digits, _ or -), kind, name, expected (integer additional completed weekday trips), stops. Example {"type":"propose","kind":"extend","id":"E1","name":"East","expected":12500,"stops":["KENNEDY",{"name":"East stop","xy":[-79.25,43.75]}],"reason":"Serve an eastern catchment"}. Use geography ordered by line as [ID,longitude,latitude]. New xy within bounds [west,south,east,north]. Space stops 0.3-4 km, away from existing stops, no crossings within a path. Max 8 stops, 18 km, 8 projects. kind new: 3+ stops including TTC ID and new coordinate. extend: terminal ID then new stops. infill: adjacent TTC IDs around a new midpoint. transfer: two different-line TTC IDs within 1.6km. revise: same fields before commitment, discards quote.
Other tools require id: quote obtains construction cost, trains and duration. commit only after quote year with first instalment available. Equal capital draws start next year. pause, resume, cancel before opening. equip buys amount dedicated trains $45M each from capital delivered next year, up to quote.trains plus due replacements. Dedicated trains retire after 20 years. Order replacements equal to due before retirement to avoid losing service. After opening dispatch amount 50 or 100 percent using operating funds, all trains required. pattern with skip array of zero-based interior new stop indices on an open or closed new line or extension changes stopping pattern, [] restores all. Skipping loses that catchment and raises capacity 4% per bypass. maintain spends integer amount of operating funds on project backlog. close suspends open project, dispatch restores, remove permanently retires closed project for 5% build plus backlog. Only additions can be closed. allocate without id shifts amount up to 150M capital per year into operating funds for core repairs, fleet or new services. Capital accumulates separately. Dispatch only after works finish. Demand = nominal times synthetic times uncertainty 0.75-1.25 with growth. Annual operating cost = quote.annual times service fraction. Include a short benefit field for anticipated effects.
 Use only the supplied data. Maximize delivered trips up to reference service, keep demand below capacity, improve reliability, avoid negative closing cash and reduce maintenance backlog. All money is CAD millions. Funds include opening cash. Committed is this year's ongoing operations before changes. Unspent operating funds carry up to 150; deficits persist. Per line service is percent of base trips. Change by -5 or 5 within 85-115. Annual operating cost scales as .4+.006*service times the line share of base operating cost. Repair 1-80 million up to opening backlog to remove work before wear. Renew 1-3 trains at 45 each paid now, delivered next year to reduce age. Event means extra wear of 12, shock multiplies incidents. Higher backlog and age reduce reliability. Demand and capacity are weekday boardings. New wear approximates (36+.55*age)*service/100*wear. One approved action of each type per line. Actions execute in order. Return JSON only {"actions":[{"line":1,"type":"repair","amount":45,"reason":"Reduce overdue work"}]}. Use service, repair and renew for protected lines 1 and 2, or the executive tools above. Use integer amounts. Give a short public rationale per request under 320 characters. Omit private reasoning. Empty actions means hold.`;
export async function operate(name, observation, signal) {
  const model = (await models()).find((x) => x.name === name);
  if (
    !model ||
    !Number.isInteger(observation?.year) ||
    !Array.isArray(observation.lines)
  )
    throw Error("Check local model and observation");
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
  const { actions } = JSON.parse(output.response);
  if (!Array.isArray(actions) || actions.length > 12)
    throw Error("Invalid decision envelope. Run stopped.");
  return { actions, model, version, system };
}

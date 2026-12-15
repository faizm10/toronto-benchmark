import { operate } from "./operator.js";
import { models, run } from "./runner.js";
export function localApi(server) {
  let busy = false;
  server.middlewares.use("/api/bench", async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    const send = (status, data) => {
      res.statusCode = status;
      res.end(JSON.stringify(data));
    };
    if (
      !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        req.socket.remoteAddress,
      ) ||
      !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host) ||
      (req.headers.origin &&
        req.headers.origin !== "http://" + req.headers.host)
    )
      return send(403, { error: "Local only" });
    if (req.method === "GET") {
      try {
        return send(200, await models());
      } catch {
        return send(503, { error: "Start Ollama to run a model." });
      }
    }
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json" ||
      req.headers["x-ttc-run"] !== "1"
    )
      return send(400, { error: "Invalid request" });
    if (busy) return send(409, { error: "Another run is active." });
    busy = true;
    const abort = new AbortController();
    res.on("close", () => abort.abort());
    try {
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 60000) throw Error("Request too long");
      }
      const { name, year, observation } = JSON.parse(body);
      if (req.url === "/operate")
        return send(
          200,
          await operate(
            name,
            observation,
            AbortSignal.any([abort.signal, AbortSignal.timeout(150000)]),
          ),
        );
      send(
        200,
        await run(
          name,
          year,
          AbortSignal.any([abort.signal, AbortSignal.timeout(120000)]),
        ),
      );
    } catch (e) {
      send(422, { error: e.message });
    } finally {
      busy = false;
    }
  });
}

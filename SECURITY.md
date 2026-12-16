# Security policy

## Reporting a vulnerability

Please don't report security problems in a public issue. Use GitHub's private reporting instead: open the repository's **Security** tab and choose **Report a vulnerability**. If that option isn't available, open an issue asking for a private contact, without any details of the problem.

Include what you found, how to reproduce it and what an attacker could do with it. You should get a reply within a week. This is a volunteer project, so fixes may take longer.

## Supported versions

Only the latest commit on `main` is supported.

## How the app is meant to run

The app is designed for local use on your own machine. Reports are most useful when they break one of these assumptions:

- **Loopback only.** `npm run dev` and `npm start` bind to `127.0.0.1`. The inference routes under `/api/bench` also reject requests whose `Host`, `Origin` or `X-Forwarded-For` headers aren't loopback, which blocks DNS rebinding and cross-site requests from a browser on this machine. These header checks don't replace the loopback binding. Anyone who can reach these routes can spend your API credit or your Claude or ChatGPT plan, so don't expose the server to a network.
- **Keys stay on the server.** `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` and `GOOGLE_GENERATIVE_AI_API_KEY` are read only by server code. They must never appear in browser bundles, logs, API responses or exports. Only `NEXT_PUBLIC_MAPBOX_TOKEN`, a restricted public token, belongs in the browser.
- **Subscription CLIs are sandboxed.** The `claude` and `codex` CLIs run without a shell, in an empty temporary folder, with provider keys removed from their environment. Claude Code runs with no tools. Codex runs with a read-only sandbox.
- **Model output is untrusted.** The simulator validates every action a model returns. Invalid actions are logged and rejected.

Out of scope: running the server on a public network against this advice, and the security of third-party providers and CLIs themselves.

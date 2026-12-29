# Revision-Aware Reads for React

[![CI](https://github.com/Echo-Scorpion/revision-aware-reads/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Echo-Scorpion/revision-aware-reads/actions/workflows/ci.yml)

**What happens when the first A comes back last?** Open drawing A, switch to B, then return to A. The newest request finishes first. Both A replies have the right part and revision, yet accepting the older one would silently replace the drawing.

This project gives React developers two ways to address that race. Replay controlled replies against an existing reader, or use a hook that gives each viewer its own request generation. One generation owns the value, loading state and error together. A late failure or cleanup cannot clear the next request’s spinner.

**Evaluation candidate · `0.2.0-local.2` · ESM.** Build from source. There is no published package or release. The evaluation missed its target for reducing recurring integration effort. Team adoption, payback and real-world performance remain unverified. Keep a reader that already passes the checks.

## Reproduce A → B → A

From a source checkout, use Node.js 24 or 25.2.1 and npm 11. No browser, service or Python installation is needed for this example. On Windows, substitute `npm.cmd` if PowerShell blocks npm scripts.

```sh
npm ci --ignore-scripts
npm run build:lib
node cli.mjs examples/01-a-b-a
```

The last command prints one line.

```json
{"history":[["a1","loading",null],["b1","loading",null],["a2","loading",null],["a2","ready","fresh"],["a2","ready","fresh"],["a2","ready","fresh"],["a2","ready","fresh"]],"ignored":[5,6,7]}
```

At step 4, `a2` becomes ready with `fresh`. Steps 5–7 bring the first A’s success, B’s error and the first A’s cleanup. All three are ignored. Compare the [input](examples/01-a-b-a/input.json) with the [expected history](expected/01-a-b-a.json) or read the [trace contract](SPEC.md).

## Try the same race in a browser

Run `npm run build` and open `dist/revision-desk.html` from disk. Select **Replay A → B → A**. Request 03 stays visible after the two late replies. All drawings, quantities, parts and suppliers are fictional.

![Revision desk showing guide rail 0007, revision A, quantity 4. Request 03 loaded and requests 02 and 01 were ignored.](docs/revision-desk.png)

- **Drawing** — Turn on **Hold replies**, switch to B and back to A, then advance the snapshot under **Read conditions**. Return the earlier A, then the newest request. Quantity changes from 4 to 6. Fail B and the new drawing stays visible.
- **Part search** — Search for `rail`, return the result and enable **Preview previous search**. Refresh. The labelled preview expires 30 seconds after success or immediately on a different search or workspace.
- **Supplier history** — Switch S7 → S8 → S7. Return the newest request. The 90-day window includes a zero-quantity row. Try **Invalid data**, return a fresh request, restore **Current** and retry.

Use **Reader** to repeat the exercise with TanStack Query. Try **Go offline** and **Revoke access** during a read. For **Link tabs**, run `npm run dev` and open the printed loopback URL in two tabs. Each tab must recheck its own access.

## Use it in a test application

After building, run `npm pack --ignore-scripts`. Install the resulting archive and the peers for your chosen entry point using the [integration guide](docs/usage.md). A production React test page with a DOM can run this check.

```ts
import {useSnapshotRead} from 'revision-aware-reads';
import {cachedBom} from 'revision-aware-reads/testing';
import {replayReact} from 'revision-aware-reads/testing/react';

const report = await replayReact(useSnapshotRead, cachedBom());
if (!report.timingAllowed) throw Error(JSON.stringify(report.difference));
```

Expect eight checkpoints, four requests and `difference: null`. The [worked cases](docs/cases.md) explain why the last quantity must be 6. Substitute your own compatible hook or use the framework-independent `replay` driver.

## Where the guarantee ends

- The typed hook checks nine identity fields and calls your decoder. The service must authorize the request and identify the snapshot it actually read. A client that copies the request key onto a reply cannot establish that.
- Use the hooks in client components. Until React commits a new selection, a pending transition may still show the previous one. Commit access revocation urgently. Server rendering and other browser engines are unverified.
- Strict Query readers use a separate client and request per viewer. Keep shared caching for reusable data. The library handles reads only. The host owns timeouts, writes, retries of mutations and recovery.

See [build and test instructions](CONTRIBUTING.md), [troubleshooting](docs/usage.md#troubleshooting), [security reporting](SECURITY.md) and [community expectations](CODE_OF_CONDUCT.md).

Licensed under [Apache-2.0](LICENSE) · [Notice](NOTICE) · [Third-party provenance](THIRD_PARTY.md)

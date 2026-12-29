# Contributing

Start with the [three-request trace](README.md#reproduce-a--b--a) and the [worked cases](docs/cases.md). For a bug, identify the **first wrong commit or frame**. A later correct display can hide a stale result.

## Setup

Use Node.js 24 with npm 11 (or Node 25.2.1 with npm 11), Python 3.13 or 3.14 on `PATH` as `python`, and a local Chrome installation. The command examples use npm. On Windows, `npm.cmd` works with a restricted PowerShell execution policy.

```sh
npm ci --ignore-scripts
npm run build
npm test
python verify.py --run node cli.mjs
```

The build compiles ESM and declarations, type-checks the demo and tests, and creates the standalone `dist/revision-desk.html`. The CLI verifier should report 10/10 matches. Plain `python verify.py` checks file readability only.

## Checks

| Command after setup | What it checks |
| --- | --- |
| `npm test` | Library build and serial unit tests for ownership, fixtures, contracts and exports |
| `npm run test:browser` | Real React transitions with controlled promises, Strict Mode, cache isolation, keyboard, mobile and two tabs |
| `npm run test:offline` | The built HTML with external requests blocked. Saves local screenshots in `artifacts/current/` |
| `npm run test:production -- --seed 17` | One deterministic schedule plus the fixed controls for both readers |
| `npm run test:package -- --smoke` | Archive contents, CLI, optional peers, guide types and a browser consumer on the current development React pair |
| `npm run verify` | Complete build, unit, CLI, browser, offline, production and three-version package checks |

Playwright uses one worker. Free loopback port 5184 before starting browser tests. The default browser channel is `chrome`. To match CI on Ubuntu, run `npx --no-install playwright install --with-deps chromium` and set `BROWSER_CHANNEL=chromium` in the shell (`export BROWSER_CHANNEL=chromium` or `$env:BROWSER_CHANNEL = "chromium"` in PowerShell). Peer tests install their own locked dependencies using npm. A cold cache needs network access.

The full production check covers seeds 0–999 per reader, then samples 200 serial releases per reader. Its p95 threshold of 16 ms is a local regression check. It measures release to DOM commit in that run, excludes network time and can vary under load. For a mismatch, inspect the reported event, request, commit or frame before rerunning the seed. Generated output stays in `work/`.

## Changes

- Keep data synthetic or use examples you have permission to share. Strip identifying details from screenshots and logs. Follow the [community expectations](CODE_OF_CONDUCT.md) and [security policy](SECURITY.md).
- Give each new rule an independent expected answer and explain how it follows. Include an adjacent case that must keep working. Exercise both readers when ownership changes. Use promises you can release manually, including a loader that ignores abort.
- The repository allowlists files in `.gitignore`. Add a precise entry for a new source, test or fixture. Register new unit test files in `test:unit`. Keep the archive list in `package.json` and the independent check in `scripts/check-package.mjs` aligned when changing shipped files.
- In a pull request, describe the observable change, reproduction, checks run and remaining gaps. Include provenance and license information for any new third-party material. Contributions are accepted under the [Apache License 2.0](LICENSE).

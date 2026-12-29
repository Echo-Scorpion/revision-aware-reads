# Sources and third-party notices

The TypeScript library, CLI, example traces, expected histories, test drivers, demo SVGs and styles are project sources. The inputs are synthetic. The drawing and supplier examples use fictional part codes, dates and quantities. No production service or outside dataset is needed. The [worked cases](docs/cases.md) show how to derive the answers.

The [screenshot](docs/revision-desk.png) shows the project's own demo after its initial replay. Recreate it with `npm run build` followed by `npm run test:offline` using Chrome. The drawing at 1440 pixels is saved as `artifacts/current/drawing-1440.png`. The image contains rendered text, with no embedded font files.

## Library and demo

The local library archive uses external peers. It contains no bundled React, Query or font implementation. The source checkout locks the following dependencies for the demo.

| Component | Origin | License |
| --- | --- | --- |
| React and React DOM 19.3.1, Scheduler 0.28.0 | [React](https://github.com/facebook/react) | MIT, Meta Platforms, Inc. and affiliates |
| React Query and Query Core 5.109.0 | [TanStack Query](https://github.com/TanStack/query) | MIT, Tanner Linsley |
| Inter variable, Latin, normal weight axis | [Inter](https://github.com/rsms/inter) via `@fontsource-variable/inter` 6.0.1 | SIL OFL 1.1, The Inter Project Authors |
| Playfair Display variable, Latin, normal weight axis | [Playfair Display](https://github.com/clauseggers/Playfair-Display) via `@fontsource-variable/playfair-display` 6.0.1 | SIL OFL 1.1, The Playfair Display Project Authors. Reserved Font Name “Playfair Display” |
| Build helpers | [Vite](https://github.com/vitejs/vite) 8.4.6 and [Rolldown](https://github.com/rolldown/rolldown) 1.6.0 | MIT, VoidZero Inc. and contributors |

The build embeds the unmodified Fontsource WOFF2 files. The standalone HTML carries the project license and applicable notices in `template#licenses`. Keep them with the demo. The multi-file build writes the same text to `dist/demo/licenses.txt`.

## Development tools

The npm lockfiles record registry sources, versions, integrity hashes and licenses. Development tools include TypeScript and Playwright (Apache-2.0), axe-core and its Playwright integration (MPL-2.0), and type definitions (MIT). These tools and the browser are installed separately. No browser executable or test tooling is redistributed in the library archive.

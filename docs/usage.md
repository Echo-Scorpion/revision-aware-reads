# Integrate one viewer

This is an ESM evaluation candidate. Use a test application first. The package is marked `private` to prevent accidental registry publishing. You can build, install and inspect it locally.

## Start with the verifier

In the source checkout, run `npm ci --ignore-scripts`, `npm run build:lib` and `npm pack --ignore-scripts`. Copy the archive into the consuming project's root. Run the first command below there. Add the second for a React DOM application and the third only for the Query adapter.

```sh
npm install --ignore-scripts ./revision-aware-reads-0.2.0-local.2.tgz
npm install react@19.3.1 react-dom@19.3.1
npm install @tanstack/react-query@5.109.0
```

Choose the smallest entry point that does the job.

| Import | Use | Required peers |
| --- | --- | --- |
| `revision-aware-reads/testing` | Framework-independent replay, fixtures and schedules | None |
| `revision-aware-reads/trace` | Original string-tuple state machine and runner | None |
| `revision-aware-reads` | Strict local reader, preview and advisory invalidation | React |
| `revision-aware-reads/query` | Isolated strict reader for a Query application | React and TanStack React Query |
| `revision-aware-reads/testing/react` | Real DOM probe for a compatible hook | React and React DOM |

The compatibility tests target matching React and React DOM 19.2.4, 19.3.0 and 19.3.1, with Query 5.109.0 where selected. Keep a compatible existing pair. The declared React range is `>=19.2.4 <20`. The package leaves all three peers optional so a trace runner can install alone. Install the peers required by your chosen entry before bundling.

In a browser test page with production React, replace the first argument below with a compatible application hook. A passing report contains `timingAllowed: true` and `difference: null`.

```ts
import {useSnapshotRead} from 'revision-aware-reads';
import {cachedBom} from 'revision-aware-reads/testing';
import {replayReact} from 'revision-aware-reads/testing/react';

const report = await replayReact(useSnapshotRead, cachedBom(true));
if (!report.timingAllowed) throw Error(JSON.stringify(report.difference));
```

The probe mounts a fresh root, controls promises, deliberately delivers after abort and disposes the root. Use one foreground page. The harness uses layout effects for commits and animation callbacks for sampled DOM. A sample cannot prove what an operator physically saw between frames. Only the production profile checks one load per deliberate read. Development Strict Mode can start and retire an extra effect.

For other frameworks, pass `replay(steps, perform)` an array of chronological checkpoints and a function that performs one event. Record **all** commits in order, pending frames during delivery, at least one post-event frame, current display and cumulative loader starts. Normalize ready data to a string that preserves all fields of interest. The oracle must come from independently known answers. Comparing two equivalent bugs cannot establish correctness. [Worked cases](cases.md) describe the positions and failure rules.

The React probe checks the actual key passed to its loader against the independent selection. When the reader exposes `key`, it checks that label on every commit too. For another driver, report a `requestMismatch` with its cumulative request position, mismatched field, expected value and actual value. A `selectionMismatch` uses the commit position within the event. If you can observe only the display and counts, report request and label identity as unverified.

For [two viewers side by side](cases.md#a-saved-draft-and-a-revised-supplier-quote), create a driver per viewer with `createReadDriver(hook, host)` from the React testing entry. Mount the saved viewer first. Use `await saved.observeDuring(() => live.perform(action))` to obtain the saved viewer's observation while the other view changes. Retain the live observation inside the callback if both histories matter. Check both against independent expectations with `replay`. An observe event started afterwards can miss an earlier incorrect commit. Run one operation at a time per driver and dispose both after the exercise.

Use `mismatchedReply('plant')` from the testing entry to exercise a correct request followed by a reply from another plant, then a retry. Repeat with each of the nine fields. Preserve the service's actual echo. Replacing it with the requested key hides exactly this failure.

### Test the application mapping

`replayConsumer` passes native filters through the application's own hook. Give it independently known wire keys, two distinct expected displays and one body the contract must reject. This small example uses the normal reader. Replace `useDrawingText` with a wrapper around your own caller. Use `useQuerySnapshotRead` for the same exercise with Query.

```ts
import {useSnapshotRead} from 'revision-aware-reads';
import {fixtureKey} from 'revision-aware-reads/testing';
import {replayConsumer, type ConsumerInput} from 'revision-aware-reads/testing/react';

type Filter = {part: string};
function useDrawingText({context, filter, ...transport}: ConsumerInput<Filter>) {
  const key = {...context, view:'drawing', entity:filter.part, contract:'drawing.v1'};
  return useSnapshotRead({...transport, key, decode(raw) {
    if (typeof raw !== 'string') throw TypeError();
    return raw;
  }});
}

export async function checkDrawing() {
  const key = {...fixtureKey(), contract:'drawing.v1'};
  const report = await replayConsumer(useDrawingText, {
    first:{filter:{part:'0007'}, key:{...key,entity:'0007'}},
    away:{filter:{part:'0012'}, key:{...key,entity:'0012'}},
    initial:{body:'4', text:'4'},
    updated:{body:'6', text:'6'},
    invalid:6,
  });
  if (!report.timingAllowed) throw Error(JSON.stringify(report.difference));
  return report;
}
```

Run `await checkDrawing()` in a browser page. Expect 26 steps and 11 requests. `context` contains workspace, plant, revision, source, snapshot and access epoch. Your mapper must supply view, entity and contract itself. The example assumes a successful result is displayed as text. For a structured reader, wrap the result in a hook that projects its ready value to the same string users see, preserving the other phases and controls. If the screen has additional rendering logic, also test the screen itself. This probe observes the wrapper's returned display.

By default the first A refresh succeeds late after the current A has settled. To deliver a retired failure while A is loading, pass `{when:'pending', outcome:'error'}` as the third argument. Test both `pending` and `settled` with `ok` and `error`. Set `currentFailure:'error'` to exercise a transport failure in place of the wrong source snapshot at step 14.

Supply cloneable raw values. For a malformed body whose prototype matters, use a synchronous factory such as `invalid: () => Object.assign(Object.create({clearedOn:null}), {quantity:'0'})`. This builds one fresh specimen for each replay and preserves the inherited field. A broken factory fails the test before the application mounts. Keep the expected displays independent of the decoder.

## Add a typed read

Keep the application’s access decision and service boundary. This fictional loader represents a validated service response. A real service must report the actual selection and source snapshot it read. Copying request metadata onto an unknown body on the client defeats this check.

```ts
import {readTextField, useSnapshotRead, type SnapshotKey} from 'revision-aware-reads';

export function useDrawing(
  key: SnapshotKey, granted: boolean, online: boolean,
  fetchDrawing: (key: SnapshotKey, signal: AbortSignal) => Promise<unknown>,
) {
  return useSnapshotRead({
    key, access: granted ? 'granted' : 'revoked', online,
    load: fetchDrawing,
    decode(raw) {
      const quantity = readTextField(raw, 'quantity');
      if (!/^\d+$/.test(quantity)) throw new TypeError();
      return {quantity};
    },
  });
}
```

`readTextField` is an optional helper in this source checkout. Build the library from this revision before using it. Keep a working decoder if your installed archive predates the helper.

The field must belong to a non-array object. Missing or inherited properties, numbers and `undefined` fail. Strings retain their whitespace, empty values and leading zeros. For a **required but nullable** field, use `readTextField(raw, 'clearedOn', 'nullable') ?? 'Pending'`. Only an explicit null produces the fallback.

This checks one field at a time. Validate dates, amounts, allowed states and other business rules in your decoder. For a contract that forbids unknown fields, check the entire unmodified object before projecting any values. Keep the original service echo intact.

Use exactly these nine string fields. An example request to the fictional service follows.

```json
{
  "view": "drawing", "workspace": "studio", "plant": "west",
  "entity": "0007", "revision": "A", "source": "catalog",
  "snapshot": "9007199254740993", "contract": "drawing.v1",
  "accessEpoch": "role-set-2"
}
```

- `view` identifies the consumer. Use `search` only for exploratory searches.
- `workspace` and `plant` are independent. Do not rely on unique part numbers across scopes.
- `entity` identifies all view inputs. Use `JSON.stringify([supplier,part,days])` for supplier history. Put any additional filter that changes the answer in a documented tuple. Empty search text is a deliberate choice.
- `revision` is the display revision. `source` identifies the authoritative data set. `snapshot` identifies its actual cut. Compare opaque strings exactly, including leading zeros.
- `contract` identifies the supported interpretation. A caller must provide a decoder for that version. If the service changes representation, change the decoder and the key together.
- `accessEpoch` identifies the host’s current entitlement context. Use an opaque marker without credentials. Set `access` to `revoked` immediately when rights are lost and change the epoch before restoration. The service still authorizes every request.

`load` returns an envelope with own properties `key` and `data`. It receives a frozen key and an abort signal. The key must match all nine fields exactly. Extra envelope metadata can coexist with this contract. The synchronous decoder must return a supported immutable value or throw. Reject unsupported representations, missing required nullable properties and unknown business states yourself. Do not return `undefined`. A contract failure displays a generic diagnostic. Present safe, user-facing transport errors since a loader’s rejection message can be displayed directly.

## Render and recover

Read the discriminated `phase` before using `value`. Loading, paused, revoked and idle have a null value and error. Only ready carries data. Only error carries a string message in `error`. A valid result may itself be empty or nullable. Use `generation` as a local diagnostic only.

- Changing identity, refreshing or retrying retires the last request. Cancel clears even a ready result. A cancelled read stays idle across reconnection. A new selection or explicit refresh begins again.
- Selection and permission belong in the same committed UI as the read. Apply revocation urgently. A screen inside a pending React transition may still represent the previous selection until the host commits. A deferred refresh or cancel for the earlier owner cannot regain control after the new selection commits.
- Set `online` to false when your application pauses a read. Reconnect after rechecking access and the source token. The library does not subscribe to navigator status, poll or retry automatically.
- Rejected stale promises never replace the current error. Offer `refresh()` after a failed attempt. A new function reference alone does not fetch. Change the relevant key or refresh.
- Keep search input state outside an engine switch. Render `useSearchPreview(read, 30000)` beside a single reader when the user explicitly opts in. Omit the duration to disable. Show the returned label and age, keep loading visible and prevent operational actions from using the preview. Age starts at the first committed success. It clears on timeout, identity change, cancellation, failure, pause, revocation or unmount. Browser timers may be delayed in a suspended tab.
- Use `connectReadInvalidation(name, recheck)` only where wanted. Check `supported` and call `close()` on disposal. `notify()` sends one versioned string. The host must validate permissions and identity locally and decide whether to refresh. Ignore signals while cancelled, paused or revoked. This is advisory. Open the demo in two tabs on the same loopback origin to exercise it.

## Incremental migration and rollback

1. Record the unmodified screen’s first commits, stale callbacks, requests and error recovery on fictional data. Preserve an independent switch back to that implementation.
2. Existing `useRevisionRead` and `useQueryRead` callers can retain the original string contract. Encode all identity dimensions in `scope` and `entity`. That API carries an error in `value` and has no built-in source or access gate. For operational views migrate to the typed envelope.
3. Mount a separate component for each reader. Use `useQuerySnapshotRead` from the Query entry in a Query application. It calls `fetchQuery` directly on a private client per viewer. It can read even while the host is restoring a cache. Set `access` to `revoked` until the host actually knows the viewer has permission. It shares the effect reader's ownership checks and uses Query for request execution and cancellation. This costs a client and a separate request per active viewer. Keep shared prefetching and deduplication for ordinary reusable resources. A prefetched value cannot satisfy a strict request on its own.
4. Run the same [cases](cases.md) on both. Switch components only at a mount boundary. Recreate the viewer and reload the selection after switching back. Never transfer a generation, a pending promise or a cached answer across engines. The local package matrix exercises effect → Query → effect.
5. If a real service cannot identify its source snapshot, keep that view on its existing verified path and leave the stronger guarantee unclaimed. The host owns writes, their recovery and the decision to release.

### Troubleshooting

| Symptom | What to check |
| --- | --- |
| Missing module or invalid hook call | Run `npm ls react react-dom @tanstack/react-query` in the consumer. Install the selected entry's peers and resolve any duplicate React installations. |
| Snapshot mismatch | Compare all nine fields with the actual service echo, including leading zeros and the access epoch. Refresh only after checking the source. |
| Incompatible reply | Inspect the contract version, required own fields and decoder. An omitted nullable field differs from an explicit null. Asynchronous decoders are unsupported. |
| Loading never ends | Check that the transport settles. Provide a host timeout or a cancel control. |
| Two starts in development | Check development Strict Mode. Reproduce with a production bundle and verify the retired promise cannot change the current view. |
| Preview missing or tabs silent | Only an identical, unexpired search qualifies. Use one origin for linked tabs and inspect `supported`. A signal requests a local recheck only. |

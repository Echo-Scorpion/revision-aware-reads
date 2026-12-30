# How the verifier decides

The [ten reference histories](../SPEC.md) are synthetic. Their expected answers follow the action rules in the contract. A callback rejected by ownership is still an observation. A second settlement of one JavaScript promise cannot occur in a browser. The CLI checks every duplicate and cleanup explicitly, and the DOM run observes the unchanged screen at those positions.

## Returning to a cached bill of materials

`cachedBom(false)` and `cachedBom(true)` have the same answer. The final event changes between success and error. The service in this exercise identifies two cuts as `9007199254740992` and `9007199254740993`. Converting them to JavaScript numbers would collapse distinct inputs.

| Step | Event | Expected display | Cumulative starts | Reason |
| --- | --- | --- | ---: | --- |
| 1 | Open A | Loading, empty | 1 | No accepted delivery |
| 2 | Complete 1 | Ready, 4 | 1 | First cut has four units |
| 3 | Hold B | Loading, empty | 2 | A is retired on the first commit |
| 4 | Return to A | Loading, empty | 3 | The warm result cannot decide the new read |
| 5 | Record two more units, keep revision A | Loading, empty | 4 | A different source cut is a different selection |
| 6 | Old A returns 4 | Loading, empty | 4 | Request 3 lost ownership |
| 7 | Current A returns 6 | Ready, 6 | 4 | Four plus two at the requested cut |
| 8 | B succeeds or rejects | Ready, 6 | 4 | B owns neither the value nor the spinner |

If the decoder returns 6 and the display commits 4, the control must report step 7, event `current A`, source `commit`, position 1, field `value`, expected `6` and actual `4`. Suppress timing for that history even if the next render repairs it.

Consider other ways to get a plausible final display with a wrong history.

- Change just the loader's workspace to `misrouted`. Even if the server echoes it and returns 4, step 1 must fail at `transport`, request 1, field `workspace`. The fixture asked for `studio`. The React probe checks all nine request fields independently before accepting the service echo.
- At step 8, put a loading frame before the final 6. Fail at frame 1 with phase `loading` instead of `ready`. B is retired. A loading frame is allowed during delivery of the current pending read, but a late callback cannot revive a spinner.
- Keep every request correct but label the first current result `elsewhere`. Step 7 must report commit 1, field `workspace`, expected `studio`. A correct quantity does not repair the wrong label.
- Deliver a retired B and schedule a change to 4 in its next animation callback. The probe remains mounted for a second sample after a reply. The faulty update fails at step 8, commit 1, field `value`. Waiting only for the first callback missed this update.

## Deferred refresh before an urgent return

Load S7 and display the first result. Schedule `startTransition(() => read.refresh())`. In the same turn use two separate `flushSync` calls to change the supplier to S8 and then S7. Check actual commits before waiting for React to finish deferred work.

| Committed selection | Generation | Required display | Total requests |
| --- | ---: | --- | ---: |
| S7 | 1 | Ready with the first result | 1 |
| S8 | 2 | Empty and loading | 2 |
| S7 again | 3 | Empty and loading | 3 |
| After deferred work | 3 | Still empty and loading | 3 |
| S7 reply | 3 | Ready with the new result | 3 |

A deferred update can replay from an earlier React state. In the previous build the second S7 commit displayed generation 1 again and a fourth request started. The current selection changes during render, independently from queued controls and deliveries. A notice from generation 1 cannot apply to generation 3. Repeat with a deferred cancel, with a failed or pending initial request, and with revocation or disconnection as the intervening state. The latter two start no read in generation 2. Expect two requests in those runs.

Cancel generation 3 before deferred work finishes. All three in-flight reads must retire, and generation 4 must stay idle through a late success or failure. When a reply and a control enter one React batch for the same owner, try both orders. Refresh must show empty loading and start exactly one replacement. Cancel must show idle and start none. The batched reply cannot appear even briefly.

## Wrong response, correct request

`mismatchedReply(field)` loads `previous`, refreshes and changes just one of the nine echoed fields. At step 4 expect a snapshot mismatch with no value, even for a change only to the access epoch. A reader that stamps its request over the reply displays `unrelated` instead. That fails at commit 1 with phase `ready` instead of `error`. A valid retry starts request 3 and displays `current`. An unreadable echo gets the same safe diagnostic.

## Exercise an application's own mapping

Use [the consumer example](usage.md#test-the-application-mapping) with two distinct request keys and two distinct displayed values. Keep the expected wire keys independent from the function that builds the real request. Supply cloneable raw bodies or use the malformed body factory for the invalid example. For a different renderer use `consumerHistory({first,away,initial,updated})`, where the first two properties are the expected keys and the last two are the displayed strings. Its reply tokens `initial`, `updated` and `invalid` identify which raw body to supply.

| Events | Required observation |
| --- | --- |
| 1–7 | Start A and display the initial reply. Refresh, switch away and return. By default reply 4 displays the updated value first. Late success 2 has the same key and must leave that value untouched. |
| 8–12 | Change workspace and deliver the other retired attempt, rejection 3 by default. Stay empty. Reject body 5 as incompatible, then display the initial fixture on retry 6. |
| 13–18 | Change the source snapshot, reject an old echo, retry, revoke, deliver the retired success and change the access epoch. The viewer stays revoked. |
| 19–26 | Restore, cancel, ignore the late rejection, refresh, pause, ignore the late success and reconnect. Only reply 11 can show the updated value. |

The helper appends a distinct suffix to each fictional context token. Choose a custom history where a service has different constraints. The supplier control uses a part with an empty lot and a second selection with explicit dates and lot `007`. Omitting the empty lot fails at request 1. Ignoring dates or coercing `007` to `7` fails at request 3. A missing nullable field must fail at step 10, while a non-null clearance must replace Pending at step 6.

With the pending schedule, swap steps 6 and 7. Late success or failure 2 must preserve loading until reply 4. With the settled schedule, it must preserve `0 · 2026-12-27` even when attempt 2 returns `8.00 · Pending`. A key-only guard fails both. The other retired attempt takes the opposite outcome. A service failure at step 14 must show `Service unavailable` when selected. Invalid schedule values fail before the run.

## A saved draft and a revised supplier quote

A buyer keeps draft D-9 open while comparing quote Q-17 for supplier S7 and part 0007. The saved viewer reads revision A from the drafts source, snapshot `07`. Its value stays `9.00 USD per 1 · Net 30` throughout the comparison. The live viewer reads from the offers source. Its selection includes supplier, part, quote, revision and source snapshot.

| Live event | Expected live display | Why |
| --- | --- | --- |
| Open B at 41 and complete request 1 | `10.50 USD per 1 · Net 30` | The displayed terms belong to the live offer. |
| Refresh B, inspect A, return to B | Loading with no terms on each first commit | Requests 2, 3 and 4 are distinct even though 2 and 4 have identical keys. |
| Request 2 arrives | Still loading | Only 4 could answer this selection. |
| The service announces B at 42 | Loading with no terms | Request 5 replaces 4 even though the revision letter is unchanged. |
| Request 5 succeeds, then 4 succeeds and 3 fails | `120.000 EUR per 10 · Net 45` | Price, currency, basis and payment terms come from one current reply. Neither late callback owns the result. |
| Refresh, omit `terms`, then retry successfully | Error with no price, then loading, then the full current offer | Terms are required. A previous payment period cannot fill a missing field. |

The example uses one draft request and seven live requests. Deliberately keeping the draft's `Net 30` with the new EUR price must fail at live step 8, event `current B`, first commit, field `value`. A correct price alone cannot validate the display.

Observe the saved viewer throughout each live action. If it briefly commits the new EUR offer and a layout effect immediately restores the saved USD terms, the first bad commit must still fail. Expect draft step 10, event `current B`, position 1, field `value`. The two initial draft steps explain the offset. After building the library, run `node scripts/proof.mjs --quotes` from the source checkout for both controls, both correct readers, the first A → B → A trace and the deferred-control checks.

An unmounted viewer has no selection to watch. Overlapping operations on one driver would reset the same recording. Both attempts must reject. If the other operation fails, propagate its error and allow a fresh observation. The fixture leaves one held read loading and expects a sampled frame with that same single request.

Each price is fictional text. The display does no currency or unit conversion. The service must identify the actual snapshot. The client cannot infer a newer quote from a price or detect a service that mislabels old terms.

## Independent handoffs

**Compatibility.** On generation 4, request balance v1 at source cut `9007199254740993`. Keep access and selection unchanged. This closed payload requires text `on_hand` and a nonnegative safe integer `held`. The body `{"on_hand":"0.00","held":0,"zone":"red"}` must fail before projection because it adds an unsupported field. The body `{"on_hand":"0.00","held":0}` must commit `0.00`. Neither the preceding value nor a late rejection can replace that outcome. The fictional decoder in `consumer/balance.ts` checks the raw object first.

**Ordered replay.** Keep scope red and revision 7 fixed. First load P-01 with quantity 4. Hold a fresh A request. Switch source to B and return quantity 6. Then deliver the older A result. The four exported observations are `cache-A` with 4, `switch-B` with no pages, `commit-B` with 6 and `late-A` still with 6. The driver also verifies the initial empty load and pending A refresh. Only business snapshots enter the ordered history. Request ordinals and decoder details stay in the UI test.

The production command writes `work/proof/ordered.json` locally after both readers agree with the known answers. The reference is the supplied fictional expectation. The candidate comes from the first commit or the unchanged current display. Change the final candidate quantity alone to `"4"` for a negative replay example. Expect observation 4, event `late-A`, candidate side, page 1, row 1, field `qty`, expected `"6"` and actual `"4"`. A service team can consume the history without adopting either reader. No external replay service is required or invoked.

## Independent examples

| Case | Action | Expected result and derivation |
| --- | --- | --- |
| Supplier scope | S7 → S8 → S7 in Studio, then Lab with West fixed | Only the last request in each scope can settle. In the demo Studio has 8.00, Lab adds 3. A different part adds 5. A 90-day window adds the older zero row. |
| Receipt interpretation | A row contains `clearedOn: null`, then the field is omitted in a separate reply | Null means pending clearance. Absence violates the required nullable field. Reject missing data, numeric quantities and unsupported formats. Preserve text `8.00` and `0`. |
| Own fields and rows | Move a required field onto the prototype or leave a hole in the list | Reject the body. Required fields and rows must belong to the actual record or list. An empty list is valid. |
| API mismatch | Echo the right revision with a different contract, snapshot, source or scope | Fail the current attempt before decoding. A later valid retry may recover. A stale failure has no effect. |
| Permission | Revoke during a held request, deliver it, restore under a new epoch | Immediate empty revoked state. No loader starts during revocation. Exactly one new read on restoration. |
| Connectivity | Disconnect while loading. Deliver after abort and reconnect | Remain paused until reconnect. Restart once. If the viewer was explicitly cancelled, remain idle. |
| Preview | Approve a 30 s search preview, receive matches at time 200 ms and refresh the identical search | Show only a labelled preview while loading before 30200 ms. At 30200 ms it expires. Any identity change or loss of access removes it immediately. |
| Two viewers | Request identical drawings twice and cancel only the first | Each viewer owns its own load. The second can still commit. Remounting starts a new owner. |
| Host cache | Supply a restored successful result, inherited placeholder or broad invalidation | A strict reader must still issue its own request and ignore shared responses. A deliberately unsafe cache control demonstrates the placeholder failure. |
| Restoration in progress | Mount A then switch to B while the enclosing Query restore flag is true. Finish B, clear the flag and reject A | Both selections start exactly once. B stays ready. The host's restore flag controls its shared cache only. |
| Rejected transport | Reject with an object with no primitive conversion or a throwing message getter, then retry | Show a generic read failure and allow recovery. Formatting the rejection must never strand a loading state or throw during render. |
| Linked tabs | Ask a second active viewer to recheck, then repeat after cancellation | Only the receiving active viewer may initiate a new read. No data or permission crosses tabs. |
| Faulty collector | Report the correct final result after a wrong first commit, omit a frame or add a load | Reject the earliest observed discrepancy. A final-only assertion would miss the defect. |

## Reproduce and interpret

`adversarialHistory(seed)` accepts an unsigned 32-bit integer. The local suite uses 0 through 999. Each schedule changes one identity dimension, returns to the earlier selection and varies refreshes, interruptions, callbacks and recovery. The expected answer tracks the latest permitted request number independently of the library reducer. It does not derive truth from the two readers agreeing.

Use `replayReact(hook, adversarialHistory(17))` in a foreground test page or `npm run test:production -- --seed 17` from the source checkout. For another renderer, call `replay(steps, perform)` instead. Each step names its event, action, full expected display and cumulative loader count. A no-op callback or unmount may omit a commit only when the step declares `requireCommit: false`. This flag cannot excuse an additional request or a changed display other than an unmount.

The report checks commits, waiting frames, settled frames, the current display and transport. A clean loading frame may precede a required ready or error commit when the previous checkpoint was loading and the request count is unchanged. Otherwise waiting frames must match the expected display. Require at least one final sample per event. Step numbers and positions are one-based. A mismatch stops at that checkpoint. Pass reports cannot validate the business truth of a faulty oracle, service permissions, unobserved frames or remote performance.

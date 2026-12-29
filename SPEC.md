# Revision-aware reads in React

A viewer selects a part or drawing while earlier requests are still in flight. The visible result must belong to the latest request instance. The same entity can be selected twice with another selection in between.

## Input and state

Read the ordered `actions` array in `input.json`. Use a pure TypeScript transition function so CLI traces and the React hook can share behavior. Each action is a tuple. Each history entry after an action is `[owner, phase, value]`.

Start at `[null, "idle", null]`. Request IDs are unique per trace. The hidden identity includes view, workspace, entity, revision and generation. Strings are opaque, including an empty result string.

| Action | Effect |
| --- | --- |
| `["read", id, view, scope, entity, revision]` | Create a fresh generation even on a refresh of the same key. Make this ID the owner, clear previous data and errors, and set `loading` with null value. |
| `["ok", id, value]` | A current loading owner becomes `ready` with the supplied string. |
| `["error", id, message]` | A current loading owner becomes `error` with the supplied string. |
| `["finally", id]` | Cleanup for the current owner is allowed but never changes the snapshot. A stale cleanup is ignored. |
| `["cancel"]` | Invalidate the generation and clear to the initial idle state, including after a successful read. |
| `["unmount"]` | Invalidate all requests and clear to `[null, "unmounted", null]`. Only callbacks follow unmount in this profile. |

A callback with the wrong or invalidated owner is ignored. A second success or failure after settlement is ignored even for the same ID. An owner remains current after success or failure until a read, cancel or unmount. A cleanup belonging to this current owner is valid after settlement. Never let an earlier cleanup reset the next request’s loading state.

## Output

Return `history` with one snapshot per action, including unchanged snapshots. Return `ignored` containing one-based action positions for every rejected callback in arrival order. Exclude accepted cleanup from this list. Snapshot values must be immutable across later transitions.

[The first trace](examples/01-a-b-a/input.json) requests A, then B, then A again. The newest A finishes on step 4. A completion from the first A, an error from B and cleanup from the first A are rejected at 5, 6 and 7. A key comparison alone cannot reliably distinguish the two A requests.

## Hook and test boundary

The original hook is `useRevisionRead({view, scope, entity, revision, load})` with state, refresh and cancel. Keep generation ownership local to the consumer. The supplied IDs make tests readable. Real callers do not have to manufacture unique test tokens. Invalidate stale ownership before accepting work for the next view and prevent an earlier scope’s data from appearing during the transition.

Use controlled promises in tests, including a loader that ignores abort. Cover a drawing detail and component search, unmount and a development remount cycle. A CLI trace alone does not test React render timing. Exercise an actual hook in a renderer. Mutation retries and permission enforcement are outside the string contract. Compare native effects and an existing query client under the same tests before adopting either.

## CLI and acceptance checks

After building the library, `node cli.mjs` takes one directory argument, which may be an absolute path containing spaces. Read only that directory’s `input.json`. The directory name is arbitrary. Preserve its contents and send exactly one UTF-8 JSON object to stdout. Send ordinary diagnostics to stderr. Return zero for every specified outcome, including simulated request failures and ignored callbacks. Use a nonzero status with a clear message for structural or runtime errors outside the profile.

From the source checkout, `python verify.py --run node cli.mjs` runs the implementation on fresh copies of all 10 inputs. The checker compares key presence, JSON types, values and array order. Object key order and whitespace do not matter. Each tiny example has a 30-second timeout. `python verify.py` by itself checks readability only. See the [test instructions](CONTRIBUTING.md#checks).

A separate test should cover this change. Mount two independent viewers with identical part IDs. Cancel one, then complete both requests. Only the other viewer may display the result. Exercise a remount too.

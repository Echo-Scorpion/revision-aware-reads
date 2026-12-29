import { useState } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { useOwnedRead, type ReadPlan } from './intent.js';
import { legacyPlan, legacyResult, type ReadOptions, type ReadResult } from './legacy.js';
import { snapshotPlan, type SnapshotOptions, type SnapshotResult, type SnapshotRead } from './snapshot.js';

function useIsolatedQuery<T>(plan: ReadPlan<T>): SnapshotResult<T> {
  // useQuery observes the host's restore gate even with a private client.
  // Start each committed intent on the client directly, outside that context.
  const [client] = useState(() => new QueryClient());
  return useOwnedRead(plan, (owner, lifetime) => {
    const queryKey = ['strict-read', owner];
    // Removing the exact entry aborts Query's signal and prevents adoption of
    // even an immediately repeated mount's pending promise.
    lifetime.addEventListener('abort', () => client.removeQueries({queryKey, exact:true}), {once:true});
    return client.fetchQuery({
      queryKey,
      queryFn: ({ signal }) => plan.load(signal),
      gcTime: 0,
      networkMode: 'always',
      retry: false,
    });
  });
}

export function useQueryRead(options: ReadOptions): ReadResult {
  return legacyResult(useIsolatedQuery(legacyPlan(options)));
}

export function useQuerySnapshotRead<T>(options: SnapshotOptions<T>): SnapshotRead<T> {
  const plan = snapshotPlan(options);
  return { ...useIsolatedQuery(plan), key: plan.key };
}

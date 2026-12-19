import { draftDatabase } from './draftDatabase';

export const PROJECT_LIMIT = 18;
export type ProjectCopyCommitted = (copy: { id: string; at: number }) => void;

export const EDITABLE_PROJECT_STORE = { database: 'abai-tools', stores: ['draft'], index: 'projects:v1' };
export const LAYOUT_PROJECT_STORE = { database: 'abai-collage', stores: ['meta', 'blobs'], index: 'projects:index' };

const stores = { editable: EDITABLE_PROJECT_STORE, layout: LAYOUT_PROJECT_STORE };
type ProjectKind = keyof typeof stores;
const pools = {
  editable: draftDatabase(stores.editable.database, stores.editable.stores),
  layout: draftDatabase(stores.layout.database, stores.layout.stores),
};

// Serialize admissions across both archives and, where available, across tabs.
// Neither editor's local autosave is counted as an archived project.
let queue: Promise<void> = Promise.resolve();
export function withProjectCapacity<T>(kind: ProjectKind, write: (otherCount: number) => Promise<T>): Promise<T> {
  const run = async () => {
    const other = kind === 'editable' ? 'layout' : 'editable';
    const store = stores[other];
    const rows = await pools[other].request<unknown>(store.stores[0], 'readonly', s => s.get(store.index));
    if (rows === null || (rows !== undefined && !Array.isArray(rows))) throw new Error('project-index-unavailable');
    return write(Array.isArray(rows) ? rows.length : 0);
  };
  if (typeof navigator !== 'undefined' && navigator.locks?.request) return navigator.locks.request('abai-project-admission-v1', run);
  const job = queue.then(run);
  queue = job.then(() => {}, () => {});
  return job;
}

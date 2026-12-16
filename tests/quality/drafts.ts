import * as tool from '../../utils/toolDraft';
import * as grid from '../../utils/collageDraft';
const src = (s:string) => URL.createObjectURL(new Blob([s], {type:'image/png'}));
const read = async (url?:string) => url && (await fetch(url)).text();
async function test() {
  const a = src('A'), b = src('B'), missing = src('X');
  URL.revokeObjectURL(missing);
  const checks:Record<string,unknown> = {};
  checks.initial = await tool.saveDraft('editor', a, {exposure: 30});
  checks.failedAsset = await tool.saveDraft('editor', b, {exposure: 60, overlay:{src:missing}});
  const old = await tool.loadDraft();
  checks.rollback = [await read(old?.src),old?.state.exposure];
  await tool.clearDraft();
  await tool.saveDraft('editor', a, {exposure: 30});
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function(value, key) {
    if(key==='meta') throw new DOMException('full','QuotaExceededError');
    return put.call(this,value,key);
  };
  try { checks.failedMeta = await tool.saveDraft('editor', b, {exposure:60}); }
  finally { IDBObjectStore.prototype.put = put; }
  const restored = await tool.loadDraft();
  checks.atomic = [await read(restored?.src),restored?.state.exposure];
  const tx = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function(){throw new DOMException('closed','InvalidStateError')};
  try { await tool.loadDraft(); } finally { IDBDatabase.prototype.transaction = tx; }
  checks.retry = await read((await tool.loadDraft())?.src);
  await tool.clearDraft();
  const payload = (s:string) => ({pages:[], floatingImages:[{src:s}],selectedRatio:'1:1',isLandscape:false});
  const first = grid.saveDraft(payload(a));
  const second = grid.saveDraft(payload(b));
  await second;
  checks.queued = await read((await grid.loadDraft())?.floatingImages[0]?.src);
  await first;
  await grid.clearDraft();
  const oldWrite = grid.saveDraft(payload(a));
  const cancelled = grid.saveDraft(payload(a));
  const clear = grid.clearDraft();
  await Promise.all([oldWrite, clear, grid.saveDraft(payload(b))]);
  checks.cancelled = await cancelled;
  checks.clearRace = await read((await grid.loadDraft())?.floatingImages[0]?.src);
  await tool.saveDraft('match', a, {referenceSrc:b, overlay:{src:b}});
  const match = await tool.loadDraft();
  checks.shared = match?.state.referenceSrc === match?.state.overlay.src && await read(match?.state.referenceSrc) === 'B';
  checks.crossTool = await tool.saveDraft('editor', null, {exposure:60});
  return checks;
}
if (location.protocol === 'file:' && (window as any).webkit?.messageHandlers?.report) {
  test().then((v)=>(window as any).report(v));
}

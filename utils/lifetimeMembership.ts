import { nativePlugin } from './nativeBridge';

type LifetimeBridge = {
  lifetimeMembership(options: { claim?: boolean; reset?: boolean }): Promise<{ active: boolean }>;
};
const storageKey = 'abai.membership.lifetime';

export async function lifetimeMembership(action: "read" | "claim" | "reset" = "read"): Promise<boolean> {
  const reset = action === 'reset';
  const claim = action === 'claim';
  if (reset && import.meta.env.VITE_QA_MEMBERSHIP_RESET !== '1') throw new Error('QA reset unavailable');
  const plugin = await nativePlugin<LifetimeBridge>('NativeGlass');
  if (plugin) return (await plugin.lifetimeMembership({ claim, reset })).active === true;
  if (reset) localStorage.removeItem(storageKey);
  if (claim) localStorage.setItem(storageKey, '1');
  return localStorage.getItem(storageKey) === '1';
}

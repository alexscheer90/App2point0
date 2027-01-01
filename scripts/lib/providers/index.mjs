/** Registry of independent supplemental provider modules. */

import { TFRRS_DESCRIPTOR, createTfrrsProvider } from "./tfrrsProvider.mjs";
import { SWIMCLOUD_DESCRIPTOR, createSwimcloudProvider } from "./swimcloudProvider.mjs";
import { FLOWRESTLING_DESCRIPTOR, createFlowrestlingProvider } from "./flowrestlingProvider.mjs";

export {
  TFRRS_DESCRIPTOR,
  SWIMCLOUD_DESCRIPTOR,
  FLOWRESTLING_DESCRIPTOR,
  createTfrrsProvider,
  createSwimcloudProvider,
  createFlowrestlingProvider,
};

export const PROVIDER_DESCRIPTORS = Object.freeze({
  tfrrs: TFRRS_DESCRIPTOR,
  swimcloud: SWIMCLOUD_DESCRIPTOR,
  flowrestling: FLOWRESTLING_DESCRIPTOR,
});

/** Create all provider adapters over one shared context and cache. */
export function createProviders(ctx, deps = {}) {
  return {
    tfrrs: createTfrrsProvider(ctx, deps),
    swimcloud: createSwimcloudProvider(ctx, deps),
    flowrestling: createFlowrestlingProvider(ctx, deps),
  };
}

/** Capability / authorization matrix used by documentation checks. */
export function providerMatrix() {
  return Object.values(PROVIDER_DESCRIPTORS).map((descriptor) => ({
    provider: descriptor.id,
    name: descriptor.name,
    sports: descriptor.sports,
    authorization: descriptor.authorization,
    liveResults: descriptor.capabilities.liveResults,
    autoDiscovery: descriptor.capabilities.autoDiscovery,
    incremental: descriptor.capabilities.incremental,
    fallbackSources: descriptor.fallbackSources,
    redistribution: descriptor.redistribution,
    restrictions: descriptor.restrictions,
  }));
}

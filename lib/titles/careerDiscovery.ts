/**
 * Typed entry point for the shared CommonJS discovery core.
 *
 * The implementation lives in `careerDiscoveryCore.js` so the Electron main
 * process can require the exact same code. Types come from the adjacent
 * `careerDiscoveryCore.d.ts`.
 */

export { CAREER_DISCOVERY_TTL_MS, discoverCareerLinks } from "./careerDiscoveryCore";
export type { CareerDiscoveryResult } from "./careerDiscoveryCore";

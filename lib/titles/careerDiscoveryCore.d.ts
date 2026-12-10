import type { CareerTargetLink } from "@/lib/types";

export interface CareerDiscoveryResult {
  companyUrl: string;
  checkedAt: string;
  links: CareerTargetLink[];
  error?: string;
}

export const CAREER_DISCOVERY_TTL_MS: number;

/** Probe one company site. Throws only for invalid or blocked input. */
export function discoverCareerLinks(rawUrl: string): Promise<CareerDiscoveryResult>;

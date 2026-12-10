// The agent search, as the classic AgentTable does it: free text across every
// field (visible or not) plus "is:" tokens such as is:online, is:rebootneeded,
// is:patchespending, is:actionspending, is:checksfailing, is:expired.
import type { FleetAgent } from "./agentStatus";

const SEARCH_FIELDS = [
  "hostname",
  "description",
  "client_name",
  "site_name",
  "logged_username",
  "version",
  "operating_system",
  "public_ip",
  "cpu_model",
  "graphics",
  "local_ips",
  "make_model",
  "physical_disks",
  "custom_fields",
  "serial_number",
];

export const AVAILABILITY_FILTERS = [
  "online",
  "offline",
  "overdue",
  "expired",
] as const;
export type Availability = (typeof AVAILABILITY_FILTERS)[number] | "all";

export interface ParsedFilter {
  text: string;
  checks: boolean;
  patches: boolean;
  actions: boolean;
  reboot: boolean;
  availability: Availability;
}

export function parseFilter(terms: string): ParsedFilter {
  const parsed: ParsedFilter = {
    text: "",
    checks: false,
    patches: false,
    actions: false,
    reboot: false,
    availability: "all",
  };
  const words: string[] = [];
  for (const raw of (terms || "").toLowerCase().trim().split(/\s+/)) {
    if (!raw) continue;
    if (raw.startsWith("is:")) {
      const f = raw.slice(3);
      if (f === "patchespending") parsed.patches = true;
      else if (f === "actionspending") parsed.actions = true;
      else if (f === "checksfailing") parsed.checks = true;
      else if (f === "rebootneeded") parsed.reboot = true;
      else if ((AVAILABILITY_FILTERS as readonly string[]).includes(f))
        parsed.availability = f as Availability;
    } else words.push(raw);
  }
  parsed.text = words.join(" ");
  return parsed;
}

export function buildFilter(p: Omit<ParsedFilter, "text">): string {
  const parts: string[] = [];
  if (p.patches) parts.push("is:patchespending");
  if (p.actions) parts.push("is:actionspending");
  if (p.checks) parts.push("is:checksfailing");
  if (p.reboot) parts.push("is:rebootneeded");
  if (p.availability !== "all") parts.push(`is:${p.availability}`);
  return parts.join(" ");
}

function fieldText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value))
    return value
      .map((item) =>
        item && typeof item === "object" && "value" in item
          ? String((item as { value: unknown }).value)
          : String(item),
      )
      .join(" ");
  return String(value);
}

const THIRTY_DAYS_MS = 30 * 86400 * 1000;

export function matchesFilter(agent: FleetAgent, f: ParsedFilter): boolean {
  if (f.checks && !agent.checks?.has_failing_checks) return false;
  if (f.patches && !agent.has_patches_pending) return false;
  if (f.actions && !agent.pending_actions_count) return false;
  if (f.reboot && !agent.needs_reboot) return false;
  if (f.availability === "expired") {
    const seen = agent.last_seen ? new Date(agent.last_seen).getTime() : 0;
    if (Date.now() - seen < THIRTY_DAYS_MS) return false;
  } else if (f.availability !== "all" && agent.status !== f.availability)
    return false;

  if (!f.text) return true;
  const haystack = SEARCH_FIELDS.map((k) => fieldText(agent[k]))
    .join("\n")
    .toLowerCase();
  // every word must appear somewhere, so "vdi4 dc" narrows rather than widens
  return f.text.split(" ").every((w) => haystack.includes(w));
}

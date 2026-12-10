// Plain-language status for the fleet view: one word for health, a short
// ranked list of what needs attention, and compact "seen" and uptime text.
// Everything here reads fields the agent list endpoint already returns.

export interface FleetAgentChecks {
  total: number;
  passing: number;
  failing: number;
  warning: number;
  info: number;
  has_failing_checks: boolean;
}

export interface FleetAgent {
  agent_id: string;
  hostname: string;
  description: string | null;
  client_name: string;
  site_name: string;
  monitoring_type: "server" | "workstation";
  status: "online" | "offline" | "overdue";
  maintenance_mode: boolean;
  needs_reboot: boolean;
  has_patches_pending: boolean;
  pending_actions_count: number;
  checks: FleetAgentChecks;
  logged_username: string;
  italic: boolean;
  last_seen: string | null;
  boot_time: number | null;
  plat: string;
  version: string;
  operating_system: string;
  public_ip: string;
  local_ips: string;
  make_model: string;
  serial_number: string;
  cpu_model: string[] | string;
  [key: string]: unknown;
}

export type Tone = "positive" | "negative" | "warning" | "info" | "muted";

export interface Health {
  label: string;
  tone: Tone;
}

export function healthOf(agent: FleetAgent): Health {
  if (agent.maintenance_mode) return { label: "Maintenance", tone: "info" };
  if (agent.status === "online") return { label: "Online", tone: "positive" };
  if (agent.status === "overdue") return { label: "Overdue", tone: "negative" };
  return { label: "Offline", tone: "muted" };
}

export interface AttentionItem {
  key: "checks-failing" | "checks-warning" | "reboot" | "updates" | "actions";
  label: string;
  icon: string;
  tone: Tone;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

// Most urgent first: the table shows the first item and counts the rest.
export function attentionOf(agent: FleetAgent): AttentionItem[] {
  const items: AttentionItem[] = [];
  const checks = agent.checks;
  if (checks?.failing > 0)
    items.push({
      key: "checks-failing",
      label: plural(checks.failing, "check failing", "checks failing"),
      icon: "error_outline",
      tone: "negative",
    });
  if (agent.needs_reboot)
    items.push({
      key: "reboot",
      label: "Reboot due",
      icon: "restart_alt",
      tone: "warning",
    });
  if (agent.has_patches_pending)
    items.push({
      key: "updates",
      label: "Updates pending",
      icon: "south",
      tone: "negative",
    });
  if (checks?.warning > 0)
    items.push({
      key: "checks-warning",
      label: plural(checks.warning, "check warning", "checks warning"),
      icon: "warning_amber",
      tone: "warning",
    });
  if (agent.pending_actions_count > 0)
    items.push({
      key: "actions",
      label: plural(
        agent.pending_actions_count,
        "pending action",
        "pending actions",
      ),
      icon: "pending_actions",
      tone: "info",
    });
  return items;
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

// Today: "11:00". Earlier: "7 Dec". Another year: "7 Dec 2025".
export function seenText(iso: string | null, now = new Date()): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  if (d.toDateString() === now.toDateString())
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const day = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear()
    ? day
    : `${day} ${d.getFullYear()}`;
}

export function uptimeSeconds(
  bootTime: number | null,
  now = Date.now(),
): number | null {
  if (!bootTime) return null;
  const secs = Math.floor(now / 1000 - bootTime);
  return secs >= 0 ? secs : null;
}

// "45m", "9h", "25d".
export function uptimeText(secs: number | null): string {
  if (secs === null) return "—";
  if (secs < 3600) return `${Math.max(1, Math.floor(secs / 60))}m`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h`;
  return `${Math.floor(secs / 86400)}d`;
}

// Uptime bar: full at 30 days; amber past 14 days, when a reboot is overdue
// on most patch schedules.
export const UPTIME_BAR_DAYS = 30;
export const UPTIME_LONG_DAYS = 14;

export function uptimeFraction(secs: number | null): number {
  if (secs === null) return 0;
  return Math.min(1, secs / (UPTIME_BAR_DAYS * 86400));
}

export function isLongUptime(secs: number | null): boolean {
  return secs !== null && secs >= UPTIME_LONG_DAYS * 86400;
}

export function cpuText(cpu: string[] | string | null | undefined): string {
  if (!cpu) return "";
  if (Array.isArray(cpu)) {
    if (cpu.length > 1) return `${cpu.length}× ${cpu[0]}`;
    return cpu[0] ?? "";
  }
  return cpu;
}

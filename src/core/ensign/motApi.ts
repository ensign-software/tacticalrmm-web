// The MOT: a read-only check of every Ensign server, laid out like the monthly MOT board.
// Results are stored by Ensign's release service (/releases-api/mot); the groups and their servers come from its
// private settings file, so this module names no servers. Ensign-specific: not meant for upstream.
import { ReleasesError } from "./releasesApi";
import axios from "axios";

export const SCRIPT_MOT = "Ensign support - MOT";

// ---- what the script returns (ensign-ops windows/tactical-scripts/mot.ps1)
export type Verdict = "locked" | "manual";
export interface Check {
  verdict: Verdict;
  detail: string;
}
export interface MotResult {
  ok: boolean;
  error?: string;
  host?: string;
  at?: string;
  roles?: { dc: boolean; hyperV: boolean; sessionHost: boolean };
  disks?: { drive: string; freeGB: number; sizeGB: number }[];
  shadows?: {
    drive: string;
    count: number;
    oldest: string | null;
    newest: string | null;
    holds: string[];
  }[];
  backup?: {
    state: "ok" | "stale" | "never" | "noPolicy" | "notInstalled";
    expected: boolean;
    policy?: boolean;
    lastSuccess?: string | null;
    lastAttempt?: string | null;
    result?: string;
    lastError?: string | null;
  } | null;
  admins?: {
    username: string;
    builtIn: boolean;
    via: string;
    enabled: boolean;
    lastLogon: string | null;
    timedUntil: string | null;
  }[];
  lockdown?: {
    source: string;
    why?: string | null;
    tested: string[];
    checks: Record<string, Check>;
  } | null;
  errors?: string[];
  savedBy?: string;
  savedAt?: string;
}

// ---- the settings (served by the release service)
export interface MotServer {
  host: string;
}
export interface MotGroup {
  name: string;
  servers: MotServer[];
  onBoard?: boolean; // false: checked, but not a group on the MOT board
  note?: string; // shown when the group cannot be checked from here
}
export interface MotConfig {
  groups: MotGroup[];
  expectedAdmins?: Record<string, string[]>; // group name -> accounts that belong in Domain Admins
}

export type HandAnswer = "" | "yes" | "no" | "na";
export interface Hand {
  answer: HandAnswer;
  note: string;
  by?: string;
  at?: string;
}
export interface MotRun {
  id: string;
  by: string;
  at: string;
  finishedAt: string | null;
  results: Record<string, MotResult>;
  hand: Record<string, Hand>;
}
export interface MotRunSummary {
  id: string;
  by: string;
  at: string;
  finishedAt: string | null;
  servers: number;
}

const base = () => `${window.location.origin}/releases-api/mot`;
async function call<T>(
  method: "get" | "post" | "put",
  path: string,
  data?: unknown,
): Promise<T> {
  try {
    const r = await axios.request<T>({
      method,
      url: base() + path,
      data,
      skipGlobalErrorNotify: true,
    } as Parameters<typeof axios.request>[0]);
    return r.data;
  } catch (e) {
    const err = e as {
      response?: { status: number; data?: { code?: string; message?: string } };
      message?: string;
    };
    const body = err.response?.data;
    throw new ReleasesError(
      body?.code ?? "network",
      body?.message ?? err.message ?? "The MOT service did not answer.",
      err.response?.status ?? 0,
    );
  }
}

export interface MotSchedule {
  enabled: boolean;
  day: number; // 0 = Monday
  time: string; // HH:MM, in the timezone below
  timezone: string;
  nextRun: string | null;
  lastRun: {
    id: string;
    created_at: string;
    finished_at: string | null;
  } | null;
  running: boolean;
  ready: boolean; // the server has its Tactical key: scheduled runs can start
  updatedBy: string;
  updatedAt: string;
}
export const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

export const motApi = {
  config: () => call<MotConfig>("get", "/config"),
  schedule: () => call<MotSchedule>("get", "/schedule"),
  setSchedule: (s: { enabled: boolean; day: number; time: string }) =>
    call<MotSchedule>("put", "/schedule", s),
  runs: () => call<{ items: MotRunSummary[] }>("get", "/runs"),
  run: (id: string) => call<MotRun>("get", `/runs/${id}`),
  start: () => call<MotRun>("post", "/runs", {}),
  saveServer: (id: string, host: string, result: MotResult) =>
    call<{ saved: string }>(
      "put",
      `/runs/${id}/servers/${encodeURIComponent(host)}`,
      { result },
    ),
  saveHand: (id: string, answers: Record<string, Hand>) =>
    call<{ hand: Record<string, Hand> }>("put", `/runs/${id}/hand`, {
      answers,
    }),
  finish: (id: string) => call<MotRun>("post", `/runs/${id}/finish`, {}),
};

// ---- the board's rows
export type Status = "ok" | "check" | "flag" | "none";
export interface Row {
  key: string; // "<group>|<item>": where a hand answer is stored
  section: "Group Policy Check's" | "Storage" | "Other";
  item: string; // the board's wording
  status: Status;
  value: string; // short: "No", "470 GB free", "06/12/2026"
  detail: string;
  gpo?: "Yes" | "No" | "N/A" | ""; // the board's GPO'S column: can a customer do it?
  spaceGB?: number;
  date?: string | null; // ISO: the board's shadow copy / backup column
}

const POLICY_ROWS: [string, string][] = [
  ["wordpad", "Open WordPad?"],
  ["serverManager", "Open Server Manager"],
  ["bats", "Run .Bats?"],
  ["cmd", "Open CMD"],
  ["powershell", "Open either PowerShell's"],
  ["cDrive", "Access C:\\"],
  ["hiddenFolders", "View Hidden Folders"],
  ["shutdown", "Can Shut Down?"],
];

export function ukDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}
function daysSince(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : (now.getTime() - t) / 86400000;
}

function roleLabel(
  r: MotResult | undefined,
  multi: boolean,
  host: string,
): string {
  if (!multi) return "";
  if (r?.roles?.dc) return "DC ";
  if (r?.roles?.sessionHost) return "SH ";
  return `${host} `;
}

/** The rows for one group, from this run's results (keyed by Tactical hostname). */
export function groupRows(
  g: MotGroup,
  results: Record<string, MotResult>,
  cfg: MotConfig,
  now = new Date(),
): Row[] {
  const rows: Row[] = [];
  const key = (item: string) => `${g.name}|${item}`;
  const got = g.servers
    .map((s) => ({ host: s.host, r: results[s.host] }))
    .filter((x) => x.r);
  const multi = g.servers.length > 1;
  const failed = got.filter((x) => !x.r.ok);

  // Group policy: from the session host(s)
  const sh = got.filter((x) => x.r.ok && x.r.roles?.sessionHost);
  for (const [k, item] of POLICY_ROWS) {
    const checks = sh
      .map((x) => ({ host: x.host, l: x.r.lockdown }))
      .filter((x) => x.l && x.l.source !== "none" && x.l.checks?.[k]);
    if (!checks.length) {
      rows.push({
        key: key(item),
        section: "Group Policy Check's",
        item,
        status: "none",
        value: "Not checked",
        detail: sh.length
          ? `${
              sh.map((x) => x.r.lockdown?.why).find(Boolean) ??
              "No customer has signed in recently, so there is no policy to read"
            }. Try it by hand.`
          : g.servers.length
            ? "No session host result."
            : (g.note ?? "Not reachable from Tactical."),
        gpo: "",
      });
      continue;
    }
    const manual = checks.filter((c) => c.l!.checks[k].verdict !== "locked");
    const tested = checks.flatMap((c) => c.l!.tested);
    rows.push({
      key: key(item),
      section: "Group Policy Check's",
      item,
      status: manual.length ? "check" : "ok",
      value: manual.length ? "Check by hand" : "No",
      detail:
        (manual.length ? manual : checks)
          .map((c) => `${multi ? c.host + ": " : ""}${c.l!.checks[k].detail}`)
          .join(" · ") +
        (manual.length
          ? ""
          : ` · read from ${tested.length} customer${tested.length === 1 ? "" : "s"}`),
      gpo: manual.length ? "" : "No",
    });
  }

  // Domain Admins: from the domain controller(s)
  const dcs = got.filter((x) => x.r.ok && x.r.roles?.dc);
  const expected = (cfg.expectedAdmins?.[g.name] ?? []).map((n) =>
    n.toLowerCase(),
  );
  if (dcs.length) {
    const unknown: string[] = [];
    const timed: string[] = [];
    for (const d of dcs)
      for (const a of d.r.admins ?? []) {
        // judged at the time the server was checked, so an old MOT reads as it did then
        const at = d.r.at ? Date.parse(d.r.at) : now.getTime();
        const ends = a.timedUntil ? Date.parse(a.timedUntil) : NaN;
        if (a.timedUntil && !Number.isNaN(ends) && ends > at)
          timed.push(
            `${a.username} (User access until ${a.timedUntil.slice(11, 16)})`,
          );
        else if (a.timedUntil)
          unknown.push(
            `${a.username} (User access ended ${a.timedUntil.slice(0, 16).replace("T", " ")} but still a member)`,
          );
        else if (!a.builtIn && !expected.includes(a.username.toLowerCase()))
          unknown.push(`${a.username}${a.enabled ? "" : " (disabled)"}`);
      }
    const all = dcs.flatMap((d) => (d.r.admins ?? []).map((a) => a.username));
    rows.push({
      key: key("Domain Admin Check"),
      section: "Group Policy Check's",
      item: "Domain Admin Check",
      status: unknown.length ? "check" : "ok",
      value: unknown.length ? "Check by hand" : "No",
      detail:
        (unknown.length
          ? `Check these belong in Domain Admins: ${unknown.join(", ")}.`
          : `Only expected accounts: ${all.join(", ")}.`) +
        (timed.length ? ` Temporary: ${timed.join(", ")}.` : ""),
      gpo: unknown.length ? "" : "No",
    });
  } else {
    rows.push({
      key: key("Domain Admin Check"),
      section: "Group Policy Check's",
      item: "Domain Admin Check",
      status: "none",
      value: "Not checked",
      detail: g.note ?? "No domain controller result.",
      gpo: "",
    });
  }

  // Storage
  for (const x of got.filter((y) => y.r.ok)) {
    for (const d of x.r.disks ?? []) {
      const low = d.freeGB < 20 || d.freeGB / d.sizeGB < 0.1;
      rows.push({
        key: key(
          `${roleLabel(x.r, multi, x.host)}${d.drive}\\ Space remaining`,
        ),
        section: "Storage",
        item: `${roleLabel(x.r, multi, x.host)}${d.drive}\\ Space remaining`,
        status: low ? "flag" : "ok",
        value: `${d.freeGB} GB free`,
        detail: `${d.freeGB} GB free of ${d.sizeGB} GB (${Math.round((d.freeGB / d.sizeGB) * 100)}%)${low ? ": low" : ""}`,
        spaceGB: d.freeGB,
      });
    }
  }
  if (!got.length && !g.servers.length)
    rows.push({
      key: key("Storage"),
      section: "Storage",
      item: "Space remaining",
      status: "none",
      value: "Not checked",
      detail: g.note ?? "Not reachable from Tactical.",
    });

  // Shadow copies: the volume holding the company folders, and the one holding the user profiles
  for (const [tag, item] of [
    ["OrgShares", "Shadow Copies (Orgshares)"],
    ["UserProfiles", "Shadow Copies (User Profiles)"],
  ] as const) {
    const vols = got.flatMap((x) =>
      (x.r.shadows ?? [])
        .filter((s) => s.holds.includes(tag))
        .map((s) => ({ host: x.host, s })),
    );
    if (!vols.length) {
      rows.push({
        key: key(item),
        section: "Other",
        item,
        status: "none",
        value: "Not checked",
        detail: got.length
          ? `No shared ${tag === "OrgShares" ? "company folders" : "user profiles"} found on these servers.`
          : (g.note ?? "No result."),
        date: null,
      });
      continue;
    }
    const worst = vols.reduce((a, b) =>
      (daysSince(b.s.newest, now) ?? 1e9) > (daysSince(a.s.newest, now) ?? 1e9)
        ? b
        : a,
    );
    const age = daysSince(worst.s.newest, now);
    const bad = !worst.s.count || age === null || age > 2;
    rows.push({
      key: key(item),
      section: "Other",
      item,
      status: bad ? "flag" : "ok",
      value: worst.s.count ? ukDate(worst.s.oldest) : "None",
      detail:
        vols
          .map(
            (v) =>
              `${multi ? v.host + " " : ""}${v.s.drive} ${v.s.count} copies, oldest ${ukDate(v.s.oldest) || "-"}, newest ${ukDate(v.s.newest) || "-"}`,
          )
          .join(" · ") + (bad ? ": no shadow copy in the last 2 days" : ""),
      date: worst.s.oldest,
    });
  }

  // Server backups
  for (const x of got.filter((y) => y.r.ok)) {
    const b = x.r.backup;
    const item = `Server Backup${multi ? ` (${roleLabel(x.r, true, x.host).trim()})` : ""}`;
    if (!b) {
      rows.push({
        key: key(item),
        section: "Other",
        item,
        status: "none",
        value: "Not checked",
        detail:
          (x.r.errors ?? []).find((e) => e.startsWith("backup")) ??
          "Could not read Windows Server Backup.",
        date: null,
      });
      continue;
    }
    if (!b.expected && (b.state === "notInstalled" || b.state === "noPolicy"))
      continue;
    const ok = b.state === "ok";
    rows.push({
      key: key(item),
      section: "Other",
      item,
      status: ok ? "ok" : "flag",
      value: b.lastSuccess
        ? ukDate(b.lastSuccess)
        : b.state === "notInstalled"
          ? "No backup"
          : "Never",
      detail:
        b.state === "ok"
          ? `Last good backup ${ukDate(b.lastSuccess)}`
          : b.state === "notInstalled"
            ? "Windows Server Backup is not installed."
            : b.state === "noPolicy"
              ? "No backup is scheduled."
              : `Last good backup ${ukDate(b.lastSuccess) || "never"}; last attempt ${ukDate(b.lastAttempt) || "-"}${b.lastError ? `: ${b.lastError}` : ""}`,
      date: b.lastSuccess ?? null,
    });
  }

  for (const x of failed)
    rows.push({
      key: key(`${x.host} failed`),
      section: "Other",
      item: `${x.host}: MOT did not run`,
      status: "none",
      value: "Not checked",
      detail: x.r.error ?? "The script failed.",
    });
  return rows;
}

// ---- CSV in the monday.com board's shape
function csvCell(v: string | number | null | undefined): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function boardCsv(
  cfg: MotConfig,
  run: MotRun,
  now = new Date(),
): string {
  const lines = [
    [
      "Item",
      "Parent item",
      "Group",
      "Date",
      "Subitem: Checker",
      "Subitem: GPO'S",
      "Subitem: Resolved?",
      "Subitem: Space Remaining (GB)",
      "Subitem: Shadow Copy oldest / Server Newest",
    ],
  ];
  for (const g of cfg.groups.filter((x) => x.onBoard !== false)) {
    const rows = groupRows(g, run.results, cfg, now);
    for (const section of [
      "Group Policy Check's",
      "Storage",
      "Other",
    ] as const) {
      lines.push([section, "", g.name, "", "", "", "", "", ""]);
      for (const r of rows.filter((x) => x.section === section)) {
        const h = run.hand[r.key];
        const gpo =
          section === "Group Policy Check's"
            ? h?.answer === "yes"
              ? "Yes"
              : h?.answer === "no"
                ? "No"
                : h?.answer === "na"
                  ? "N/A"
                  : r.gpo || (r.status === "none" ? "" : "Check by hand")
            : "N/A";
        lines.push([
          r.item,
          section,
          g.name,
          "",
          h?.by ?? run.by,
          gpo,
          h?.note ?? "",
          r.spaceGB !== undefined ? String(r.spaceGB) : "",
          r.date ? ukDate(r.date) : "",
        ]);
      }
    }
  }
  return (
    "\ufeff" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n") + "\r\n"
  );
}

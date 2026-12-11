// Client for Ensign's release service (ensign-ops services/ensign-releases), served beside this dashboard at
// /releases-api on the same origin. It stores builds, signs download links and records who did what; the scripts
// themselves run here, through Tactical, with the signed-in person's own token.
// Ensign-specific: this module is not meant for upstream. It names no servers or paths: those come from the service.
import axios, { type AxiosProgressEvent } from "axios";

export const SCRIPT_DETECT_APPS = "Ensign support - Detect Ensign apps";
export const SCRIPT_START_RELEASE = "Ensign support - Start release";
export const SCRIPT_RELEASE_STATUS = "Ensign support - Release status";
export const SCRIPT_ROLLBACK_RELEASE = "Ensign support - Roll back release";

const base = () => `${window.location.origin}/releases-api`;

export class ReleasesError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 0,
  ) {
    super(message);
  }
}

interface ErrorBody {
  code?: string;
  message?: string;
}

async function call<T>(
  method: "get" | "post" | "put",
  path: string,
  data?: unknown,
  extra: Record<string, unknown> = {},
): Promise<T> {
  try {
    const r = await axios.request<T>({
      method,
      url: base() + path,
      data,
      skipGlobalErrorNotify: true,
      ...extra,
    } as Parameters<typeof axios.request>[0]);
    return r.data;
  } catch (e) {
    const err = e as {
      response?: { status: number; data?: ErrorBody };
      message?: string;
    };
    const body = err.response?.data;
    if (err.response?.status === 404 && !body?.code)
      throw new ReleasesError(
        "not_installed",
        "The release service is not set up on this server.",
        404,
      );
    throw new ReleasesError(
      body?.code ?? "network",
      body?.message ?? err.message ?? "The release service did not answer.",
      err.response?.status ?? 0,
    );
  }
}

export interface ManifestFile {
  path: string;
  sha256: string;
  size: number;
}
export interface Release {
  id: string;
  app: string;
  version: string;
  requiresDrain: boolean;
  notes: string;
  state: "uploading" | "ready" | "failed" | "retired";
  error: string | null;
  fileCount: number | null;
  totalBytes: number | null;
  manifestSha256: string | null;
  createdBy: string;
  createdAt: string;
  // settings files the upload left out (Sys.sdf, CliCfg.ini, ...): they are per server
  dropped: string[];
  // blank data templates / data-upgrade packages: these always close the application's users
  templateCount: number;
  files?: ManifestFile[];
}
export interface HostApp {
  agentId: string;
  hostname: string;
  app: string;
  folders: string[];
  confirmedBy: string;
  confirmedAt: string;
  testHost: boolean;
}
export interface HostReport {
  state: string;
  step?: string;
  error?: string;
  installed?: Record<string, string>;
  jobId?: string;
}
export interface Target {
  id: string;
  wave: number;
  agentId: string;
  hostname: string;
  folders: string[];
  state: "pending" | "running" | "done" | "failed" | "rolledback";
  jobId: string | null;
  report: HostReport | null;
  startedBy: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}
export interface Wave {
  wave: number;
  approvedBy: string | null;
  approvedAt: string | null;
  canApprove: boolean;
}
export interface Deployment {
  id: string;
  state: "open" | "finished" | "cancelled";
  createdBy: string;
  createdAt: string;
  release: Release;
  waves: Wave[];
  targets: Target[];
}
export interface Storage {
  usedBytes: number;
  capBytes: number;
  diskFreeBytes: number;
  diskTotalBytes: number;
  minFreeBytes: number;
}
export interface HistoryEvent {
  at: string;
  by: string;
  kind: string;
  releaseId: string | null;
  deploymentId: string | null;
  agentId: string | null;
  hostname: string | null;
  detail: Record<string, unknown>;
}
export interface StartInput {
  input: Record<string, unknown> & { jobId: string };
  agentId: string;
  hostname: string;
}

export const releasesApi = {
  me: () =>
    call<{ username: string; apps: string[]; testHosts: string[] }>(
      "get",
      "/me",
    ),
  storage: () => call<Storage>("get", "/storage"),
  releases: () => call<{ items: Release[] }>("get", "/releases"),
  release: (id: string) => call<Release>("get", `/releases/${id}`),
  upload: (
    file: File,
    q: { app: string; version: string; requiresDrain: boolean; notes: string },
    onProgress?: (fraction: number) => void,
  ) =>
    call<Release>(
      "post",
      `/releases?app=${encodeURIComponent(q.app)}&version=${encodeURIComponent(
        q.version,
      )}&requiresDrain=${q.requiresDrain}&notes=${encodeURIComponent(q.notes)}`,
      file,
      {
        headers: { "Content-Type": "application/zip" },
        timeout: 0,
        onUploadProgress: (e: AxiosProgressEvent) =>
          onProgress?.(e.total ? e.loaded / e.total : 0),
      },
    ),
  hosts: (app?: string) =>
    call<{ items: HostApp[] }>(
      "get",
      `/hosts${app ? `?app=${encodeURIComponent(app)}` : ""}`,
    ),
  confirmFolders: (
    agentId: string,
    hostname: string,
    app: string,
    folders: string[],
  ) =>
    call<HostApp>("put", `/hosts/${agentId}/apps/${encodeURIComponent(app)}`, {
      hostname,
      folders,
    }),
  recordInstalled: (
    agentId: string,
    hostname: string,
    folders: { path: string; releaseId: string | null }[],
  ) =>
    call<{ ok: true }>("put", `/hosts/${agentId}/installed`, {
      hostname,
      folders,
    }),
  deployments: () => call<{ items: Deployment[] }>("get", "/deployments"),
  createDeployment: (
    releaseId: string,
    agentIds: string[],
    secondWave: string | null,
  ) =>
    call<Deployment>("post", "/deployments", {
      releaseId,
      agentIds,
      secondWave,
    }),
  approveWave: (id: string, wave: number) =>
    call<Deployment>("post", `/deployments/${id}/waves/${wave}/approve`),
  cancel: (id: string) => call<Deployment>("post", `/deployments/${id}/cancel`),
  start: (id: string, targetId: string) =>
    call<StartInput>("post", `/deployments/${id}/targets/${targetId}/start`),
  report: (id: string, targetId: string, report: HostReport) =>
    call<Deployment>(
      "post",
      `/deployments/${id}/targets/${targetId}/report`,
      report,
    ),
  rollback: (id: string, targetId: string) =>
    call<StartInput>("post", `/deployments/${id}/targets/${targetId}/rollback`),
  remove: (id: string, targetId: string) =>
    call<Deployment>("post", `/deployments/${id}/targets/${targetId}/remove`),
  history: () => call<{ items: HistoryEvent[] }>("get", "/history?limit=300"),
};

// What the host scripts return (ensign-ops windows/tactical-scripts, "Ensign releases" in its README)
export interface DetectedFolder {
  path: string;
  name: string;
  app: string | null;
  version: string | null;
  releaseId: string | null;
  installedAt: string | null;
  exeDate?: string | null;
  running?: number;
  sessions?: number;
}
export interface DetectResult {
  host: string;
  folders: DetectedFolder[] | DetectedFolder | null;
}
export interface FolderOutcome {
  folder: string;
  state: string;
  changed?: number;
  added?: number;
  removed?: number;
  usersOnOld?: number;
  closed?: number;
  error?: string | null;
}
export interface ReleaseJob {
  jobId: string;
  state: string;
  step?: string;
  error?: string | null;
  folders?: FolderOutcome[] | FolderOutcome | null;
  installed?: Record<string, string> | null;
}

export const FINAL_HOST_STATES = new Set(["done", "failed", "rolledback"]);

export function bytes(n: number | null | undefined): string {
  if (n == null) return "";
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}

// "2026-12-11T10:15:00Z" -> "11 Dec 10:15" in the viewer's time
export function when(t: string | null | undefined): string {
  if (!t) return "";
  const d = new Date(t);
  return d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

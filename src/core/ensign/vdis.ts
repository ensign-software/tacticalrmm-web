// Ensign's VDIs: where each one's accounts and company folders live.
// `zBase` is where the customers' Z: drives point; the company folders are under it (or, with no path after the
// host, one share per company).
// Ensign-specific: this module is not meant for upstream.

export interface Vdi {
  key: string;
  label: string;
  // Tactical hostnames
  dc: string;
  folderHost: string;
  zBase: string;
  // one-share-per-company hosts: the local folders whose shares are companies
  shareRoots?: string[];
}

// The table itself is deployment config, not source: it names production servers and share paths, and this
// repository is public. It lives in Tactical's Global Key Store under ENSIGN_VDIS (JSON), which only signed-in users
// with "view global key store" can read; the copy of record is in Ensign's private ops repo. No key, no New user form.
import axios from "axios";

export const VDI_KEY = "ENSIGN_VDIS";

function isVdi(v: unknown): v is Vdi {
  const o = v as Record<string, unknown> | null;
  return (
    !!o &&
    typeof o.key === "string" &&
    typeof o.label === "string" &&
    typeof o.dc === "string" &&
    typeof o.folderHost === "string" &&
    typeof o.zBase === "string"
  );
}

let cached: Promise<Vdi[]> | null = null;

export function loadVdis(): Promise<Vdi[]> {
  if (!cached)
    cached = axios
      .get<{ name: string; value: string }[]>("/core/keystore/")
      .then(({ data }) => {
        const row = data.find((k) => k.name === VDI_KEY);
        if (!row) return [];
        const list: unknown = JSON.parse(row.value);
        return Array.isArray(list) ? list.filter(isVdi) : [];
      })
      .catch(() => {
        cached = null; // no permission, or not signed in yet: try again next time
        return [];
      });
  return cached;
}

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
}

// The table itself is deployment config, not source: it names production servers and share paths, and this
// repository is public. It is read from window._env_.ENSIGN_VDIS (env-config.js on the server, which deploys never
// overwrite; the copy of record is in Ensign's private ops repo). No table, no New user form.
export function getVdis(): Vdi[] {
  const env = (window as unknown as { _env_?: { ENSIGN_VDIS?: unknown } })
    ._env_;
  const list = env?.ENSIGN_VDIS;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (v): v is Vdi =>
      !!v &&
      typeof v.key === "string" &&
      typeof v.label === "string" &&
      typeof v.dc === "string" &&
      typeof v.folderHost === "string" &&
      typeof v.zBase === "string",
  );
}

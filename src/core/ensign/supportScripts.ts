// Runs the Ensign support scripts (ensign-ops windows/tactical-scripts) through Tactical's run-script API.
// Input goes in ONE env var, hex-encoded JSON: Tactical cuts env values at the first "=" and replaces {{...}},
// and env vars are not kept in Tactical's history (unlike the output). Output: a line "ENSIGN_JSON:{...}".
import { fetchScripts } from "@/api/scripts";
import { runScript } from "@/api/agents";

export const SCRIPT_LIST = "Ensign support - List companies";
export const SCRIPT_CREATE = "Ensign support - Create user";
export const SCRIPT_GRANT = "Ensign support - Grant company folder";
export const SCRIPT_COMPANY_GROUP = "Ensign support - Create company group";
export const SCRIPT_COMPANY_FOLDER = "Ensign support - Create company folder";
export const SCRIPT_COMPANY_STATUS = "Ensign support - Company status";
export const SCRIPT_SESSIONS = "Ensign support - List sessions";
export const SCRIPT_USER_ACCESS = "Ensign support - User access";

interface ScriptRow {
  id: number;
  name: string;
  default_timeout: number;
}

let scriptCache: ScriptRow[] | null = null;

async function findScript(name: string): Promise<ScriptRow> {
  if (!scriptCache) scriptCache = (await fetchScripts()) as ScriptRow[];
  const s = scriptCache.find((x) => x.name === name);
  if (!s)
    throw new Error(
      `The script "${name}" is not in Tactical's library (ensign-ops windows/bin/tscript-sync).`,
    );
  return s;
}

function toHex(text: string): string {
  return Array.from(new TextEncoder().encode(text))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export interface ScriptFailure {
  ok: false;
  error: string;
}

export async function runSupportScript<T>(
  agentId: string,
  name: string,
  input: Record<string, unknown>,
): Promise<(T & { ok: true }) | ScriptFailure> {
  const script = await findScript(name);
  const out: unknown = await runScript(agentId, {
    script: script.id,
    output: "wait",
    args: [],
    env_vars: [`ENSIGN_INPUT=${toHex(JSON.stringify(input))}`],
    timeout: script.default_timeout,
    run_as_user: false,
    emails: [],
    emailMode: "default",
    custom_field: null,
    save_all_output: false,
  });
  const text = typeof out === "string" ? out : JSON.stringify(out);
  const line = text
    .split(/\r?\n/)
    .reverse()
    .find((l) => l.startsWith("ENSIGN_JSON:"));
  if (!line)
    return {
      ok: false,
      error: text.trim().slice(0, 400) || "The script gave no answer.",
    };
  return JSON.parse(line.slice("ENSIGN_JSON:".length));
}

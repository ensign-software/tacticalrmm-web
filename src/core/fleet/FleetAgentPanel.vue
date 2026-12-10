<template>
  <aside class="fleet-panel column no-wrap" aria-label="Agent details">
    <div v-if="!agent" class="fleet-panel__empty">
      Select an agent to see its updates, hardware and storage.
    </div>
    <template v-else>
      <!-- header -->
      <div class="fleet-panel__section">
        <div class="row items-center no-wrap">
          <span class="fleet-dot" :class="`tone-${health.tone}`" />
          <span class="fleet-mono text-weight-bold ellipsis q-ml-sm">{{
            agent.hostname
          }}</span>
          <q-space />
          <q-btn
            flat
            round
            dense
            size="sm"
            icon="close"
            aria-label="Close details"
            @click="$emit('close')"
          />
        </div>
        <div class="fleet-muted q-mt-xs ellipsis">
          {{ subtitle }}
        </div>
        <div class="row no-wrap q-gutter-sm q-mt-md">
          <q-btn
            unelevated
            no-caps
            class="col fleet-btn-primary"
            label="Take control"
            @click="runTakeControl(agent.agent_id)"
          />
          <q-btn
            outline
            no-caps
            class="col fleet-btn"
            label="Terminal"
            @click="runRemoteBackground(agent.agent_id, agent.plat)"
          />
          <q-btn
            outline
            no-caps
            class="fleet-btn"
            icon="more_horiz"
            aria-label="More actions"
          >
            <q-menu>
              <AgentActionMenu :agent="agent" />
            </q-menu>
          </q-btn>
        </div>
        <div
          class="fleet-tools q-mt-sm"
          :style="{ gridTemplateColumns: `repeat(${tools.length}, 1fr)` }"
        >
          <button
            v-for="t in tools"
            :key="t.tab"
            type="button"
            class="fleet-tool"
            @click="runRemoteBackground(agent.agent_id, agent.plat, t.tab)"
          >
            <q-icon :name="t.icon" size="18px" />
            <span>{{ t.label }}</span>
          </button>
        </div>
      </div>

      <div class="fleet-panel__body col scroll">
        <q-linear-progress v-if="loading" indeterminate size="2px" />

        <!-- who is signed in, and shadowing one of them (Windows only) -->
        <div v-if="agent.plat === 'windows'" class="fleet-panel__section">
          <div class="row items-center">
            <span class="fleet-section-title">Signed in</span>
            <span v-if="sessions" class="q-ml-sm fleet-muted"
              >{{ activeSessions.length }} active<template
                v-if="sessions.length > activeSessions.length"
                >,
                {{ sessions.length - activeSessions.length }}
                disconnected</template
              ></span
            >
            <q-space />
            <q-btn
              flat
              dense
              no-caps
              size="sm"
              :loading="sessionsLoading"
              :disable="!agent.status || agent.status !== 'online'"
              :label="sessions ? 'Refresh' : 'Show'"
              @click="loadSessions"
            />
          </div>
          <div v-if="sessionsError" class="tone-negative-text q-mt-xs">
            {{ sessionsError }}
          </div>
          <div
            v-else-if="sessions && !sessions.length"
            class="fleet-muted q-mt-xs"
          >
            Nobody is signed in.
          </div>
          <div
            v-for="s in activeSessions"
            :key="s.id"
            class="row no-wrap items-center q-mt-sm fleet-kv"
          >
            <span class="fleet-kv__val ellipsis"
              >{{ s.user
              }}<span class="fleet-muted">
                · {{ s.idle ? `idle ${idleText(s.idle)}` : "in use" }}</span
              ></span
            >
            <q-space />
            <q-btn
              flat
              dense
              no-caps
              size="sm"
              label="Shadow"
              :aria-label="`Shadow ${s.user}`"
              @click="shadow(s)"
            />
          </div>
          <q-expansion-item
            v-if="sessions && sessions.length > activeSessions.length"
            dense
            dense-toggle
            switch-toggle-side
            class="q-mt-sm fleet-installed"
            :label="`${sessions.length - activeSessions.length} disconnected`"
          >
            <div
              v-for="s in disconnectedSessions"
              :key="s.id"
              class="fleet-muted q-py-xs"
            >
              {{ s.user }} · since {{ s.since }}
            </div>
          </q-expansion-item>
        </div>

        <!-- updates (Windows only) -->
        <div v-if="agent.plat === 'windows'" class="fleet-panel__section">
          <div class="row items-center">
            <span class="fleet-section-title">Updates</span>
            <span
              v-if="pendingUpdates.length"
              class="q-ml-sm"
              :class="approvedCount ? 'tone-negative-text' : 'fleet-muted'"
              >{{ pendingUpdates.length }} not installed<template
                v-if="approvedCount"
                >, {{ approvedCount }} approved</template
              ></span
            >
            <span v-else-if="updates" class="q-ml-sm fleet-muted"
              >Up to date</span
            >
            <q-space />
            <q-btn
              flat
              dense
              no-caps
              size="sm"
              label="Rescan"
              @click="rescanUpdates"
            />
          </div>
          <div
            v-for="u in pendingUpdates.slice(0, 5)"
            :key="u.id"
            class="row no-wrap q-mt-sm fleet-kv"
          >
            <span
              class="fleet-kv__key"
              :class="`tone-${severityTone(u.severity)}-text`"
              >{{ u.severity || "Other" }}</span
            >
            <span class="fleet-kv__val"
              >{{ u.title
              }}<span v-if="u.action === 'approve'" class="fleet-tag q-ml-xs"
                >approved</span
              ></span
            >
          </div>
          <div
            v-if="pendingUpdates.length > 5"
            class="fleet-muted q-mt-xs text-caption"
          >
            and {{ pendingUpdates.length - 5 }} more
          </div>
          <q-btn
            v-if="approvedCount"
            outline
            no-caps
            class="full-width q-mt-md fleet-btn"
            label="Install approved updates"
            @click="installUpdates"
          />
          <q-expansion-item
            v-if="installedUpdates.length"
            dense
            dense-toggle
            switch-toggle-side
            expand-separator
            class="q-mt-sm fleet-installed"
            :label="`${installedUpdates.length} installed`"
          >
            <div
              v-for="u in installedUpdates.slice(0, 10)"
              :key="u.id"
              class="fleet-muted text-caption q-pl-lg q-py-xs ellipsis"
            >
              {{ u.title }}
            </div>
          </q-expansion-item>
        </div>

        <!-- system -->
        <div class="fleet-panel__section">
          <div class="fleet-section-title q-mb-sm">System</div>
          <div
            v-for="row in systemRows"
            :key="row.label"
            class="row no-wrap fleet-kv q-mb-xs"
          >
            <span class="fleet-kv__key">{{ row.label }}</span>
            <span class="fleet-kv__val" :class="{ 'fleet-mono': row.mono }">{{
              row.value
            }}</span>
          </div>
        </div>

        <!-- storage -->
        <div v-if="disks.length" class="fleet-panel__section">
          <div class="fleet-section-title q-mb-sm">Storage</div>
          <div v-for="disk in disks" :key="disk.device" class="q-mb-sm">
            <div class="row no-wrap items-baseline">
              <span class="fleet-mono">{{ disk.device }}</span>
              <q-space />
              <span
                >{{ disk.free }} free
                <span class="fleet-muted">/ {{ disk.total }}</span></span
              >
            </div>
            <q-linear-progress
              rounded
              size="4px"
              class="q-mt-xs"
              :value="disk.percent / 100"
              :color="diskColor(disk.percent)"
              track-color="grey-8"
            />
          </div>
        </div>

        <!-- checks -->
        <div class="fleet-panel__section row items-center no-wrap">
          <span class="fleet-section-title">Checks</span>
          <span class="q-ml-sm" :class="checksTone">{{ checksText }}</span>
          <q-space />
          <q-btn
            flat
            dense
            no-caps
            size="sm"
            label="All details"
            icon-right="chevron_right"
            @click="openDetails"
          />
        </div>
      </div>
    </template>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useQuasar } from "quasar";
import { useRouter } from "vue-router";
import { fetchAgent, runTakeControl, runRemoteBackground } from "@/api/agents";
import {
  fetchAgentUpdates,
  runAgentUpdateScan,
  runAgentUpdateInstall,
} from "@/api/winupdates";
import { notifySuccess } from "@/utils/notify";
import {
  runSupportScript,
  SCRIPT_SESSIONS,
} from "@/core/ensign/supportScripts";
import AgentActionMenu from "@/components/agents/AgentActionMenu.vue";
import { cpuText, healthOf, type FleetAgent } from "./agentStatus";

interface WinUpdate {
  id: number;
  title: string;
  severity: string | null;
  installed: boolean;
  action: string;
}

interface Disk {
  device: string;
  free: string;
  total: string;
  percent: number;
}

// The detail endpoint returns many more fields; these are the ones read here.
interface AgentDetail {
  total_ram: number | null;
  disks: Disk[] | null;
  make_model: string;
  cpu_model: string[] | string;
  operating_system: string;
  version: string;
  public_ip: string;
  local_ips: string;
  wmi_detail: Record<string, unknown> | null;
}

const props = defineProps<{ agent: FleetAgent | null }>();

// one click to the remote background tab support uses most
const tools = computed(() => {
  const list = [
    { tab: "filebrowser", label: "Files", icon: "folder_open" },
    { tab: "eventlog", label: "Event log", icon: "receipt_long" },
    { tab: "processes", label: "Processes", icon: "memory" },
    { tab: "services", label: "Services", icon: "miscellaneous_services" },
  ];
  // event log and services exist only for Windows agents
  return props.agent?.plat === "windows"
    ? list
    : list.filter((t) => t.tab === "filebrowser" || t.tab === "processes");
});
defineEmits<{ (e: "close"): void }>();

// ---- signed-in sessions + shadowing ---------------------------------------
interface Session {
  user: string;
  id: number;
  state: string;
  idle: string;
  since: string;
}
const sessions = ref<Session[] | null>(null);
const sessionsLoading = ref(false);
const sessionsError = ref("");
const activeSessions = computed(() =>
  (sessions.value ?? []).filter((s) => s.state === "active"),
);
const disconnectedSessions = computed(() =>
  (sessions.value ?? []).filter((s) => s.state !== "active"),
);

// on demand: each look runs a read-only script and lands in the agent's history
async function loadSessions() {
  const a = props.agent;
  if (!a) return;
  sessionsLoading.value = true;
  sessionsError.value = "";
  try {
    const r = await runSupportScript<{ sessions: Session[] | Session | null }>(
      a.agent_id,
      SCRIPT_SESSIONS,
      {},
    );
    if (props.agent?.agent_id !== a.agent_id) return; // moved on meanwhile
    if (!r.ok) {
      sessionsError.value = r.error;
      return;
    }
    // PowerShell sends one session as an object, not a list
    const list = r.sessions ? ([] as Session[]).concat(r.sessions) : [];
    sessions.value = list.sort((x, y) => x.user.localeCompare(y.user));
  } catch (e) {
    sessionsError.value =
      e instanceof Error ? e.message : "Could not list the sessions.";
  } finally {
    sessionsLoading.value = false;
  }
}

// quser idle: "5" minutes, "4:43" hours:minutes, "1+02:03" days+hours:minutes
function idleText(idle: string): string {
  const m = /^(?:(\d+)\+)?(?:(\d+):)?(\d+)$/.exec(idle);
  if (!m) return idle;
  const [, d, h, min] = m;
  const parts: string[] = [];
  if (d) parts.push(`${d}d`);
  if (h && h !== "0") parts.push(`${parseInt(h, 10)}h`);
  parts.push(`${parseInt(min, 10)}m`);
  return parts.join(" ");
}

// MeshCentral lists the sessions when Take control opens; the person picked is
// asked to allow it (prompt + privacy bar, set on the device group 10 Dec 2026)
function shadow(s: Session) {
  const a = props.agent;
  if (!a) return;
  runTakeControl(a.agent_id);
  // MeshCentral does not always start the desktop by itself: Connect asks the
  // agent who is signed in and lists them to pick from
  const away = /[+:]/.test(s.idle) || parseInt(s.idle || "0", 10) >= 15;
  $q.notify({
    message: `In the Take control window, click Connect, then pick ${s.user}. They'll be asked to allow it and can end it from the bar at the top of their screen.${away ? ` ${s.user} has been idle ${idleText(s.idle)}, so nobody may be there to allow it: it is refused after 30 seconds.` : ""}`,
    timeout: 15000,
    actions: [{ label: "OK", color: "white" }],
  });
}

const $q = useQuasar();
const router = useRouter();

const detail = ref<AgentDetail | null>(null);
const updates = ref<WinUpdate[] | null>(null);
const loading = ref(false);

const health = computed(() =>
  props.agent ? healthOf(props.agent) : { label: "", tone: "muted" },
);

const subtitle = computed(() => {
  const a = props.agent;
  if (!a) return "";
  const parts = [a.description || a.site_name];
  if (a.logged_username && a.logged_username !== "-")
    parts.push(
      a.italic
        ? `${a.logged_username} last signed in`
        : `${a.logged_username} signed in`,
    );
  return parts.filter(Boolean).join(" · ");
});

const pendingUpdates = computed(() =>
  (updates.value ?? [])
    .filter((u) => !u.installed && u.action !== "ignore")
    .sort((a, b) => severityRank(a.severity) - severityRank(b.severity)),
);
// approved and not installed: what Tactical counts as "patches pending"
const approvedCount = computed(
  () => pendingUpdates.value.filter((u) => u.action === "approve").length,
);
const installedUpdates = computed(() =>
  (updates.value ?? []).filter((u) => u.installed),
);

function severityRank(sev: string | null): number {
  const order = ["Critical", "Important", "Moderate", "Low"];
  const i = order.indexOf(sev ?? "");
  return i === -1 ? order.length : i;
}

function severityTone(sev: string | null): string {
  if (sev === "Critical") return "negative";
  if (sev === "Important") return "warning";
  return "muted";
}

function biosText(wmi: Record<string, unknown> | null): string {
  // Windows WMI: bios is a list of lists of objects.
  const bios = (
    wmi?.bios as Array<Array<Record<string, string>>> | undefined
  )?.[0]?.[0];
  if (!bios) return "";
  const version = bios.SMBIOSBIOSVersion || bios.Version || "";
  const date = (bios.ReleaseDate || "").slice(0, 10);
  return [bios.Manufacturer, version, date].filter(Boolean).join(" · ");
}

const systemRows = computed(() => {
  const a = props.agent;
  const d = detail.value;
  if (!a) return [];
  const rows: { label: string; value: string; mono?: boolean }[] = [
    { label: "OS", value: d?.operating_system || a.operating_system },
    { label: "Agent", value: `v${d?.version || a.version}`, mono: true },
    { label: "CPU", value: cpuText(d?.cpu_model ?? a.cpu_model) },
    {
      label: "Memory",
      value: d?.total_ram ? `${d.total_ram} GB` : "",
    },
    { label: "Model", value: d?.make_model || a.make_model },
    { label: "BIOS", value: biosText(d?.wmi_detail ?? null) },
    { label: "LAN IP", value: d?.local_ips || a.local_ips, mono: true },
    { label: "Public IP", value: d?.public_ip || a.public_ip, mono: true },
  ];
  return rows.filter((r) => r.value && r.value !== "v");
});

const disks = computed(() => detail.value?.disks ?? []);

const checksText = computed(() => {
  const c = props.agent?.checks;
  if (!c || c.total === 0) return "None configured";
  if (c.failing) return `${c.failing} of ${c.total} failing`;
  if (c.warning) return `${c.warning} of ${c.total} warning`;
  return `${c.total} passing`;
});

const checksTone = computed(() => {
  const c = props.agent?.checks;
  if (!c || c.total === 0) return "fleet-muted";
  if (c.failing) return "tone-negative-text";
  if (c.warning) return "tone-warning-text";
  return "tone-positive-text";
});

function diskColor(percent: number): string {
  if (percent >= 95) return "negative";
  if (percent >= 80) return "warning";
  return "primary";
}

let requestSeq = 0;
async function load(agentId: string, plat: string) {
  const seq = ++requestSeq;
  loading.value = true;
  detail.value = null;
  updates.value = null;
  try {
    const [d, u] = await Promise.all([
      fetchAgent(agentId),
      plat === "windows" ? fetchAgentUpdates(agentId) : Promise.resolve(null),
    ]);
    // a newer selection has started; drop this answer
    if (seq !== requestSeq) return;
    detail.value = d ?? null;
    updates.value = u ?? null;
  } finally {
    if (seq === requestSeq) loading.value = false;
  }
}

watch(
  () => props.agent?.agent_id,
  (id) => {
    sessions.value = null;
    sessionsError.value = "";
    sessionsLoading.value = false;
    if (id && props.agent) load(id, props.agent.plat);
    else {
      detail.value = null;
      updates.value = null;
    }
  },
  { immediate: true },
);

async function rescanUpdates() {
  if (!props.agent) return;
  try {
    notifySuccess(await runAgentUpdateScan(props.agent.agent_id));
  } catch (e) {
    console.error(e);
  }
}

function installUpdates() {
  const a = props.agent;
  if (!a) return;
  $q.dialog({
    title: `Install approved updates on ${a.hostname}?`,
    message:
      "Only updates approved by policy or by hand are installed. The machine may restart if the patch policy allows it.",
    cancel: true,
    ok: { label: "Install", color: "primary" },
  }).onOk(async () => {
    try {
      notifySuccess(await runAgentUpdateInstall(a.agent_id));
    } catch (e) {
      console.error(e);
    }
  });
}

function openDetails() {
  if (props.agent) router.push(`/agents/${props.agent.agent_id}`);
}
</script>

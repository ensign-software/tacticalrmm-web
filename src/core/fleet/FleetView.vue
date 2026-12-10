<template>
  <q-page class="fleet-page column no-wrap" :style-fn="pageHeight">
    <!-- page header -->
    <header class="fleet-head row items-end no-wrap">
      <div class="col fleet-head__title">
        <h1 class="fleet-h1 ellipsis">{{ scope.title }}</h1>
        <div class="fleet-muted ellipsis">
          {{ scope.subtitle
          }}<template v-if="lastLoaded"> · updated {{ lastLoaded }}</template>
        </div>
      </div>
      <div class="fleet-stats" role="group" aria-label="Summary">
        <button
          v-for="stat in stats"
          :key="stat.label"
          type="button"
          class="fleet-stat"
          :class="{
            'fleet-stat--active': stat.active,
            'fleet-stat--static': !stat.filter,
          }"
          :aria-disabled="!stat.filter"
          @click="stat.filter && toggleQuickFilter(stat.filter)"
        >
          <span class="fleet-stat__label">{{ stat.label }}</span>
          <span class="fleet-stat__value" :class="stat.tone"
            >{{ stat.value
            }}<span v-if="stat.of !== undefined" class="fleet-muted"
              >/{{ stat.of }}</span
            ></span
          >
        </button>
      </div>
    </header>

    <!-- toolbar -->
    <div class="fleet-toolbar row items-center no-wrap">
      <div class="fleet-segment" role="tablist" aria-label="Agent type">
        <button
          v-for="t in tabs"
          :key="t.value"
          type="button"
          role="tab"
          :aria-selected="tab === t.value"
          class="fleet-segment__item"
          :class="{ 'fleet-segment__item--on': tab === t.value }"
          @click="tab = t.value"
        >
          {{ t.label }}
        </button>
      </div>
      <q-input
        ref="searchRef"
        v-model="search"
        dense
        outlined
        clearable
        placeholder="Search agents"
        class="fleet-search q-ml-md"
        aria-label="Search agents"
        @keydown.esc="($event.target as HTMLInputElement).blur()"
      >
        <template #prepend><q-icon name="search" size="xs" /></template>
      </q-input>
      <q-btn
        outline
        no-caps
        class="fleet-btn q-ml-sm"
        icon="filter_list"
        :label="activeFilterCount ? `Filter · ${activeFilterCount}` : 'Filter'"
      >
        <q-menu>
          <q-list dense style="min-width: 220px">
            <q-item-label header>Show only agents with</q-item-label>
            <q-item v-for="opt in flagFilters" :key="opt.key" tag="label">
              <q-item-section side>
                <q-checkbox
                  dense
                  :model-value="parsed[opt.key]"
                  @update:model-value="setFlag(opt.key, $event)"
                />
              </q-item-section>
              <q-item-section>{{ opt.label }}</q-item-section>
            </q-item>
            <q-item-label header>Availability</q-item-label>
            <q-item
              v-for="opt in availabilityOptions"
              :key="opt.value"
              tag="label"
            >
              <q-item-section side>
                <q-radio
                  dense
                  :val="opt.value"
                  :model-value="parsed.availability"
                  @update:model-value="setAvailability"
                />
              </q-item-section>
              <q-item-section>{{ opt.label }}</q-item-section>
            </q-item>
          </q-list>
          <div class="row q-pa-sm">
            <q-space />
            <q-btn
              flat
              no-caps
              label="Clear"
              :disable="!activeFilterCount"
              @click="clearFilters"
            />
          </div>
        </q-menu>
      </q-btn>
      <q-btn
        outline
        no-caps
        class="fleet-btn q-ml-sm"
        icon="view_column"
        label="Columns"
      >
        <q-menu>
          <q-list dense style="min-width: 200px">
            <q-item-label header>Columns</q-item-label>
            <q-option-group
              class="q-px-sm"
              type="checkbox"
              dense
              :options="columnOptions"
              :model-value="chosenColumns"
              @update:model-value="setColumns"
            />
          </q-list>
          <div class="row q-pa-sm">
            <q-space />
            <q-btn
              flat
              no-caps
              label="Reset to default"
              :disable="!customColumns"
              @click="resetColumns"
            />
          </div>
        </q-menu>
      </q-btn>
      <q-space />
      <template v-if="selected.length">
        <span class="fleet-muted q-mr-sm">{{ selected.length }} selected</span>
        <q-btn
          outline
          no-caps
          class="fleet-btn q-mr-sm"
          label="Run script"
          @click="bulk('script')"
        />
        <q-btn
          outline
          no-caps
          class="fleet-btn q-mr-sm"
          label="Run command"
          @click="bulk('command')"
        />
        <q-btn
          flat
          round
          dense
          icon="close"
          aria-label="Clear selection"
          @click="selected = []"
        />
      </template>
    </div>

    <!-- table + panel -->
    <div class="fleet-main col row no-wrap">
      <div class="fleet-table-wrap col column no-wrap">
        <q-table
          ref="tableRef"
          class="fleet-table col"
          flat
          dense
          virtual-scroll
          :virtual-scroll-item-size="38"
          :virtual-scroll-sticky-size-start="38"
          :rows="rows"
          :columns="columns"
          :visible-columns="visibleColumns"
          row-key="agent_id"
          selection="multiple"
          v-model:selected="selected"
          v-model:pagination="pagination"
          :rows-per-page-options="[0]"
          :loading="loading"
          binary-state-sort
          hide-bottom
          no-data-label="No agents here"
        >
          <template #header-selection="scope">
            <q-checkbox v-model="scope.selected" dense size="sm" />
          </template>
          <template #body="props">
            <q-tr
              :props="props"
              class="fleet-row cursor-pointer"
              :class="{
                'fleet-row--active': props.row.agent_id === activeId,
                'fleet-row--offline': props.row.status !== 'online',
              }"
              @click="activate(props.row)"
              @dblclick="doubleClick(props.row)"
              @contextmenu="activate(props.row)"
            >
              <q-td auto-width @click.stop>
                <q-checkbox v-model="props.selected" dense size="sm" />
              </q-td>
              <q-td key="hostname" :props="props" class="fleet-mono">
                {{ props.row.hostname }}
              </q-td>
              <q-td key="description" :props="props" class="fleet-desc">
                <span class="ellipsis block">{{ props.row.description }}</span>
              </q-td>
              <q-td key="client" :props="props">{{
                props.row.client_name
              }}</q-td>
              <q-td key="site" :props="props">{{ props.row.site_name }}</q-td>
              <q-td key="user" :props="props">
                <span :class="{ 'fleet-italic': props.row.italic }">{{
                  props.row.logged_username === "-"
                    ? "—"
                    : props.row.logged_username
                }}</span>
                <q-tooltip v-if="props.row.italic" :delay="500"
                  >Last signed-in user; nobody is signed in now</q-tooltip
                >
              </q-td>
              <q-td key="health" :props="props">
                <span class="row no-wrap items-center">
                  <span
                    class="fleet-dot q-mr-sm"
                    :class="`tone-${healthOf(props.row).tone}`"
                  />{{ healthOf(props.row).label }}
                </span>
              </q-td>
              <q-td key="attention" :props="props">
                <template v-if="attentionOf(props.row).length">
                  <span
                    class="row no-wrap items-center"
                    :class="`tone-${attentionOf(props.row)[0].tone}-text`"
                  >
                    <q-icon
                      :name="attentionOf(props.row)[0].icon"
                      size="16px"
                      class="q-mr-xs"
                    />{{ attentionOf(props.row)[0].label }}
                    <span
                      v-if="attentionOf(props.row).length > 1"
                      class="fleet-more q-ml-xs"
                      >+{{ attentionOf(props.row).length - 1 }}</span
                    >
                  </span>
                  <q-tooltip v-if="attentionOf(props.row).length > 1">
                    <div v-for="item in attentionOf(props.row)" :key="item.key">
                      {{ item.label }}
                    </div>
                  </q-tooltip>
                </template>
                <span v-else class="fleet-muted">—</span>
              </q-td>
              <q-td key="seen" :props="props" class="fleet-mono">
                {{ seenText(props.row.last_seen) }}
                <q-tooltip :delay="500">{{
                  formatDate(props.row.last_seen)
                }}</q-tooltip>
              </q-td>
              <q-td key="uptime" :props="props">
                <span class="row no-wrap items-center">
                  <span
                    class="fleet-uptime__text"
                    :class="{
                      'tone-warning-text': isLongUptime(uptime(props.row)),
                    }"
                    >{{ uptimeText(uptime(props.row)) }}</span
                  >
                  <span class="fleet-uptime__track">
                    <span
                      class="fleet-uptime__bar"
                      :class="{
                        'fleet-uptime__bar--long': isLongUptime(
                          uptime(props.row),
                        ),
                      }"
                      :style="{
                        width: `${uptimeFraction(uptime(props.row)) * 100}%`,
                      }"
                    />
                  </span>
                </span>
              </q-td>
              <q-td key="version" :props="props" class="fleet-mono">{{
                props.row.version
              }}</q-td>
              <q-td key="operating_system" :props="props">{{
                props.row.operating_system
              }}</q-td>
              <q-td key="public_ip" :props="props" class="fleet-mono">{{
                props.row.public_ip
              }}</q-td>
              <q-td key="local_ips" :props="props" class="fleet-mono">{{
                props.row.local_ips
              }}</q-td>
              <q-td key="make_model" :props="props">{{
                props.row.make_model
              }}</q-td>
              <q-td key="serial_number" :props="props" class="fleet-mono">{{
                props.row.serial_number
              }}</q-td>
              <q-td key="cpu_model" :props="props">{{
                cpuText(props.row.cpu_model)
              }}</q-td>
              <q-menu context-menu>
                <AgentActionMenu :agent="props.row" />
              </q-menu>
            </q-tr>
          </template>
        </q-table>
        <footer class="fleet-foot row items-center no-wrap">
          <span class="fleet-muted"
            >{{ rows.length }} of {{ typeAgents.length }} agents</span
          >
          <q-btn
            v-if="rows.length < typeAgents.length"
            flat
            dense
            no-caps
            size="sm"
            class="q-ml-sm"
            label="Show all"
            @click="clearFilters"
          />
          <q-space />
          <span class="fleet-muted fleet-mono gt-sm"
            >↑↓ move · ↵ open · space select · / search</span
          >
        </footer>
      </div>
      <FleetAgentPanel
        v-if="activeAgent"
        class="fleet-panel-slot"
        :agent="activeAgent"
        @close="activeId = null"
      />
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, ref, watch } from "vue";
import { useQuasar, type QTable, type QTableColumn } from "quasar";
import { useStore } from "vuex";
import { useRouter } from "vue-router";
import { runTakeControl, runRemoteBackground } from "@/api/agents";
import { runURLAction } from "@/api/core";
import { notifyWarning } from "@/utils/notify";
import AgentActionMenu from "@/components/agents/AgentActionMenu.vue";
import EditAgent from "@/components/modals/agents/EditAgent.vue";
import BulkAction from "@/components/modals/agents/BulkAction.vue";
import FleetAgentPanel from "./FleetAgentPanel.vue";
import {
  attentionOf,
  cpuText,
  healthOf,
  isLongUptime,
  seenText,
  uptimeFraction,
  uptimeSeconds,
  uptimeText,
  type FleetAgent,
} from "./agentStatus";
import {
  buildFilter,
  matchesFilter,
  parseFilter,
  type Availability,
} from "./agentFilter";
import "./fleet.scss";

const store = useStore();
const $q = useQuasar();
const router = useRouter();

// ---- data ----------------------------------------------------------------
const agents = computed<FleetAgent[]>(() => store.state.agents);
const loading = computed<boolean>(() => store.state.agentTableLoading);
const formatDate = computed(() => store.getters.formatDate);

function refresh(clearTreeSelected = false, clearSubTable = false) {
  if (clearSubTable) store.commit("destroySubTable");
  store.dispatch("refreshDashboard", clearTreeSelected);
}
// child components (action menu, edit dialogs) refresh through this
provide("refreshDashboard", refresh);

const lastLoaded = ref("");
watch(agents, () => {
  const d = new Date();
  lastLoaded.value = d.toTimeString().slice(0, 5);
});

// refresh every two minutes while the tab is visible
let poll: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  // the fleet view filters by type itself, so load every type
  store.commit("SET_AGENT_TABLE_ALL_TYPES", true);
  refresh();
  poll = setInterval(() => {
    if (document.visibilityState === "visible" && !loading.value)
      store.dispatch("loadAgents");
  }, 120 * 1000);
  window.addEventListener("keydown", onKeydown);
});
onBeforeUnmount(() => {
  store.commit("SET_AGENT_TABLE_ALL_TYPES", false);
  clearInterval(poll);
  window.removeEventListener("keydown", onKeydown);
});

// ---- scope (which client or site) ---------------------------------------
interface TreeSite {
  id: number;
  label: string;
}
interface TreeClient {
  id: number;
  label: string;
  children: TreeSite[];
}
const selectedTree = computed<string>(() => store.state.selectedTree);
const scope = computed(() => {
  const [kind, rawId] = (selectedTree.value || "").split("|");
  const id = Number(rawId);
  const tree: TreeClient[] = store.state.tree;
  if (kind === "Client") {
    const client = tree.find((c) => c.id === id);
    const n = client?.children.length ?? 0;
    return {
      kind: "client",
      title: client?.label ?? "Client",
      subtitle: `${n} ${n === 1 ? "site" : "sites"}`,
    };
  }
  if (kind === "Site") {
    for (const client of tree) {
      const site = client.children.find((s) => s.id === id);
      if (site)
        return { kind: "site", title: site.label, subtitle: client.label };
    }
    return { kind: "site", title: "Site", subtitle: "" };
  }
  const n = tree.length;
  return {
    kind: "all",
    title: "All clients",
    subtitle: `${n} ${n === 1 ? "client" : "clients"}`,
  };
});

// ---- type tabs -----------------------------------------------------------
const tabs = [
  { label: "All", value: "mixed" },
  { label: "Servers", value: "server" },
  { label: "Workstations", value: "workstation" },
];
const tab = ref<string>(store.state.defaultAgentTblTab || "mixed");
watch(
  () => store.state.defaultAgentTblTab,
  (v) => {
    if (v) tab.value = v;
  },
);
const typeAgents = computed(() =>
  tab.value === "mixed"
    ? agents.value
    : agents.value.filter((a) => a.monitoring_type === tab.value),
);

// ---- search and filters --------------------------------------------------
const searchRef = ref<{ focus: () => void } | null>(null);
const search = ref("");
const parsed = computed(() => parseFilter(search.value));
type FlagKey = "checks" | "patches" | "actions" | "reboot";
const flagFilters: { key: FlagKey; label: string }[] = [
  { key: "checks", label: "Failing checks" },
  { key: "patches", label: "Updates pending" },
  { key: "actions", label: "Pending actions" },
  { key: "reboot", label: "Reboot due" },
];
const availabilityOptions: { value: Availability; label: string }[] = [
  { value: "all", label: "Any" },
  { value: "online", label: "Online" },
  { value: "offline", label: "Offline" },
  { value: "overdue", label: "Overdue" },
  { value: "expired", label: "Offline 30+ days" },
];

function writeFilter(next: Omit<ReturnType<typeof parseFilter>, "text">) {
  const tokens = buildFilter(next);
  search.value = [parsed.value.text, tokens].filter(Boolean).join(" ");
}
function setFlag(key: FlagKey, on: boolean) {
  writeFilter({ ...parsed.value, [key]: on });
}
function setAvailability(value: Availability) {
  writeFilter({ ...parsed.value, availability: value });
}
function clearFilters() {
  search.value = "";
}
const activeFilterCount = computed(() => {
  const p = parsed.value;
  return (
    [p.checks, p.patches, p.actions, p.reboot].filter(Boolean).length +
    (p.availability !== "all" ? 1 : 0)
  );
});
function toggleQuickFilter(key: FlagKey | "online") {
  if (key === "online")
    setAvailability(parsed.value.availability === "online" ? "all" : "online");
  else setFlag(key, !parsed.value[key]);
}

watch(selectedTree, () => {
  if (store.state.clearSearchWhenSwitching) clearFilters();
});

const rows = computed(() =>
  typeAgents.value.filter((a) => matchesFilter(a, parsed.value)),
);

// ---- stats ---------------------------------------------------------------
const stats = computed(() => {
  const list = typeAgents.value;
  const online = list.filter((a) => a.status === "online").length;
  const reboot = list.filter((a) => a.needs_reboot).length;
  const failing = list.filter((a) => a.checks?.has_failing_checks).length;
  return [
    {
      label: "Agents",
      value: list.length,
      tone: "",
      filter: null,
      active: false,
    },
    {
      label: "Online",
      value: online,
      of: list.length,
      tone: online < list.length ? "tone-warning-text" : "",
      filter: "online" as const,
      active: parsed.value.availability === "online",
    },
    {
      label: "Reboot due",
      value: reboot,
      tone: reboot ? "tone-warning-text" : "",
      filter: "reboot" as const,
      active: parsed.value.reboot,
    },
    {
      label: "Failing checks",
      value: failing,
      tone: failing ? "tone-negative-text" : "",
      filter: "checks" as const,
      active: parsed.value.checks,
    },
  ];
});

// ---- columns -------------------------------------------------------------
const healthRank = { overdue: 0, offline: 1, online: 2 } as const;
const columns: QTableColumn<FleetAgent>[] = [
  {
    name: "hostname",
    label: "Hostname",
    field: "hostname",
    align: "left",
    sortable: true,
  },
  {
    name: "description",
    label: "Description",
    field: "description",
    align: "left",
    sortable: true,
  },
  {
    name: "client",
    label: "Client",
    field: "client_name",
    align: "left",
    sortable: true,
  },
  {
    name: "site",
    label: "Site",
    field: "site_name",
    align: "left",
    sortable: true,
  },
  {
    name: "user",
    label: "User",
    field: "logged_username",
    align: "left",
    sortable: true,
  },
  {
    name: "health",
    label: "Health",
    field: (a) => (a.maintenance_mode ? 3 : (healthRank[a.status] ?? 1)),
    align: "left",
    sortable: true,
  },
  {
    name: "attention",
    label: "Attention",
    field: (a) => attentionOf(a).length,
    align: "left",
    sortable: true,
  },
  {
    name: "seen",
    label: "Seen",
    field: (a) => (a.last_seen ? new Date(a.last_seen).getTime() : 0),
    align: "left",
    sortable: true,
  },
  {
    name: "uptime",
    label: "Uptime",
    field: (a) => uptimeSeconds(a.boot_time) ?? -1,
    align: "left",
    sortable: true,
  },
  {
    name: "version",
    label: "Agent version",
    field: "version",
    align: "left",
    sortable: true,
  },
  {
    name: "operating_system",
    label: "Operating system",
    field: "operating_system",
    align: "left",
    sortable: true,
  },
  {
    name: "public_ip",
    label: "Public IP",
    field: "public_ip",
    align: "left",
    sortable: true,
  },
  {
    name: "local_ips",
    label: "LAN IPs",
    field: "local_ips",
    align: "left",
    sortable: true,
  },
  {
    name: "make_model",
    label: "Make/model",
    field: "make_model",
    align: "left",
    sortable: true,
  },
  {
    name: "serial_number",
    label: "Serial number",
    field: "serial_number",
    align: "left",
    sortable: true,
  },
  {
    name: "cpu_model",
    label: "CPU",
    field: (a) => cpuText(a.cpu_model),
    align: "left",
    sortable: true,
  },
];

const ALWAYS = ["hostname", "health", "attention"];
const DEFAULT_COLUMNS = [
  "description",
  "client",
  "site",
  "user",
  "seen",
  "uptime",
];
const COLUMNS_KEY = "fleet_table_columns";

function readColumns(): string[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? "null");
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
const storedColumns = ref<string[] | null>(readColumns());
const customColumns = computed(() => storedColumns.value !== null);
const chosenColumns = computed(() => storedColumns.value ?? DEFAULT_COLUMNS);
const columnOptions = columns
  .filter((c) => !ALWAYS.includes(c.name))
  .map((c) => ({ label: c.label, value: c.name }));

function setColumns(names: string[]) {
  storedColumns.value = names;
  localStorage.setItem(COLUMNS_KEY, JSON.stringify(names));
}
function resetColumns() {
  storedColumns.value = null;
  localStorage.removeItem(COLUMNS_KEY);
}

const visibleColumns = computed(() => {
  const chosen = new Set([...ALWAYS, ...chosenColumns.value]);
  // the client column says nothing inside one client, nor site inside one site
  if (scope.value.kind !== "all") chosen.delete("client");
  if (scope.value.kind === "site") chosen.delete("site");
  return columns.map((c) => c.name).filter((n) => chosen.has(n));
});

// ---- selection, active row, keyboard ------------------------------------
const tableRef = ref<QTable | null>(null);
const pagination = ref({
  rowsPerPage: 0,
  sortBy: "hostname",
  descending: false,
});
const selected = ref<FleetAgent[]>([]);
// drop selections that are no longer in the list (filtered out, moved, removed)
watch(rows, (list) => {
  const ids = new Set(list.map((a) => a.agent_id));
  if (selected.value.some((a) => !ids.has(a.agent_id)))
    selected.value = selected.value.filter((a) => ids.has(a.agent_id));
});

const activeId = computed<string | null>({
  get: () => store.state.selectedRow,
  set: (id) =>
    id ? store.commit("setActiveRow", id) : store.commit("destroySubTable"),
});
const activeAgent = computed(
  () => agents.value.find((a) => a.agent_id === activeId.value) ?? null,
);

function activate(agent: FleetAgent) {
  store.commit("setActiveRow", agent.agent_id);
  store.commit("setAgentPlatform", agent.plat);
}

function doubleClick(agent: FleetAgent) {
  activate(agent);
  switch (store.state.agentDblClickAction) {
    case "editagent":
      $q.dialog({
        component: EditAgent,
        componentProps: { agent_id: agent.agent_id },
      }).onOk(() => refresh());
      break;
    case "takecontrol":
      runTakeControl(agent.agent_id);
      break;
    case "remotebg":
      runRemoteBackground(agent.agent_id, agent.plat);
      break;
    case "urlaction":
      runURLAction({
        agent_id: agent.agent_id,
        action: store.state.agentUrlAction,
      });
      break;
    default:
      router.push(`/agents/${agent.agent_id}`);
  }
}

function sortedRows(): FleetAgent[] {
  // the rows in the order the table shows them
  const t = tableRef.value as unknown as { computedRows?: FleetAgent[] } | null;
  return t?.computedRows ?? rows.value;
}

function moveActive(step: number) {
  const list = sortedRows();
  if (!list.length) return;
  const i = list.findIndex((a) => a.agent_id === activeId.value);
  const next = Math.min(list.length - 1, Math.max(0, i === -1 ? 0 : i + step));
  activate(list[next]);
  tableRef.value?.scrollTo(next);
}

function toggleSelected(agent: FleetAgent) {
  const has = selected.value.some((a) => a.agent_id === agent.agent_id);
  selected.value = has
    ? selected.value.filter((a) => a.agent_id !== agent.agent_id)
    : [...selected.value, agent];
}

function onKeydown(e: KeyboardEvent) {
  const target = e.target as HTMLElement | null;
  const typing =
    target &&
    (target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.isContentEditable);
  // leave dialogs and menus alone
  if (typing || document.querySelector(".q-dialog, .q-menu")) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  // Enter and Space belong to whatever control has focus (a tab, a tile, a
  // sidebar row), not to the table
  if (
    (e.key === "Enter" || e.key === " ") &&
    target?.closest(
      'button, a, [role="button"], [role="tab"], .q-item, .q-checkbox',
    )
  )
    return;

  if (e.key === "ArrowDown" || e.key === "j") {
    e.preventDefault();
    moveActive(1);
  } else if (e.key === "ArrowUp" || e.key === "k") {
    e.preventDefault();
    moveActive(-1);
  } else if (e.key === "Enter" && activeAgent.value) {
    e.preventDefault();
    router.push(`/agents/${activeAgent.value.agent_id}`);
  } else if (e.key === " " && activeAgent.value) {
    e.preventDefault();
    toggleSelected(activeAgent.value);
  } else if (e.key === "/") {
    e.preventDefault();
    searchRef.value?.focus();
  } else if (e.key === "Escape") {
    if (selected.value.length) selected.value = [];
    else activeId.value = null;
  }
}

// ---- bulk ----------------------------------------------------------------
function bulk(mode: "script" | "command") {
  // the bulk endpoint also filters by platform, so preset it when they agree
  const plats = new Set(selected.value.map((a) => a.plat));
  if (plats.size > 1)
    notifyWarning(
      "The selection mixes platforms. The run reaches only the agents matching the OS chosen in the dialog.",
      8000,
    );
  $q.dialog({
    component: BulkAction,
    componentProps: {
      mode,
      agents: selected.value.map((a) => a.agent_id),
      osType: plats.size === 1 ? [...plats][0] : null,
    },
  });
}

// ---- helpers for the template -------------------------------------------
// a fixed-height page, so the table scrolls inside it rather than the window
function pageHeight(offset: number) {
  return { height: `calc(100vh - ${offset}px)` };
}

function uptime(agent: FleetAgent) {
  return uptimeSeconds(agent.boot_time);
}
</script>

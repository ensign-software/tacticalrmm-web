<template>
  <q-page class="fleet-page mot-page column no-wrap" :style-fn="pageHeight">
    <header class="fleet-head row items-end no-wrap">
      <div class="col fleet-head__title">
        <h1 class="fleet-h1 ellipsis">MOT</h1>
        <div class="fleet-muted ellipsis">
          Every server, read-only: storage, shadow copies, backups, Domain
          Admins and customer lockdown.
        </div>
      </div>
    </header>

    <div v-if="fatal" class="mot-fatal q-pa-lg">
      <q-icon name="cloud_off" size="md" class="q-mr-sm" />{{ fatal }}
    </div>

    <template v-else>
      <div class="fleet-toolbar row items-center no-wrap q-gutter-x-sm">
        <q-select
          v-if="runOptions.length"
          v-model="runId"
          :options="runOptions"
          emit-value
          map-options
          dense
          outlined
          options-dense
          label="MOT"
          class="mot-run-select"
          :disable="running"
          @update:model-value="openRun"
        />
        <q-btn
          unelevated
          no-caps
          color="primary"
          icon="play_arrow"
          label="Start MOT"
          :loading="running"
          :disable="!config || running"
          @click="startMot"
        />
        <q-btn
          v-if="run"
          flat
          no-caps
          icon="download"
          label="Download CSV"
          :disable="running"
          @click="downloadCsv"
        />
        <q-space />
        <q-btn
          v-if="schedule"
          flat
          no-caps
          icon="schedule"
          :label="scheduleLabel"
          aria-label="MOT schedule"
        >
          <q-menu
            anchor="bottom right"
            self="top right"
            @before-show="editFromSchedule"
          >
            <div class="mot-schedule q-pa-md column q-gutter-y-sm">
              <div class="text-weight-medium">Run the MOT by itself</div>
              <q-toggle v-model="edit.enabled" label="Weekly" />
              <div class="row q-gutter-x-sm no-wrap">
                <q-select
                  v-model="edit.day"
                  :options="dayOptions"
                  emit-value
                  map-options
                  dense
                  outlined
                  label="Day"
                  class="col"
                  :disable="!edit.enabled"
                />
                <q-input
                  v-model="edit.time"
                  dense
                  outlined
                  label="Time"
                  type="time"
                  class="mot-schedule__time"
                  :disable="!edit.enabled"
                />
              </div>
              <div class="fleet-muted text-caption">
                UK time ({{ schedule.timezone }}). Runs on every server and is
                saved here as run by "schedule".
              </div>
              <div v-if="!schedule.ready" class="text-warning text-caption">
                Not set up on the server yet: scheduled runs will not start.
              </div>
              <div v-if="schedule.lastRun" class="fleet-muted text-caption">
                Last scheduled run {{ when(schedule.lastRun.created_at) }}.
              </div>
              <div class="row justify-end">
                <q-btn
                  v-close-popup
                  unelevated
                  no-caps
                  color="primary"
                  label="Save"
                  :disable="!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(edit.time)"
                  @click="saveSchedule"
                />
              </div>
            </div>
          </q-menu>
        </q-btn>
        <span v-if="running" class="fleet-muted"
          >{{ doneCount }} of {{ totalServers }} servers checked</span
        >
        <span v-else-if="run" class="fleet-muted"
          >Run by {{ run.by }} · {{ when(run.at) }}</span
        >
      </div>
      <q-linear-progress
        v-if="running"
        :value="totalServers ? doneCount / totalServers : 0"
        color="primary"
        size="3px"
      />

      <div class="mot-body col scroll">
        <div v-if="!run" class="fleet-muted q-pa-lg">
          No MOT yet. Start one: it runs a read-only check on every server
          (about two minutes) and keeps the result here.
        </div>

        <template v-else>
          <div class="mot-summary row q-gutter-sm q-mb-md">
            <span class="mot-chip mot-chip--flag"
              >{{ counts.flag }} to fix</span
            >
            <span class="mot-chip mot-chip--check"
              >{{ counts.check }} to check by hand</span
            >
            <span class="mot-chip mot-chip--ok">{{ counts.ok }} OK</span>
            <span class="mot-chip mot-chip--none"
              >{{ counts.none }} not checked</span
            >
          </div>

          <section
            v-for="g in groups"
            :key="g.group.name"
            class="mot-group q-mb-lg"
          >
            <h2 class="mot-h2 row items-center no-wrap">
              <span>{{ g.group.name }}</span>
              <span
                v-if="g.group.onBoard === false"
                class="fleet-muted text-caption q-ml-sm"
                >not on the MOT board</span
              >
              <q-space />
              <span v-if="g.flags" class="mot-chip mot-chip--flag q-ml-sm"
                >{{ g.flags }} to fix</span
              >
              <span v-if="g.checks" class="mot-chip mot-chip--check q-ml-sm"
                >{{ g.checks }} to check</span
              >
            </h2>
            <q-markup-table flat bordered dense class="mot-table">
              <tbody>
                <template v-for="sec in sections" :key="sec">
                  <tr
                    v-if="g.rows.some((r) => r.section === sec)"
                    class="mot-sec"
                  >
                    <td colspan="4">{{ secLabel(sec) }}</td>
                  </tr>
                  <tr
                    v-for="r in g.rows.filter((x) => x.section === sec)"
                    :key="r.key"
                  >
                    <td class="mot-item">{{ r.item }}</td>
                    <td class="mot-result">
                      <span
                        class="mot-chip"
                        :class="`mot-chip--${effective(r)}`"
                        >{{ statusLabel(r) }}</span
                      >
                    </td>
                    <td class="mot-detail">{{ r.detail }}</td>
                    <td class="mot-hand">
                      <div
                        v-if="r.section === 'Group Policy Check\'s'"
                        class="row items-center no-wrap q-gutter-x-xs"
                      >
                        <q-btn-toggle
                          :model-value="run.hand[r.key]?.answer ?? ''"
                          :options="handOptions"
                          dense
                          no-caps
                          unelevated
                          toggle-color="primary"
                          :aria-label="`${r.item}: what happened when you tried it`"
                          @update:model-value="(v) => setHand(r.key, v, null)"
                        />
                        <q-input
                          :model-value="run.hand[r.key]?.note ?? ''"
                          dense
                          borderless
                          placeholder="Note"
                          class="mot-note"
                          :aria-label="`${r.item}: note`"
                          debounce="700"
                          maxlength="300"
                          @update:model-value="
                            (v) => setHand(r.key, null, String(v ?? ''))
                          "
                        />
                      </div>
                      <q-input
                        v-else
                        :model-value="run.hand[r.key]?.note ?? ''"
                        dense
                        borderless
                        placeholder="Note"
                        class="mot-note"
                        :aria-label="`${r.item}: note`"
                        debounce="700"
                        maxlength="300"
                        @update:model-value="
                          (v) => setHand(r.key, null, String(v ?? ''))
                        "
                      />
                    </td>
                  </tr>
                </template>
              </tbody>
            </q-markup-table>
          </section>
        </template>
      </div>
    </template>
  </q-page>
</template>

<script setup lang="ts">
// Ensign-specific page: names no servers. The groups and servers come from the release service's settings.
import { computed, onMounted, ref } from "vue";

// the layout does not scroll: give the page the viewport's height so its body (col scroll) does
const pageHeight = (offset: number, height: number) => ({
  height: `${height - offset}px`,
});
import { fetchAgents } from "@/api/agents";
import { notifyError, notifySuccess } from "@/utils/notify";
import { runSupportScript } from "./supportScripts";
import { ReleasesError, when } from "./releasesApi";
import {
  DAYS,
  SCRIPT_MOT,
  boardCsv,
  groupRows,
  motApi,
  type HandAnswer,
  type MotConfig,
  type MotResult,
  type MotRun,
  type MotRunSummary,
  type MotSchedule,
  type Row,
} from "./motApi";

interface AgentRow {
  agent_id: string;
  hostname: string;
  plat: string;
}

const sections = ["Group Policy Check's", "Storage", "Other"] as const;
const handOptions = [
  { label: "Can't", value: "no" },
  { label: "Can", value: "yes" },
  { label: "N/A", value: "na" },
];

const fatal = ref("");
const config = ref<MotConfig | null>(null);
const runs = ref<MotRunSummary[]>([]);
const runId = ref<string | null>(null);
const run = ref<MotRun | null>(null);
const running = ref(false);
const doneCount = ref(0);
const totalServers = ref(0);
const agents = ref<AgentRow[]>([]);

const runOptions = computed(() => {
  const opts = runs.value.map((r) => ({
    value: r.id,
    label: `${when(r.at)} · ${r.by} · ${r.servers} servers${r.finishedAt ? "" : " (unfinished)"}`,
  }));
  // a run in progress is not in the list until it finishes
  if (run.value && !opts.some((o) => o.value === run.value!.id))
    opts.unshift({
      value: run.value.id,
      label: `${when(run.value.at)} · ${run.value.by} · running`,
    });
  return opts;
});

const schedule = ref<MotSchedule | null>(null);
const edit = ref({ enabled: true, day: 0, time: "06:00" });
const dayOptions = DAYS.map((label, value) => ({ label, value }));
const scheduleLabel = computed(() => {
  const s = schedule.value;
  if (!s) return "";
  if (!s.enabled) return "Not scheduled";
  const next = s.nextRun ? ` · next ${when(s.nextRun)}` : "";
  return `Weekly, ${DAYS[s.day].slice(0, 3)} ${s.time}${next}`;
});
function editFromSchedule() {
  if (schedule.value)
    edit.value = {
      enabled: schedule.value.enabled,
      day: schedule.value.day,
      time: schedule.value.time,
    };
}
async function saveSchedule() {
  try {
    schedule.value = await motApi.setSchedule({ ...edit.value });
    notifySuccess(
      schedule.value.enabled
        ? `MOT scheduled: every ${DAYS[schedule.value.day]} at ${schedule.value.time}`
        : "MOT schedule turned off",
    );
  } catch (e) {
    fail(e, "Could not save the schedule");
  }
}

const groups = computed(() => {
  if (!config.value || !run.value) return [];
  const list = [...config.value.groups].sort(
    (a, b) => Number(a.onBoard === false) - Number(b.onBoard === false),
  );
  return list.map((g) => {
    const rows = groupRows(g, run.value!.results, config.value!);
    const live = rows.map((r) => effective(r));
    return {
      group: g,
      rows,
      flags: live.filter((s) => s === "flag").length,
      checks: live.filter((s) => s === "check").length,
    };
  });
});

// a hand answer settles a check-by-hand row: "Can't" is OK, "Can" is a flag
function effective(r: Row): Row["status"] {
  const a = run.value?.hand[r.key]?.answer;
  if (
    r.section === "Group Policy Check's" &&
    (r.status === "check" || r.status === "none")
  ) {
    if (a === "no" || a === "na") return "ok";
    if (a === "yes") return "flag";
  }
  if (r.section === "Group Policy Check's" && a === "yes") return "flag";
  return r.status;
}
function statusLabel(r: Row): string {
  const s = effective(r);
  const a = run.value?.hand[r.key]?.answer;
  if (a === "yes") return "Can: fix";
  if (a === "no" && r.status !== "ok") return "Can't (by hand)";
  if (a === "na") return "N/A";
  return {
    ok: r.value || "OK",
    check: "Check by hand",
    flag: r.value ? `Fix · ${r.value}` : "Fix",
    none: "Not checked",
  }[s];
}
function secLabel(s: string) {
  return s === "Group Policy Check's" ? "Group policy" : s;
}

const counts = computed(() => {
  const c = { ok: 0, check: 0, flag: 0, none: 0 };
  for (const g of groups.value) {
    if (g.group.onBoard === false) continue;
    for (const r of g.rows) c[effective(r)]++;
  }
  return c;
});

function fail(e: unknown, what: string) {
  const msg =
    e instanceof ReleasesError || e instanceof Error ? e.message : String(e);
  notifyError(`${what}: ${msg}`);
}

async function loadRuns() {
  runs.value = (await motApi.runs()).items;
}
async function openRun(id: string | null) {
  if (!id) return;
  try {
    run.value = await motApi.run(id);
  } catch (e) {
    fail(e, "Could not open that MOT");
  }
}

onMounted(async () => {
  try {
    config.value = await motApi.config();
    await loadRuns();
    schedule.value = await motApi.schedule();
    if (runs.value.length) {
      runId.value = runs.value[0].id;
      await openRun(runId.value);
    }
  } catch (e) {
    fatal.value =
      e instanceof ReleasesError && e.status === 404
        ? "The MOT service is not set up on this server."
        : `Could not load the MOT: ${(e as Error).message}`;
    return;
  }
  try {
    agents.value = ((await fetchAgents()) ?? []) as AgentRow[];
  } catch (e) {
    fail(e, "Could not list servers");
  }
});

async function startMot() {
  if (!config.value) return;
  const hosts = [
    ...new Set(
      config.value.groups.flatMap((g) => g.servers.map((s) => s.host)),
    ),
  ];
  if (!hosts.length) {
    notifyError("The MOT settings list no servers.");
    return;
  }
  running.value = true;
  doneCount.value = 0;
  totalServers.value = hosts.length;
  try {
    const r = await motApi.start();
    run.value = r;
    runId.value = r.id;
    const byName = new Map(
      agents.value
        .filter((a) => a.plat === "windows")
        .map((a) => [a.hostname.toLowerCase(), a]),
    );
    const queue = [...hosts];
    const worker = async () => {
      for (let h = queue.shift(); h; h = queue.shift()) {
        const agent = byName.get(h.toLowerCase());
        let result: MotResult;
        if (!agent) result = { ok: false, error: "Not in Tactical." };
        else {
          try {
            const out = await runSupportScript<MotResult>(
              agent.agent_id,
              SCRIPT_MOT,
              {},
            );
            result = out.ok
              ? (out as MotResult)
              : { ok: false, error: out.error };
          } catch (e) {
            result = {
              ok: false,
              error: (e as Error).message || "The script did not run.",
            };
          }
        }
        try {
          await motApi.saveServer(r.id, h, result);
        } catch (e) {
          fail(e, `Could not save ${h}`);
        }
        run.value = {
          ...run.value!,
          results: { ...run.value!.results, [h]: result },
        };
        doneCount.value++;
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    run.value = await motApi.finish(r.id);
    await loadRuns();
    notifySuccess("MOT finished");
  } catch (e) {
    fail(e, "The MOT stopped");
  } finally {
    running.value = false;
  }
}

async function setHand(
  key: string,
  answer: HandAnswer | null,
  note: string | null,
) {
  if (!run.value) return;
  const cur = run.value.hand[key] ?? { answer: "" as HandAnswer, note: "" };
  const next = {
    answer: answer ?? cur.answer,
    note: note ?? cur.note,
  };
  try {
    const res = await motApi.saveHand(run.value.id, { [key]: next });
    run.value = { ...run.value, hand: res.hand };
  } catch (e) {
    fail(e, "Could not save");
  }
}

function downloadCsv() {
  if (!config.value || !run.value) return;
  const blob = new Blob([boardCsv(config.value, run.value)], {
    type: "text/csv;charset=utf-8",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `MOT ${run.value.at.slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
</script>

<style scoped lang="scss">
.mot-body {
  padding: 16px 24px 32px;
}
.mot-fatal {
  display: flex;
  align-items: center;
}
.mot-run-select {
  min-width: 22rem;
}
.mot-h2 {
  font-size: 1rem;
  font-weight: 600;
  margin: 0 0 8px;
  max-width: 1200px;
}
.mot-table {
  max-width: 1200px;
}
.mot-table td {
  vertical-align: middle;
}
.mot-sec td {
  font-weight: 600;
  font-size: 0.8rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  opacity: 0.7;
}
.mot-item {
  white-space: nowrap;
  width: 14rem;
}
.mot-result {
  white-space: nowrap;
  width: 11rem;
}
.mot-detail {
  white-space: normal;
  min-width: 18rem;
}
.mot-hand {
  width: 18rem;
}
.mot-schedule {
  width: 22rem;
}
.mot-schedule__time {
  width: 8rem;
}
.mot-note {
  min-width: 7rem;
}
.mot-h2 .mot-chip {
  flex: none;
  align-self: center;
  line-height: 1.4;
}
.mot-chip {
  font-size: 0.8rem;
  font-weight: 600;
  padding: 1px 8px;
  border-radius: 10px;
  border: 1px solid currentColor;
  white-space: nowrap;
}
.mot-chip--ok {
  color: var(--q-positive);
}
.mot-chip--check {
  color: var(--q-warning);
}
.mot-chip--flag {
  color: var(--q-negative);
}
.mot-chip--none {
  opacity: 0.65;
}
</style>

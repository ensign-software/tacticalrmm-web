<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide" :persistent="busy">
    <q-card class="new-company" style="width: 640px; max-width: 94vw">
      <q-bar>
        New company
        <q-space />
        <q-btn
          dense
          flat
          icon="close"
          aria-label="Close"
          :disable="busy"
          v-close-popup
        />
      </q-bar>

      <!-- running / finished -->
      <q-card-section v-if="phase !== 'form'" class="q-gutter-y-md">
        <div class="row items-center no-wrap">
          <q-spinner v-if="phase === 'running'" size="sm" class="q-mr-sm" />
          <q-icon
            v-else
            :name="phase === 'done' ? 'check_circle' : 'error'"
            :color="phase === 'done' ? 'positive' : 'negative'"
            size="sm"
            class="q-mr-sm"
          />
          <div class="text-subtitle1">{{ headline }}</div>
        </div>
        <ol class="new-company__steps">
          <li
            v-for="s in steps"
            :key="s.key"
            :class="`new-company__step--${s.state}`"
          >
            <q-icon :name="stepIcon(s.state)" size="16px" class="q-mr-xs" />
            {{ s.label }}
          </li>
        </ol>
        <div v-if="phase === 'running' && slow" class="text-caption">
          Copying the Ensign data takes a few minutes for big trades. You can
          close this window: the copy carries on and the company appears in New
          user when it is done.
        </div>
        <div v-if="error" class="text-negative">{{ error }}</div>
        <div v-if="phase === 'done'" class="new-company__facts">
          <div>
            <span>Company folder (Z:)</span><b class="fleet-mono">{{ z }}</b>
            <q-btn
              flat
              dense
              round
              size="sm"
              icon="content_copy"
              aria-label="Copy Z: path"
              @click="copy(z)"
            />
          </div>
          <div>
            <span>Group</span><b>{{ groupName }}</b>
          </div>
          <div v-for="m in miscRows" :key="m.trade">
            <span>{{ m.trade }} support number</span
            ><b>{{ supportNumber }} on {{ m.rows.join(", ") }}</b>
          </div>
        </div>
      </q-card-section>

      <!-- form -->
      <q-card-section v-else class="q-gutter-y-md">
        <q-select
          v-model="vdiKey"
          outlined
          dense
          emit-value
          map-options
          label="VDI"
          :options="vdiOptions"
        />
        <div v-if="loadingTemplates" class="text-grey">
          Reading this VDI's templates…
        </div>
        <div v-else-if="templateError" class="text-negative">
          {{ templateError }}
        </div>
        <template v-else-if="templates">
          <q-input
            v-model="companyName"
            outlined
            dense
            label="Company name"
            hint="As it should appear as the folder, share and group, e.g. Acme Mechanical Ltd"
            :rules="[companyRule]"
          />
          <div>
            <div class="text-weight-medium">Trades</div>
            <div class="row q-col-gutter-xs">
              <div
                v-for="t in tradeOptions"
                :key="t.name"
                class="col-6 col-sm-4"
              >
                <q-checkbox
                  v-model="trades"
                  dense
                  :val="t.name"
                  :label="
                    t.mb
                      ? `${tradeLabel(t.name)} (${t.mb} MB)`
                      : tradeLabel(t.name)
                  "
                  :disable="!!t.why"
                >
                  <q-tooltip v-if="t.why">{{ t.why }}</q-tooltip>
                </q-checkbox>
                <q-option-group
                  v-if="t.variants?.length && trades.includes(t.name)"
                  v-model="variants[t.name]"
                  class="q-ml-md"
                  type="radio"
                  dense
                  inline
                  :aria-label="`${tradeLabel(t.name)} data`"
                  :options="
                    t.variants.map((v) => ({
                      label: variantLabel(v),
                      value: v,
                    }))
                  "
                />
              </div>
            </div>
            <div class="text-caption text-grey q-mt-xs">
              {{ spaceText }}
            </div>
          </div>
          <q-input
            v-model="supportNumber"
            outlined
            dense
            label="Support number"
            hint="From sales (the contract)"
            inputmode="numeric"
            :rules="[(v) => !v || /^\d{1,10}$/.test(v) || 'Digits only']"
          />
          <div>
            <div class="text-weight-medium">
              Products the support number goes on
            </div>
            <div class="text-caption text-grey">
              Ticked for each trade: the trade and its PDF take-off. Add any
              extras they bought.
            </div>
            <div class="row q-col-gutter-xs q-mt-xs">
              <div
                v-for="p in visibleProducts"
                :key="p"
                class="col-12 col-sm-6"
              >
                <q-checkbox v-model="products" dense :val="p" :label="p" />
              </div>
            </div>
            <q-btn
              flat
              dense
              no-caps
              size="sm"
              :label="showAllProducts ? 'Fewer products' : 'All products'"
              @click="showAllProducts = !showAllProducts"
            />
          </div>
          <q-input
            v-model="stem"
            @update:model-value="stemTouched = true"
            outlined
            dense
            label="Usernames start with"
            :hint="
              stem
                ? `First user: ${stem}1`
                : 'e.g. AcmeMech: users AcmeMech1, AcmeMech2'
            "
            :rules="[
              (v) =>
                !v ||
                /^[A-Za-z0-9][A-Za-z0-9&._-]{0,17}$/.test(v) ||
                'Letters and digits, 18 at most',
            ]"
          />
        </template>
      </q-card-section>

      <q-card-actions align="right">
        <template v-if="phase === 'form'">
          <q-btn flat no-caps label="Cancel" v-close-popup />
          <q-btn
            no-caps
            color="primary"
            label="Create company"
            :disable="!canCreate"
            @click="create"
          />
        </template>
        <template v-else-if="phase === 'failed'">
          <q-btn
            flat
            no-caps
            label="Back to the form"
            @click="phase = 'form'"
          />
          <q-btn no-caps color="primary" label="Try again" @click="create" />
        </template>
        <template v-else-if="phase === 'done'">
          <q-btn flat no-caps label="Done" v-close-popup />
          <q-btn
            no-caps
            color="primary"
            label="Add the first user"
            @click="addUsers"
          />
        </template>
        <template v-else>
          <q-btn flat no-caps label="Close" v-close-popup />
        </template>
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { copyToClipboard, useDialogPluginComponent, useQuasar } from "quasar";
import { fetchAgents } from "@/api/agents";
import { notifySuccess } from "@/utils/notify";
import { loadVdis, type Vdi } from "./vdis";
import {
  runSupportScript,
  SCRIPT_COMPANY_FOLDER,
  SCRIPT_COMPANY_GROUP,
  SCRIPT_COMPANY_STATUS,
  SCRIPT_LIST,
} from "./supportScripts";
import NewUserDialog from "./NewUserDialog.vue";

defineEmits([...useDialogPluginComponent.emits]);
const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent();
const $q = useQuasar();

// The product rows of Ensign's misc.sdf (Counter.SystemName), in the order Ensign lists them.
const PRODUCTS = [
  "Mechanical",
  "Ductwork",
  "Koolduct",
  "Insulation",
  "Electrical",
  "Mechanical QS",
  "Ductwork QS",
  "Koolduct QS",
  "Insulation QS",
  "Electrical QS",
  "Ductwork Drawing",
  "Ductwork Take-Off",
  "Insulation Take-Off",
  "Mechanical Take-Off",
  "Electrical Take-Off",
  "Plastic",
  "Plastic QS",
  "Ductwork Take-Off (PDF)",
  "Insulation Take-Off (PDF)",
  "Mechanical Take-Off (PDF)",
  "Electrical Take-Off (PDF)",
  "AC",
  "AC QS",
  "AC Take-Off (PDF)",
  "AutoUpdater",
  "AC Take-Off",
  "LT Take-Off (PDF)",
  "RapidCount (Standalone)",
  "RapidReview (Standalone)",
  "RapidBid MEP AUS Estimating",
  "RapidBid MEP AUS Take-off (PDF)",
  "RapidBid MEP AUS QS",
  "RapidBid MEP AUS Take-off",
];
// shown before "All products": the trades and the usual extras
const COMMON = PRODUCTS.filter(
  (p) =>
    !p.startsWith("RapidBid") &&
    !p.includes("Standalone") &&
    p !== "AutoUpdater",
);

// the products a trade folder normally carries the support number on
function productsFor(trade: string, variant?: string): string[] {
  const qs = trade.match(/^(.*)QS$/);
  // EES (Estimating) takes its products from the Data_Elec / Data_Mech choice
  const base =
    trade === "Estimating"
      ? variant === "Data_Elec"
        ? "Electrical"
        : variant === "Data_Mech"
          ? "Mechanical"
          : ""
      : trade;
  const wanted = qs
    ? [`${qs[1]} QS`]
    : base
      ? [base, `${base} Take-Off (PDF)`]
      : [];
  return wanted.filter((p) => PRODUCTS.includes(p));
}
// how a template folder or a Data_* variant is shown
function tradeLabel(name: string) {
  return name === "Estimating" ? "Estimating (EES)" : name;
}
function variantLabel(v: string) {
  const short = v.replace(/^Data_/, "");
  return (
    { Elec: "Electrical", Mech: "Mechanical", BO: "BO", Manu: "Manu" }[short] ??
    short
  );
}

interface Templates {
  home: string;
  org: boolean;
  ensign: boolean;
  sqlce: boolean;
  freeGB: number;
  trades: { name: string; misc: boolean; mb: number; variants?: string[] }[];
  error?: string;
}

const agentIds = ref<Record<string, string>>({});
const VDIS = ref<Vdi[]>([]);
onMounted(async () => {
  VDIS.value = await loadVdis();
  const list = ((await fetchAgents({ detail: false })) ?? []) as {
    hostname: string;
    agent_id: string;
  }[];
  agentIds.value = Object.fromEntries(
    list.map((a) => [a.hostname.toLowerCase(), a.agent_id]),
  );
});
function agentId(hostname: string): string | undefined {
  return agentIds.value[hostname.toLowerCase()];
}
const vdiOptions = computed(() =>
  VDIS.value
    .filter((v) => agentId(v.dc) && agentId(v.folderHost))
    .map((v) => ({ label: v.label, value: v.key })),
);
const vdiKey = ref<string | null>(null);
const vdi = computed(
  () => VDIS.value.find((v) => v.key === vdiKey.value) ?? null,
);

const templates = ref<Templates | null>(null);
const existing = ref<string[]>([]);
const netbios = ref("");
const loadingTemplates = ref(false);
const templateError = ref("");

watch(vdi, async (v) => {
  templates.value = null;
  templateError.value = "";
  trades.value = [];
  if (!v) return;
  const id = agentId(v.folderHost);
  if (!id) return;
  loadingTemplates.value = true;
  try {
    const r = await runSupportScript<{
      companies: { name: string }[];
      netbios: string;
      templates: Templates | null;
    }>(id, SCRIPT_LIST, {
      zBase: v.zBase,
      shareRoots: v.shareRoots ?? [],
      withTemplates: true,
    });
    if (!r.ok) {
      templateError.value = `Could not read this VDI: ${r.error}`;
      return;
    }
    const t = r.templates;
    if (!t || t.error) templateError.value = t?.error ?? "No template details";
    else if (!t.org || !t.ensign)
      templateError.value =
        "This VDI has no _ORG TEMPLATE and _Ensign Template, so new companies are set up by hand here.";
    else if (!t.sqlce)
      templateError.value =
        "SQL Server Compact is not on this VDI's file server yet (needed to write the support number).";
    else {
      templates.value = t;
      existing.value = r.companies.map((c) => c.name.toLowerCase());
      netbios.value = r.netbios;
    }
  } catch (e) {
    templateError.value = String(e);
  } finally {
    loadingTemplates.value = false;
  }
});

const tradeOptions = computed(() =>
  (templates.value?.trades ?? [])
    .filter((t) => t.name !== "Icons")
    .map((t) => ({
      ...t,
      why:
        !t.misc && !/QS$/.test(t.name)
          ? `The ${t.name} template has no misc.sdf, so the support number has nowhere to go: set ${t.name} up by hand for now.`
          : "",
    })),
);

const companyName = ref("");
const BAD_CHARS = /[\\/:*?"<>|[\]=;,+@#%]/;
function companyRule(v: string) {
  if (!v) return true;
  if (v.trim() !== v) return "No spaces at either end";
  if (v.length > 60) return "60 characters at most";
  if (BAD_CHARS.test(v) || /^[_.]/.test(v) || /\.$/.test(v))
    return 'Not allowed: \\ / : * ? " < > | [ ] = ; , + @ # %, or a leading _ or .';
  if (existing.value.includes(v.toLowerCase()))
    return "That company already exists on this VDI";
  return true;
}

const trades = ref<string[]>([]);
// trade -> the Data_* folder copied in as Data (Estimating, Ductwork)
const variants = ref<Record<string, string>>({});
const products = ref<string[]>([]);
const showAllProducts = ref(false);
const visibleProducts = computed(() => {
  const base = showAllProducts.value ? PRODUCTS : COMMON;
  // always show anything already ticked
  return PRODUCTS.filter((p) => base.includes(p) || products.value.includes(p));
});
// ticking a trade ticks its usual products; unticking removes those again
watch(trades, (now, before) => {
  const added = now.filter((t) => !(before ?? []).includes(t));
  const removed = (before ?? []).filter((t) => !now.includes(t));
  let next = [...products.value];
  for (const t of removed) {
    next = next.filter((p) => !productsFor(t, variants.value[t]).includes(p));
    delete variants.value[t];
  }
  for (const t of added)
    for (const p of productsFor(t, variants.value[t]))
      if (!next.includes(p)) next.push(p);
  products.value = next;
});
// choosing EES Electrical or Mechanical swaps the products it ticked
// (watch a copy: with a deep watch on the object itself, "before" and "now" are the same object)
watch(
  () => ({ ...variants.value }),
  (now: Record<string, string>, before: Record<string, string>) => {
    let next = [...products.value];
    for (const t of Object.keys(before))
      if (before[t] !== now[t])
        next = next.filter((p) => !productsFor(t, before[t]).includes(p));
    for (const t of Object.keys(now))
      if (before[t] !== now[t])
        for (const p of productsFor(t, now[t]))
          if (!next.includes(p)) next.push(p);
    products.value = next;
  },
);

const spaceText = computed(() => {
  const t = templates.value;
  if (!t) return "";
  const mb = t.trades
    .filter((x) => trades.value.includes(x.name))
    .reduce((n, x) => n + x.mb, 0);
  return `This copies about ${(mb / 1024).toFixed(1)} GB; ${t.freeGB} GB is free on ${t.home.slice(0, 2)}.`;
});

const supportNumber = ref("");
const stem = ref("");
// follows the company name until support types their own
const stemTouched = ref(false);
function autoStem(name: string) {
  const first = (name.split(/\s+/)[0] ?? "").replace(/[^A-Za-z0-9]/g, "");
  return first.slice(0, 18);
}
watch(companyName, (n) => {
  if (!stemTouched.value) stem.value = autoStem(n);
});

const canCreate = computed(
  () =>
    !!vdi.value &&
    !!templates.value &&
    !!companyName.value &&
    companyRule(companyName.value) === true &&
    trades.value.length > 0 &&
    tradeOptions.value
      .filter((t) => trades.value.includes(t.name))
      .every(
        (t) => !t.why && (!t.variants?.length || !!variants.value[t.name]),
      ) &&
    /^\d{1,10}$/.test(supportNumber.value) &&
    products.value.length > 0 &&
    /^[A-Za-z0-9][A-Za-z0-9&._-]{0,17}$/.test(stem.value),
);

// ---- running ----------------------------------------------------------
type StepState = "todo" | "doing" | "done" | "failed";
const phase = ref<"form" | "running" | "done" | "failed">("form");
const busy = computed(() => phase.value === "running");
const error = ref("");
const groupName = ref("");
const z = ref("");
const miscRows = ref<{ trade: string; rows: string[] }[]>([]);
const slow = ref(false);
const groupMade = ref(false);
const jobId = ref("");
const jobDone = ref<string[]>([]);
const jobStep = ref("");

const steps = computed(() => {
  const order = [
    { key: "group", label: "Company group" },
    { key: "folder", label: "Company folder, locked to the group" },
    { key: "skeleton", label: "Folder skeleton" },
    ...trades.value.map((t) => ({
      key: `trade:${t}`,
      label: `${tradeLabel(t)}${variants.value[t] ? ` (${variantLabel(variants.value[t])})` : ""} data`,
    })),
    { key: "support number", label: "Support number" },
  ];
  // one share per company where the VDI's Z: base is just a server
  if (vdi.value && !vdi.value.zBase.replace(/^\\\\/, "").includes("\\"))
    order.push({ key: "share", label: "Share" });
  const finished = new Set([
    ...(groupMade.value ? ["group"] : []),
    ...jobDone.value,
  ]);
  let current = false;
  return order.map((o) => {
    let state: StepState = "todo";
    if (phase.value === "done" || finished.has(o.key)) state = "done";
    else if (!current && phase.value !== "form") {
      state = phase.value === "failed" ? "failed" : "doing";
      current = true;
    }
    return { ...o, state };
  });
});
function stepIcon(s: StepState) {
  return s === "done"
    ? "check"
    : s === "doing"
      ? "more_horiz"
      : s === "failed"
        ? "close"
        : "radio_button_unchecked";
}
const headline = computed(() =>
  phase.value === "running"
    ? jobStep.value || "Creating the company…"
    : phase.value === "done"
      ? `${companyName.value} is ready`
      : "The company was not created",
);

let poll: ReturnType<typeof setTimeout> | undefined;
onBeforeUnmount(() => clearTimeout(poll));

interface JobState {
  state: "running" | "done" | "failed";
  step: string;
  id: string;
  z: string;
  done: string[] | null;
  misc: { trade: string; rows: string[] }[] | null;
  error: string | null;
}

function applyJob(r: JobState) {
  jobId.value = r.id ?? jobId.value;
  jobDone.value = r.done ?? [];
  jobStep.value = r.step ?? "";
  if (r.z) z.value = r.z;
  if (r.state === "done") {
    miscRows.value = r.misc ?? [];
    phase.value = "done";
    notifySuccess(`${companyName.value} created`);
  } else if (r.state === "failed") {
    error.value = r.error ?? "The copy stopped";
    phase.value = "failed";
  }
}

async function create() {
  const v = vdi.value;
  if (!v) return;
  const dcId = agentId(v.dc);
  const hostId = agentId(v.folderHost);
  if (!dcId || !hostId) return;
  phase.value = "running";
  error.value = "";
  jobId.value = "";
  jobDone.value = [];
  jobStep.value = "Creating the company group…";
  slow.value = false;
  try {
    const g = await runSupportScript<{ group: string; netbios: string }>(
      dcId,
      SCRIPT_COMPANY_GROUP,
      // a retry reuses the group the first attempt made, as long as it is still empty
      { company: companyName.value, allowExisting: groupMade.value },
    );
    if (!g.ok) {
      error.value = g.error;
      phase.value = "failed";
      return;
    }
    groupMade.value = true;
    groupName.value = g.group;
    jobStep.value = "Copying the templates…";
    const slowTimer = setTimeout(() => (slow.value = true), 20000);
    const r = await runSupportScript<JobState>(hostId, SCRIPT_COMPANY_FOLDER, {
      zBase: v.zBase,
      shareRoots: v.shareRoots ?? [],
      company: companyName.value,
      group: g.group,
      netbios: g.netbios || netbios.value,
      trades: trades.value,
      variants: { ...variants.value },
      products: products.value,
      supportNumber: supportNumber.value,
    });
    clearTimeout(slowTimer);
    if (!r.ok && !r.id) {
      error.value = r.error;
      phase.value = "failed";
      return;
    }
    applyJob(r as JobState);
    if (phase.value === "running") {
      slow.value = true;
      schedulePoll(hostId);
    }
  } catch (e) {
    error.value = String(e);
    phase.value = "failed";
  }
}

function schedulePoll(hostId: string) {
  poll = setTimeout(async () => {
    try {
      const r = await runSupportScript<JobState>(
        hostId,
        SCRIPT_COMPANY_STATUS,
        { id: jobId.value },
      );
      if (!r.ok && !("state" in r)) {
        error.value = r.error;
        phase.value = "failed";
        return;
      }
      applyJob(r as JobState);
    } catch {
      // a missed check is not a failure: try again
    }
    if (phase.value === "running") schedulePoll(hostId);
  }, 15000);
}

function copy(text: string) {
  copyToClipboard(text).then(() => notifySuccess("Copied"));
}

function addUsers() {
  const v = vdi.value;
  onDialogOK();
  $q.dialog({
    component: NewUserDialog,
    componentProps: {
      initialVdi: v?.key,
      initialCompany: companyName.value,
      initialUsername: `${stem.value}1`,
    },
  });
}
</script>

<style scoped>
.new-company__steps {
  list-style: none;
  margin: 0;
  padding: 0;
}
.new-company__steps li {
  display: flex;
  align-items: center;
  padding: 2px 0;
}
.new-company__step--todo {
  color: var(--fleet-muted, #888);
}
.new-company__step--failed {
  color: var(--fleet-negative, #d33);
}
.new-company__facts > div {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 4px 0;
}
.new-company__facts span {
  width: 170px;
  flex: none;
  color: var(--fleet-muted, #888);
}
.new-company__facts b {
  font-weight: 500;
  overflow-wrap: anywhere;
}
</style>

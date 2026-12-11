<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide" :persistent="busy">
    <q-card class="new-user" style="width: 560px; max-width: 94vw">
      <q-bar>
        New customer user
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

      <!-- result -->
      <q-card-section v-if="result" class="q-gutter-y-md">
        <div class="row items-center no-wrap">
          <q-icon
            :name="result.granted ? 'check_circle' : 'warning'"
            :color="result.granted ? 'positive' : 'warning'"
            size="sm"
            class="q-mr-sm"
          />
          <div class="text-subtitle1">
            {{
              result.granted
                ? `${result.username} is ready`
                : `${result.username} was created, but folder access failed`
            }}
          </div>
        </div>
        <div v-if="result.pending" class="text-caption">
          Access is on the company folder. Windows is still applying it to the
          files inside (large folders take a few minutes); there is nothing to
          do.
        </div>
        <div v-if="!result.granted" class="text-negative">
          {{ result.grantError }}
          <div class="q-mt-sm">
            <q-btn
              outline
              no-caps
              label="Try folder access again"
              :loading="busy"
              @click="grant"
            />
          </div>
        </div>
        <div class="new-user__facts">
          <div>
            <span>Account</span><b class="fleet-mono">{{ result.upn }}</b>
          </div>
          <div>
            <span>{{
              result.zSet ? "Z: (maps at every sign-in)" : "Company folder (Z:)"
            }}</span
            ><b class="fleet-mono">{{ result.z }}</b>
            <q-btn
              flat
              dense
              round
              size="sm"
              icon="content_copy"
              aria-label="Copy Z: path"
              @click="copy(result.z)"
            />
          </div>
          <div>
            <span>Password</span
            ><b>as entered{{ generated ? " (generated: copy it now)" : "" }}</b>
            <q-btn
              v-if="generated"
              flat
              dense
              round
              size="sm"
              icon="content_copy"
              aria-label="Copy password"
              @click="copy(password)"
            />
          </div>
        </div>
        <div>
          <div class="text-weight-medium q-mb-xs">
            Still by hand, signed in as the user
          </div>
          <ul class="new-user__todo">
            <li v-if="!result.zSet">Map Z: to the company folder above</li>
            <li>Lockdown, wallpaper and PDF viewer, as now</li>
          </ul>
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
          :disable="busy"
        />
        <q-select
          v-model="companyName"
          outlined
          dense
          emit-value
          map-options
          use-input
          fill-input
          hide-selected
          input-debounce="0"
          label="Company"
          :options="companyOptions"
          :loading="loadingCompanies"
          :disable="!vdi || busy || !!listError"
          @filter="filterCompanies"
          ref="companyRef"
          @focus="selectAll"
          @click="selectAll"
          @popup-show="selectAll"
          :hint="companyHint"
        >
          <template #option="scope">
            <q-item v-bind="scope.itemProps">
              <q-item-section>{{ scope.opt.label }}</q-item-section>
              <q-item-section side>{{ scope.opt.count }}</q-item-section>
            </q-item>
          </template>
          <template #no-option>
            <q-item
              ><q-item-section class="text-grey"
                >No match</q-item-section
              ></q-item
            >
          </template>
        </q-select>
        <div v-if="listError" class="text-negative">{{ listError }}</div>
        <q-input
          v-model="username"
          outlined
          dense
          label="Username"
          :disable="!company || busy"
          :hint="usernameHint"
          :rules="[
            (v) =>
              !v ||
              USERNAME.test(v) ||
              'Letters, digits, & . _ - only; 20 at most',
          ]"
        />
        <q-input
          v-model="password"
          outlined
          dense
          stack-label
          label="Password"
          :type="showPassword ? 'text' : 'password'"
          :disable="!company || busy"
          autocomplete="new-password"
          hint="At least 7 characters. Domains with complexity rules need upper and lower case and a digit."
          @update:model-value="generated = false"
        >
          <template #append>
            <q-btn
              flat
              dense
              round
              size="sm"
              :icon="showPassword ? 'visibility_off' : 'visibility'"
              :aria-label="showPassword ? 'Hide password' : 'Show password'"
              @click="showPassword = !showPassword"
            />
            <q-btn
              flat
              dense
              no-caps
              size="sm"
              label="Generate"
              @click="generatePassword"
            />
          </template>
        </q-input>
        <div v-if="error" class="text-negative">{{ error }}</div>
        <div class="text-caption text-grey">
          New company? Set its OrgShare up as now for the moment; this form adds
          people to existing companies.
        </div>
      </q-card-section>

      <q-card-actions align="right">
        <template v-if="result">
          <q-btn flat no-caps label="Add another" @click="reset" />
          <q-btn no-caps color="primary" label="Done" v-close-popup />
        </template>
        <template v-else>
          <span v-if="busy" class="text-grey q-mr-md">{{ step }}</span>
          <q-btn flat no-caps label="Cancel" :disable="busy" v-close-popup />
          <q-btn
            no-caps
            color="primary"
            :label="username ? `Create ${username}` : 'Create'"
            :disable="!canCreate"
            :loading="busy"
            @click="create"
          />
        </template>
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { copyToClipboard, useDialogPluginComponent } from "quasar";
import { fetchAgents } from "@/api/agents";
import { notifySuccess } from "@/utils/notify";
import { loadVdis, type Vdi } from "./vdis";
import {
  runSupportScript,
  SCRIPT_CREATE,
  SCRIPT_GRANT,
  SCRIPT_LIST,
} from "./supportScripts";

defineEmits([...useDialogPluginComponent.emits]);
// optional: open on a VDI and company (from the New company form), with a first username
const props = defineProps<{
  initialVdi?: string;
  initialCompany?: string;
  initialUsername?: string;
}>();
const { dialogRef, onDialogHide } = useDialogPluginComponent();

const USERNAME = /^[A-Za-z0-9][A-Za-z0-9&._-]{0,19}$/;

interface Company {
  name: string;
  group?: string;
  // the company's domain group on its folder: new users get it as their primary group
  adGroup?: string | null;
  z: string;
  accounts: string[] | null;
  stem: string;
  next: string | null;
}

// Tactical hostname -> agent id
const agentIds = ref<Record<string, string>>({});
onMounted(async () => {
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

// only VDIs whose servers are in this Tactical
const VDIS = ref<Vdi[]>([]);
onMounted(async () => {
  VDIS.value = await loadVdis();
});
const vdiOptions = computed(() =>
  VDIS.value
    .filter((v) => agentId(v.dc) && agentId(v.folderHost))
    .map((v) => ({
      label: v.label,
      value: v.key,
    })),
);
const vdiKey = ref<string | null>(null);
const vdi = computed(
  () => VDIS.value.find((v) => v.key === vdiKey.value) ?? null,
);
// preselect the VDI once its servers are known
watch(vdiOptions, (opts) => {
  if (
    props.initialVdi &&
    !vdiKey.value &&
    opts.some((o) => o.value === props.initialVdi)
  )
    vdiKey.value = props.initialVdi;
});

const companies = ref<Company[]>([]);
const loadingCompanies = ref(false);
const listError = ref("");
const companyName = ref<string | null>(null);
const company = computed(
  () => companies.value.find((c) => c.name === companyName.value) ?? null,
);
const companyFilter = ref("");

watch(vdi, async (v) => {
  companies.value = [];
  companyName.value = null;
  listError.value = "";
  if (!v) return;
  const id = agentId(v.folderHost);
  if (!id) return;
  loadingCompanies.value = true;
  try {
    const r = await runSupportScript<{ companies: Company[] }>(
      id,
      SCRIPT_LIST,
      { zBase: v.zBase, shareRoots: v.shareRoots ?? [] },
    );
    if (r.ok) {
      companies.value = r.companies;
      if (props.initialCompany && v.key === props.initialVdi)
        companyName.value =
          r.companies.find((c) => c.name === props.initialCompany)?.name ??
          null;
    } else listError.value = `Could not list companies: ${r.error}`;
  } catch (e) {
    listError.value = `Could not list companies: ${String(e)}`;
  } finally {
    loadingCompanies.value = false;
  }
});

const multipleGroups = computed(
  () => new Set(companies.value.map((c) => c.group ?? "")).size > 1,
);
const companyOptions = computed(() => {
  const q = companyFilter.value.toLowerCase();
  return companies.value
    .filter((c) => !q || c.name.toLowerCase().includes(q))
    .map((c) => ({
      label:
        multipleGroups.value && c.group ? `${c.name} (${c.group})` : c.name,
      value: c.name,
      count: c.accounts?.length ? `${c.accounts.length} users` : "",
    }));
});
// typing after a click replaces the company, rather than landing mid-name (Safari)
const companyRef = ref<{ $el: HTMLElement } | null>(null);
function selectAll() {
  // after the select has finished its own focus and caret handling (Chrome resets a selection made sooner)
  setTimeout(() => {
    const input = companyRef.value?.$el.querySelector("input");
    if (input) input.select();
  }, 50);
}
function filterCompanies(val: string, update: (fn: () => void) => void) {
  update(() => {
    companyFilter.value = val;
  });
}
const companyHint = computed(() => {
  if (loadingCompanies.value) return "Reading the company folders…";
  const c = company.value;
  if (!c) return vdi.value ? `${companies.value.length} companies` : "";
  const who = c.accounts?.length
    ? `Existing: ${c.accounts.join(", ")}`
    : "No named accounts on this folder";
  return c.adGroup ? `${who} · group ${c.adGroup}` : who;
});

const username = ref("");
watch(company, (c) => {
  username.value =
    c?.next ??
    (c && c.name === props.initialCompany ? (props.initialUsername ?? "") : "");
});
const usernameHint = computed(() =>
  company.value && !company.value.next
    ? "No pattern to follow here: type it as the company's other accounts are named, e.g. Company + number"
    : "",
);

const password = ref("");
const showPassword = ref(false);
const generated = ref(false);
function generatePassword() {
  // no look-alike characters (0/O, 1/l/I); always upper, lower and a digit
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnpqrstuvwxyz";
  const digits = "23456789";
  const all = upper + lower + digits;
  const pick = (set: string) =>
    set[crypto.getRandomValues(new Uint32Array(1))[0] % set.length];
  const chars = [pick(upper), pick(lower), pick(digits)];
  while (chars.length < 14) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  password.value = chars.join("");
  generated.value = true;
  showPassword.value = true;
}

const busy = ref(false);
const step = ref("");
const error = ref("");
const canCreate = computed(
  () =>
    !!vdi.value &&
    !!company.value &&
    USERNAME.test(username.value) &&
    password.value.length >= 7 &&
    !busy.value,
);

interface Result {
  username: string;
  upn: string;
  netbios: string;
  z: string;
  // Z: set as the account's home drive, so Windows maps it at sign-in
  zSet: boolean;
  granted: boolean;
  grantError: string;
  // access added on the folder, still being applied to the files inside
  pending: boolean;
}
const result = ref<Result | null>(null);

async function create() {
  const v = vdi.value;
  const c = company.value;
  if (!v || !c) return;
  const dcId = agentId(v.dc);
  if (!dcId) return;
  busy.value = true;
  error.value = "";
  step.value = "Creating the account…";
  try {
    const r = await runSupportScript<{
      username: string;
      upn: string;
      netbios: string;
      homeDirectory?: string | null;
    }>(dcId, SCRIPT_CREATE, {
      username: username.value,
      password: password.value,
      group: c.adGroup ?? null,
      // Ryan's idea: Z: as the home drive, so nobody signs in as the user to map it
      homeDirectory: c.z || null,
    });
    if (!r.ok) {
      error.value = r.error;
      return;
    }
    result.value = {
      username: r.username,
      upn: r.upn,
      netbios: r.netbios,
      z: c.z,
      zSet: !!r.homeDirectory,
      granted: false,
      grantError: "",
      pending: false,
    };
    // the company group already has the folder; otherwise give the account the folder itself
    if (c.adGroup) result.value.granted = true;
    else await grant();
  } catch (e) {
    error.value = String(e);
  } finally {
    busy.value = false;
    step.value = "";
  }
}

async function grant() {
  const v = vdi.value;
  const c = company.value;
  const res = result.value;
  if (!v || !c || !res) return;
  const id = agentId(v.folderHost);
  if (!id) return;
  busy.value = true;
  step.value = "Giving access to the company folder…";
  try {
    const g = await runSupportScript<{ z: string; pending: boolean }>(
      id,
      SCRIPT_GRANT,
      {
        zBase: v.zBase,
        shareRoots: v.shareRoots ?? [],
        company: c.name,
        username: res.username,
        netbios: res.netbios,
      },
    );
    res.granted = g.ok;
    res.grantError = g.ok ? "" : g.error;
    res.pending = g.ok && g.pending;
    if (g.ok) notifySuccess(`${res.username} created`);
  } catch (e) {
    res.granted = false;
    res.grantError = String(e);
  } finally {
    busy.value = false;
    step.value = "";
  }
}

function copy(text: string) {
  copyToClipboard(text).then(() => notifySuccess("Copied"));
}

function reset() {
  result.value = null;
  password.value = "";
  generated.value = false;
  showPassword.value = false;
  error.value = "";
  // a new person at the same company gets the next number
  const c = company.value;
  if (c) {
    c.accounts = [...(c.accounts ?? []), username.value];
    const m = username.value.match(/^(.*?)(\d+)$/);
    username.value = m ? `${m[1]}${Number(m[2]) + 1}` : "";
    c.next = username.value || null;
  }
}
</script>

<style scoped>
.new-user__facts > div {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 4px 0;
}
.new-user__facts span {
  width: 150px;
  flex: none;
  color: var(--fleet-muted, #888);
}
.new-user__facts b {
  font-weight: 500;
  overflow-wrap: anywhere;
}
.new-user__todo {
  margin: 0;
  padding-left: 20px;
}
</style>

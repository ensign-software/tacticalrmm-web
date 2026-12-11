<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide" :persistent="busy">
    <q-card class="user-access" style="width: 560px; max-width: 94vw">
      <q-bar>
        Customer user access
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

      <q-card-section class="q-gutter-y-md">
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

        <!-- who is promoted on this VDI right now -->
        <div v-if="vdi" class="user-access__box">
          <div class="row items-center">
            <span class="text-weight-medium">Promoted here now</span>
            <q-space />
            <q-btn
              flat
              dense
              no-caps
              size="sm"
              label="Refresh"
              :loading="listing"
              @click="loadList"
            />
          </div>
          <div v-if="listError" class="text-negative q-mt-xs">
            {{ listError }}
          </div>
          <div
            v-else-if="list && !list.promoted.length"
            class="text-caption q-mt-xs"
          >
            Nobody. Accounts promoted with this form show here until they drop
            back.
          </div>
          <div
            v-for="p in list?.promoted ?? []"
            :key="p.username"
            class="row items-center no-wrap q-mt-xs"
          >
            <a
              href="#"
              class="fleet-mono user-access__link"
              @click.prevent="lookUp(p.username)"
              >{{ p.username }}</a
            >
            <span class="text-caption q-ml-sm"
              >until {{ clock(p.until) }}, by {{ p.by }}</span
            >
          </div>
          <div v-if="otherAdmins.length" class="text-caption q-mt-sm">
            Also Domain Admins (not promoted here):
            <template v-for="(n, i) in otherAdmins" :key="n"
              ><a
                href="#"
                class="fleet-mono user-access__link"
                @click.prevent="lookUp(n)"
                >{{ n }}</a
              ><span v-if="i < otherAdmins.length - 1">, </span></template
            >
          </div>
        </div>

        <div class="row no-wrap items-start q-gutter-x-sm">
          <q-input
            v-model="username"
            class="col"
            outlined
            dense
            label="Customer username"
            :disable="!vdi || busy"
            :rules="[(v) => !v || NAME.test(v) || 'Letters, digits, & . _ -']"
            lazy-rules
            @keyup.enter="lookUp()"
          />
          <q-btn
            outline
            no-caps
            label="Look up"
            style="height: 40px"
            :disable="!vdi || busy || !NAME.test(username)"
            :loading="looking"
            @click="lookUp()"
          />
        </div>

        <div v-if="lookError" class="text-negative">{{ lookError }}</div>

        <!-- the account -->
        <div v-if="account && account.exists" class="user-access__box">
          <div class="row items-center no-wrap">
            <span class="fleet-mono text-weight-bold">{{
              account.username
            }}</span>
            <span class="q-ml-sm text-caption ellipsis">{{
              account.name || account.upn
            }}</span>
            <q-space />
            <span
              class="user-access__state"
              :class="{ 'user-access__state--admin': account.domainAdmin }"
              >{{ account.domainAdmin ? "Domain Admin" : "Domain User" }}</span
            >
          </div>
          <div class="user-access__facts q-mt-sm">
            <div>
              <span>Primary group</span><b>{{ account.primaryGroup }}</b>
            </div>
            <div v-if="account.promotedHere">
              <span>Drops back</span
              ><b>at {{ clock(account.until) }} (set by {{ account.by }})</b>
            </div>
            <div v-if="!account.enabled">
              <span>Account</span><b class="text-negative">disabled</b>
            </div>
            <div v-if="leftovers && !account.domainAdmin">
              <span>Old admin leftovers</span
              ><b>yes (cleared when it is next demoted)</b>
            </div>
          </div>

          <!-- staff / service accounts are not changed here -->
          <div v-if="isStaff" class="text-caption q-mt-md">
            This account is in {{ staffGroups.join(", ") }}, so it is a staff or
            service account. It is not changed here.
          </div>
          <template v-else-if="account.enabled && !account.builtIn">
            <div
              v-if="!account.domainAdmin || account.promotedHere"
              class="row no-wrap items-center q-gutter-x-sm q-mt-md"
            >
              <q-btn-toggle
                v-model="minutes"
                dense
                no-caps
                unelevated
                toggle-color="primary"
                :options="durations"
                aria-label="For how long"
              />
              <q-space />
              <q-btn
                unelevated
                no-caps
                class="fleet-btn-primary"
                :label="
                  account.promotedHere ? 'Extend from now' : 'Make Domain Admin'
                "
                :loading="acting === 'promote'"
                :disable="busy"
                @click="promote"
              />
            </div>
            <div v-if="account.domainAdmin" class="row q-mt-sm">
              <q-space />
              <q-btn
                outline
                no-caps
                class="fleet-btn"
                label="Demote now"
                :loading="acting === 'demote'"
                :disable="busy"
                @click="demote"
              />
            </div>
          </template>
          <div class="text-caption q-mt-md">
            Admin rights start at the account's next sign-in, and a session
            already open keeps them until it signs out, even after the account
            is demoted. Sign the user out when you've finished.
          </div>
        </div>
        <div v-else-if="account && !account.exists" class="text-caption">
          There is no account called {{ account.username }} on this VDI.
        </div>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import { fetchAgents } from "@/api/agents";
import { useAuthStore } from "@/stores/auth";
import { notifySuccess } from "@/utils/notify";
import { loadVdis, type Vdi } from "./vdis";
import { runSupportScript, SCRIPT_USER_ACCESS } from "./supportScripts";

defineEmits([...useDialogPluginComponent.emits]);
const { dialogRef, onDialogHide } = useDialogPluginComponent();
const $q = useQuasar();
const auth = useAuthStore();

const NAME = /^[A-Za-z0-9][A-Za-z0-9&._-]{0,19}$/;
const durations = [
  { label: "30 min", value: 30 },
  { label: "1 hour", value: 60 },
  { label: "2 hours", value: 120 },
  { label: "4 hours", value: 240 },
];

interface Account {
  exists: boolean;
  username: string;
  upn?: string;
  name?: string;
  enabled?: boolean;
  builtIn?: boolean;
  primaryGroup?: string;
  domainAdmin?: boolean;
  privilegedGroups?: string[] | string | null;
  adminCount?: number;
  inheritanceOff?: boolean;
  promotedHere?: boolean;
  until?: string | null;
  by?: string | null;
}
interface Listing {
  promoted: { username: string; until: string; by: string }[];
  domainAdmins: string[];
}

// Tactical hostname -> agent id
const agentIds = ref<Record<string, string>>({});
const VDIS = ref<Vdi[]>([]);
onMounted(async () => {
  const list = ((await fetchAgents({ detail: false })) ?? []) as {
    hostname: string;
    agent_id: string;
  }[];
  agentIds.value = Object.fromEntries(
    list.map((a) => [a.hostname.toLowerCase(), a.agent_id]),
  );
  VDIS.value = await loadVdis();
});
const dcAgent = (v: Vdi | null) =>
  v ? agentIds.value[v.dc.toLowerCase()] : undefined;
const vdiOptions = computed(() =>
  VDIS.value
    .filter((v) => dcAgent(v))
    .map((v) => ({ label: v.label, value: v.key })),
);
const vdiKey = ref<string | null>(null);
const vdi = computed(
  () => VDIS.value.find((v) => v.key === vdiKey.value) ?? null,
);

const username = ref("");
const account = ref<Account | null>(null);
const list = ref<Listing | null>(null);
const minutes = ref(60);
const listing = ref(false);
const looking = ref(false);
const acting = ref<"" | "promote" | "demote">("");
const listError = ref("");
const lookError = ref("");
const busy = computed(() => !!acting.value);

// PowerShell sends a one-item list as a bare value
const asList = <T,>(v: T[] | T | null | undefined): T[] =>
  v == null ? [] : ([] as T[]).concat(v);

const otherAdmins = computed(() => {
  const promoted = new Set(asList(list.value?.promoted).map((p) => p.username));
  return asList(list.value?.domainAdmins).filter((n) => !promoted.has(n));
});
const staffGroups = computed(() => {
  const a = account.value;
  if (!a) return [];
  return asList(a.privilegedGroups).filter((g) => g !== "Domain Admins");
});
// Domain Admins we did not give, plus anything else protected
const isStaff = computed(() => staffGroups.value.length > 0);
const leftovers = computed(
  () =>
    !!account.value &&
    (!!account.value.adminCount || !!account.value.inheritanceOff),
);

// times come back in the server's own clock ("2026-12-11T09:18:45")
function clock(t?: string | null): string {
  return t ? t.slice(11, 16) : "";
}

async function run<T>(input: Record<string, unknown>) {
  const id = dcAgent(vdi.value);
  if (!id) throw new Error("That VDI's domain controller is not in Tactical.");
  return runSupportScript<T>(id, SCRIPT_USER_ACCESS, {
    ...input,
    by: auth.username ?? "unknown",
  });
}

async function loadList() {
  if (!vdi.value) return;
  listing.value = true;
  listError.value = "";
  try {
    const r = await run<Listing>({ action: "status" });
    if (r.ok) list.value = r;
    else listError.value = r.error;
  } catch (e) {
    listError.value = e instanceof Error ? e.message : String(e);
  } finally {
    listing.value = false;
  }
}
watch(vdiKey, () => {
  list.value = null;
  account.value = null;
  lookError.value = "";
  loadList();
});

async function lookUp(name?: string) {
  if (name) username.value = name;
  if (!vdi.value || !NAME.test(username.value)) return;
  looking.value = true;
  lookError.value = "";
  try {
    const r = await run<Account>({
      action: "status",
      username: username.value,
    });
    if (r.ok) account.value = r;
    else lookError.value = r.error;
  } catch (e) {
    lookError.value = e instanceof Error ? e.message : String(e);
  } finally {
    looking.value = false;
  }
}

function promote() {
  const a = account.value;
  if (!a) return;
  const span = durations.find((d) => d.value === minutes.value)?.label ?? "";
  $q.dialog({
    title: a.promotedHere
      ? `Keep ${a.username} as Domain Admin for ${span} more?`
      : `Make ${a.username} a Domain Admin for ${span}?`,
    message:
      "While it is a Domain Admin the account controls this VDI's whole domain. It drops back to a normal user automatically when the time is up.",
    cancel: true,
    ok: { label: a.promotedHere ? "Extend" : "Make Domain Admin" },
  }).onOk(() => act("promote", { minutes: minutes.value }));
}

function demote() {
  const a = account.value;
  if (!a) return;
  if (a.promotedHere) {
    act("demote", {});
    return;
  }
  $q.dialog({
    title: `Demote ${a.username}?`,
    message: `${a.username} was not made a Domain Admin with this form. Only demote it if it is a customer account.`,
    cancel: true,
    ok: { label: "Demote", color: "negative" },
  }).onOk(() => act("demote", { unrecorded: true }));
}

async function act(
  action: "promote" | "demote",
  extra: Record<string, unknown>,
) {
  const a = account.value;
  if (!a) return;
  acting.value = action;
  lookError.value = "";
  try {
    const r = await run<Account & { done: string }>({
      action,
      username: a.username,
      ...extra,
    });
    if (!r.ok) {
      lookError.value = r.error;
      return;
    }
    account.value = r;
    notifySuccess(
      r.done === "demote"
        ? `${r.username} is a normal user again`
        : `${r.username} is a Domain Admin until ${clock(r.until)}`,
    );
    loadList();
  } catch (e) {
    lookError.value = e instanceof Error ? e.message : String(e);
  } finally {
    acting.value = "";
  }
}
</script>

<style scoped>
.user-access__box {
  border: 1px solid var(--fleet-border, rgba(128, 128, 128, 0.35));
  border-radius: 8px;
  padding: 10px 12px;
}
.user-access__facts > div {
  display: flex;
  gap: 12px;
  padding: 2px 0;
}
.user-access__facts span {
  width: 150px;
  flex: none;
  opacity: 0.7;
}
.user-access__state {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 10px;
  border: 1px solid var(--fleet-border, rgba(128, 128, 128, 0.35));
}
.user-access__state--admin {
  color: var(--fleet-negative, #c10015);
  border-color: currentColor;
}
.user-access__link {
  color: inherit;
  text-decoration: underline;
}
</style>

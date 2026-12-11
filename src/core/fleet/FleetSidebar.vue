<template>
  <nav class="fleet-side column no-wrap" aria-label="Main">
    <!-- client switcher -->
    <q-btn flat no-caps class="fleet-side__brand" align="left">
      <span class="fleet-side__mark">{{ brandLetter }}</span>
      <span class="column items-start q-ml-sm" style="min-width: 0">
        <span class="fleet-side__brand-name ellipsis">{{ brandName }}</span>
        <span class="fleet-muted fleet-mono fleet-side__brand-sub"
          >Tactical RMM · v{{ version }}</span
        >
      </span>
      <q-space />
      <q-icon name="unfold_more" size="xs" class="fleet-muted" />
      <q-menu :offset="[0, 6]" class="fleet-switcher">
        <q-list dense>
          <q-item-label header>Switch client</q-item-label>
          <q-item clickable v-close-popup @click="selectAll">
            <q-item-section avatar>
              <q-icon v-if="!selectedTree" name="check" />
            </q-item-section>
            <q-item-section>All clients</q-item-section>
            <q-item-section side class="fleet-mono">{{
              totalAgents
            }}</q-item-section>
          </q-item>
          <q-separator spaced />
          <q-item
            v-for="client in tree"
            :key="client.raw"
            clickable
            v-close-popup
            @click="select(client.raw)"
          >
            <q-item-section avatar>
              <q-icon v-if="selectedClient?.raw === client.raw" name="check" />
            </q-item-section>
            <q-item-section>
              <q-item-label>{{ client.label }}</q-item-label>
              <q-item-label caption
                >{{ client.children.length }}
                {{
                  client.children.length === 1 ? "site" : "sites"
                }}</q-item-label
              >
            </q-item-section>
            <q-item-section side class="fleet-mono">{{
              client.client.agent_count
            }}</q-item-section>
          </q-item>
          <q-separator spaced />
          <q-item clickable v-close-popup @click="addClient">
            <q-item-section avatar><q-icon name="add" /></q-item-section>
            <q-item-section>Add client</q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-btn>

    <div class="col scroll fleet-side__scroll">
      <q-list dense class="fleet-side__nav">
        <q-item
          clickable
          :active="$route.name === 'Dashboard'"
          active-class="fleet-side__item--on"
          @click="goFleet"
        >
          <q-item-section avatar
            ><q-icon name="dns" size="xs"
          /></q-item-section>
          <q-item-section>Fleet</q-item-section>
          <q-item-section side class="fleet-mono">{{
            totalAgents
          }}</q-item-section>
        </q-item>
        <q-item v-if="hasNewUser" clickable @click="newUser">
          <q-item-section avatar
            ><q-icon name="person_add" size="xs"
          /></q-item-section>
          <q-item-section>New user</q-item-section>
        </q-item>
        <q-item v-if="hasNewUser" clickable @click="newCompany">
          <q-item-section avatar
            ><q-icon name="domain_add" size="xs"
          /></q-item-section>
          <q-item-section>New company</q-item-section>
        </q-item>
        <q-item v-if="hasNewUser" clickable @click="userAccess">
          <q-item-section avatar
            ><q-icon name="admin_panel_settings" size="xs"
          /></q-item-section>
          <q-item-section>User access</q-item-section>
        </q-item>
        <q-item
          v-if="hasNewUser"
          clickable
          :active="$route.name === 'Deploy'"
          active-class="fleet-side__item--on"
          @click="$router.push({ name: 'Deploy' })"
        >
          <q-item-section avatar
            ><q-icon name="rocket_launch" size="xs"
          /></q-item-section>
          <q-item-section>Deploy application</q-item-section>
        </q-item>
        <q-item
          v-if="hasNewUser"
          clickable
          :active="$route.name === 'Mot'"
          active-class="fleet-side__item--on"
          @click="$router.push({ name: 'Mot' })"
        >
          <q-item-section avatar
            ><q-icon name="fact_check" size="xs"
          /></q-item-section>
          <q-item-section>MOT</q-item-section>
        </q-item>
      </q-list>
      <FileBar sidebar class="fleet-side__nav" />

      <!-- clients and sites -->
      <div class="fleet-side__label row items-center">
        <span>Sites</span>
        <q-space />
        <q-btn
          flat
          round
          dense
          size="xs"
          icon="add"
          aria-label="Add client or site"
        >
          <q-menu auto-close>
            <q-list dense>
              <q-item clickable @click="addClient">
                <q-item-section>Add client</q-item-section>
              </q-item>
              <q-item clickable @click="addSite">
                <q-item-section>Add site</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
      </div>
      <q-list dense class="fleet-side__nav">
        <template v-for="client in tree" :key="client.raw">
          <q-item
            clickable
            :active="selectedTree === client.raw"
            active-class="fleet-side__item--on"
            @click="select(client.raw)"
          >
            <q-item-section avatar>
              <q-btn
                flat
                round
                dense
                size="xs"
                :icon="isOpen(client.raw) ? 'expand_more' : 'chevron_right'"
                :aria-label="isOpen(client.raw) ? 'Collapse' : 'Expand'"
                @click.stop="toggle(client.raw)"
              />
            </q-item-section>
            <q-item-section class="ellipsis">
              <span class="row no-wrap items-center">
                <span
                  v-if="client.color"
                  class="fleet-dot q-mr-sm"
                  :class="`tone-${treeTone(client.color)}`"
                />{{ client.label }}
              </span>
            </q-item-section>
            <q-item-section side class="fleet-mono">{{
              client.client.agent_count
            }}</q-item-section>
            <q-menu context-menu>
              <ClientSiteMenu :node="client" @removed="selectAll" />
            </q-menu>
          </q-item>
          <template v-if="isOpen(client.raw)">
            <q-item
              v-for="site in client.children"
              :key="site.raw"
              clickable
              class="fleet-side__site"
              :active="selectedTree === site.raw"
              active-class="fleet-side__item--on"
              @click="select(site.raw)"
            >
              <q-item-section class="ellipsis">
                <span class="row no-wrap items-center">
                  <span
                    class="fleet-dot q-mr-sm"
                    :class="`tone-${treeTone(site.color)}`"
                  />{{ site.label }}
                </span>
              </q-item-section>
              <q-item-section side class="fleet-mono">{{
                site.site.agent_count
              }}</q-item-section>
              <q-menu context-menu>
                <ClientSiteMenu
                  :node="site"
                  @install-agent="installAgent"
                  @removed="selectAll"
                />
              </q-menu>
            </q-item>
          </template>
        </template>
      </q-list>
    </div>

    <!-- account -->
    <div class="fleet-side__foot row items-center no-wrap">
      <q-btn flat no-caps class="col" align="left">
        <span class="fleet-side__avatar">{{ userLetter }}</span>
        <span class="q-ml-sm ellipsis">{{ displayName }}</span>
        <q-menu anchor="top left" self="bottom left">
          <q-list dense style="min-width: 200px">
            <q-item clickable v-close-popup @click="preferences">
              <q-item-section>Preferences</q-item-section>
            </q-item>
            <q-item clickable v-close-popup @click="resetPassword">
              <q-item-section>Reset password</q-item-section>
            </q-item>
            <q-item clickable v-close-popup @click="reset2FA">
              <q-item-section>Reset 2FA</q-item-section>
            </q-item>
            <q-separator />
            <q-item clickable v-close-popup :to="{ name: 'ClassicDashboard' }">
              <q-item-section>Classic dashboard</q-item-section>
            </q-item>
            <q-separator />
            <q-item clickable v-close-popup to="/expired">
              <q-item-section>Sign out</q-item-section>
            </q-item>
          </q-list>
        </q-menu>
      </q-btn>
      <q-btn
        flat
        round
        dense
        size="sm"
        :icon="$q.dark.isActive ? 'light_mode' : 'dark_mode'"
        :aria-label="$q.dark.isActive ? 'Light mode' : 'Dark mode'"
        @click="darkMode = !darkMode"
      />
    </div>

    <q-dialog v-model="showInstall" @hide="installSite = null">
      <InstallAgent
        v-if="installSite !== null"
        :sitepk="installSite"
        @close="showInstall = false"
      />
    </q-dialog>
  </nav>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useQuasar } from "quasar";
import { useStore } from "vuex";
import { useRouter } from "vue-router";
import { storeToRefs } from "pinia";
import axios from "axios";
import { useAuthStore } from "@/stores/auth";
import { resetTwoFactor } from "@/api/accounts";
import { notifySuccess } from "@/utils/notify";
import FileBar from "@/components/FileBar.vue";
import ClientsForm from "@/components/clients/ClientsForm.vue";
import SitesForm from "@/components/clients/SitesForm.vue";
import InstallAgent from "@/components/modals/agents/InstallAgent.vue";
import UserPreferences from "@/components/modals/coresettings/UserPreferences.vue";
import ResetPass from "@/components/accounts/ResetPass.vue";
import ClientSiteMenu from "./ClientSiteMenu.vue";
import NewUserDialog from "@/core/ensign/NewUserDialog.vue";
import UserAccessDialog from "@/core/ensign/UserAccessDialog.vue";
import NewCompanyDialog from "@/core/ensign/NewCompanyDialog.vue";
import { loadVdis } from "@/core/ensign/vdis";

interface SiteNode {
  id: number;
  label: string;
  raw: string;
  color?: string;
  site: { agent_count: number };
}
interface ClientNode {
  id: number;
  label: string;
  raw: string;
  color?: string;
  client: { agent_count: number };
  children: SiteNode[];
}

const store = useStore();
const router = useRouter();
const $q = useQuasar();
const { displayName } = storeToRefs(useAuthStore());

const tree = computed<ClientNode[]>(() => store.state.tree);
const selectedTree = computed<string>(() => store.state.selectedTree);
const version = computed(() => store.state.currentTRMMVersion ?? "");
const totalAgents = computed(() =>
  tree.value.reduce((n, c) => n + (c.client?.agent_count ?? 0), 0),
);

const selectedClient = computed(() => {
  const raw = selectedTree.value;
  if (!raw) return null;
  return (
    tree.value.find(
      (c) => c.raw === raw || c.children.some((s) => s.raw === raw),
    ) ?? null
  );
});
const brandName = computed(() => selectedClient.value?.label ?? "All clients");
const brandLetter = computed(() =>
  (selectedClient.value?.label ?? "Tactical").charAt(0).toUpperCase(),
);
const userLetter = computed(() =>
  (displayName.value || "?").charAt(0).toUpperCase(),
);

// which clients are expanded: with few clients, all of them
const open = ref<Set<string>>(new Set());
watch(
  tree,
  (list) => {
    if (list.length <= 5) open.value = new Set(list.map((c) => c.raw));
  },
  { immediate: true },
);
watch(selectedClient, (c) => {
  if (c && !open.value.has(c.raw)) open.value = new Set([...open.value, c.raw]);
});
function isOpen(raw: string) {
  return open.value.has(raw);
}
function toggle(raw: string) {
  const next = new Set(open.value);
  if (next.has(raw)) next.delete(raw);
  else next.add(raw);
  open.value = next;
}

function treeTone(color?: string) {
  if (color === "negative") return "negative";
  if (color === "warning") return "warning";
  if (color === "green") return "info";
  return "positive";
}

function goFleet() {
  if (router.currentRoute.value.name !== "Dashboard")
    router.push({ name: "Dashboard" });
}
function select(raw: string) {
  store.commit("setSelectedTree", raw);
  store.commit("destroySubTable");
  store.dispatch("refreshDashboard");
  goFleet();
}
function selectAll() {
  store.dispatch("refreshDashboard", true);
  goFleet();
}

// the New user form needs the VDI table (Global Key Store, ENSIGN_VDIS)
const hasNewUser = ref(false);
onMounted(async () => {
  hasNewUser.value = (await loadVdis()).length > 0;
});
function newCompany() {
  $q.dialog({ component: NewCompanyDialog });
}
function newUser() {
  $q.dialog({ component: NewUserDialog });
}
function userAccess() {
  $q.dialog({ component: UserAccessDialog });
}

function addClient() {
  $q.dialog({ component: ClientsForm }).onOk(() => store.dispatch("loadTree"));
}
function addSite() {
  $q.dialog({ component: SitesForm }).onOk(() => store.dispatch("loadTree"));
}

const showInstall = ref(false);
const installSite = ref<number | null>(null);
function installAgent(siteId: number) {
  installSite.value = siteId;
  showInstall.value = true;
}

const darkMode = computed({
  get: () => $q.dark.isActive,
  set: (value: boolean) => {
    axios.patch("/accounts/users/ui/", { dark_mode: value });
    $q.dark.set(value);
  },
});

function preferences() {
  $q.dialog({ component: UserPreferences }).onOk(() =>
    store.dispatch("getDashInfo"),
  );
}
function resetPassword() {
  $q.dialog({ component: ResetPass });
}
function reset2FA() {
  $q.dialog({
    title: "Reset 2FA",
    message: "Are you sure you would like to reset your 2FA token?",
    cancel: true,
    persistent: true,
  }).onOk(async () => {
    try {
      notifySuccess(await resetTwoFactor(), 3000);
    } catch (e) {
      console.error(e);
    }
  });
}
</script>

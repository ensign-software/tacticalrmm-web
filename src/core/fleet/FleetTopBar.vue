<template>
  <div class="fleet-top row items-center no-wrap">
    <q-btn
      v-if="$q.screen.lt.md"
      flat
      round
      dense
      icon="menu"
      aria-label="Menu"
      class="q-mr-sm"
      @click="$emit('toggle-menu')"
    />
    <nav
      class="fleet-crumbs row items-center no-wrap ellipsis"
      aria-label="Breadcrumb"
    >
      <a class="fleet-crumbs__link" href="#" @click.prevent="selectAll"
        >Fleet</a
      >
      <template v-for="crumb in crumbs" :key="crumb.raw">
        <span class="fleet-crumbs__sep">/</span>
        <a
          v-if="crumb.raw !== selectedTree"
          class="fleet-crumbs__link"
          href="#"
          @click.prevent="select(crumb.raw)"
          >{{ crumb.label }}</a
        >
        <span v-else class="fleet-crumbs__here">{{ crumb.label }}</span>
      </template>
    </nav>
    <q-space />
    <q-chip
      v-if="updateAvailable"
      dense
      clickable
      icon="update"
      class="q-mr-sm"
      :color="dashWarningColor"
      text-color="black"
      @click="openRelease"
      >v{{ latestVersion }} available</q-chip
    >
    <q-chip
      v-if="daysUntilCertExpires <= 15"
      dense
      icon="warning"
      class="q-mr-sm"
      :color="dashNegativeColor"
      text-color="black"
      >Certificate expires in {{ daysUntilCertExpires }} days</q-chip
    >
    <button type="button" class="fleet-jump gt-xs" @click="openPalette">
      <q-icon name="search" size="16px" />
      <span class="q-ml-sm">Jump to agent, client or site</span>
      <kbd class="fleet-kbd q-ml-md">{{ isMac ? "⌘K" : "Ctrl K" }}</kbd>
    </button>
    <q-btn
      flat
      round
      dense
      icon="search"
      class="xs"
      aria-label="Jump to"
      @click="openPalette"
    />
    <q-btn
      flat
      round
      dense
      icon="refresh"
      aria-label="Refresh"
      class="q-ml-sm"
      @click="refresh"
    />
    <q-btn
      v-if="!hosted"
      flat
      round
      dense
      icon="terminal"
      aria-label="Server terminal"
      class="q-ml-xs"
      @click="openWebTerm"
    >
      <q-tooltip>Server terminal</q-tooltip>
    </q-btn>
    <AlertsIcon class="q-ml-xs" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from "vue";
import { useQuasar } from "quasar";
import { useStore } from "vuex";
import { useRouter } from "vue-router";
import { storeToRefs } from "pinia";
import { useDashboardStore } from "@/stores/dashboard";
import { checkWebTermPerms, openWebTerminal } from "@/api/core";
import { notifyError } from "@/utils/notify";
import AlertsIcon from "@/components/AlertsIcon.vue";
import FleetPalette from "./FleetPalette.vue";

defineEmits<{ (e: "toggle-menu"): void }>();

const store = useStore();
const router = useRouter();
const $q = useQuasar();
const { daysUntilCertExpires } = storeToRefs(useDashboardStore());

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iP(hone|ad)/.test(navigator.platform);

const hosted = computed(() => store.state.hosted);
const currentVersion = computed<string | null>(
  () => store.state.currentTRMMVersion,
);
const latestVersion = computed<string | null>(
  () => store.state.latestTRMMVersion,
);
const dashWarningColor = computed(() => store.state.dash_warning_color);
const dashNegativeColor = computed(() => store.state.dash_negative_color);
const updateAvailable = computed(() => {
  if (
    !latestVersion.value ||
    latestVersion.value === "error" ||
    hosted.value ||
    currentVersion.value?.includes("-dev")
  )
    return false;
  return currentVersion.value !== latestVersion.value;
});
function openRelease() {
  window.open(
    `https://github.com/amidaware/tacticalrmm/releases/tag/v${latestVersion.value}`,
    "_blank",
    "noopener",
  );
}

interface Crumb {
  label: string;
  raw: string;
}
const selectedTree = computed<string>(() => store.state.selectedTree);
const crumbs = computed<Crumb[]>(() => {
  const raw = selectedTree.value;
  if (!raw) return [];
  for (const c of store.state.tree as Array<{
    label: string;
    raw: string;
    children: Crumb[];
  }>) {
    if (c.raw === raw) return [{ label: c.label, raw: c.raw }];
    const site = c.children.find((s) => s.raw === raw);
    if (site)
      return [
        { label: c.label, raw: c.raw },
        { label: site.label, raw: site.raw },
      ];
  }
  return [];
});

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
function refresh() {
  store.dispatch("refreshDashboard");
}

let paletteOpen = false;
function openPalette() {
  if (paletteOpen) return;
  paletteOpen = true;
  $q.dialog({ component: FleetPalette }).onDismiss(() => {
    paletteOpen = false;
  });
}
function onKeydown(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    openPalette();
  }
}
onMounted(() => window.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown));

async function openWebTerm() {
  try {
    const { message, status } = await checkWebTermPerms();
    if (status === 412) notifyError(message);
    else openWebTerminal();
  } catch (e) {
    console.error(e);
  }
}
</script>

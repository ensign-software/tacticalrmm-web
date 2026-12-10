<template>
  <q-dialog
    ref="dialogRef"
    position="top"
    transition-show="fade"
    transition-hide="fade"
    @hide="onDialogHide"
  >
    <q-card class="fleet-palette">
      <q-input
        v-model="query"
        autofocus
        borderless
        dense
        class="fleet-palette__input"
        placeholder="Jump to an agent, client or site"
        aria-label="Jump to an agent, client or site"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
        @keydown.enter.prevent="choose(results[cursor])"
      >
        <template #prepend><q-icon name="search" size="xs" /></template>
      </q-input>
      <q-separator />
      <q-list dense class="fleet-palette__list scroll">
        <q-item v-if="loading && !results.length">
          <q-item-section class="fleet-muted">Loading…</q-item-section>
        </q-item>
        <q-item v-else-if="!results.length">
          <q-item-section class="fleet-muted">Nothing matches</q-item-section>
        </q-item>
        <q-item
          v-for="(r, i) in results"
          :key="r.key"
          clickable
          :active="i === cursor"
          active-class="fleet-palette__item--on"
          @mouseenter="cursor = i"
          @click="choose(r)"
        >
          <q-item-section avatar>
            <q-icon :name="r.icon" size="xs" />
          </q-item-section>
          <q-item-section>
            <span :class="{ 'fleet-mono': r.kind === 'agent' }">{{
              r.label
            }}</span>
          </q-item-section>
          <q-item-section side class="fleet-muted">{{ r.hint }}</q-item-section>
        </q-item>
      </q-list>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
// A quick jump box: type part of a hostname, client or site, press Enter.
import { computed, onMounted, ref, watch } from "vue";
import { useDialogPluginComponent } from "quasar";
import { useStore } from "vuex";
import { useRouter } from "vue-router";
import { fetchAgents } from "@/api/agents";

defineEmits([...useDialogPluginComponent.emits]);
const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent();

const store = useStore();
const router = useRouter();

interface AgentLite {
  agent_id: string;
  hostname: string;
  client: string;
  site: string;
}
interface Result {
  key: string;
  kind: "agent" | "client" | "site";
  label: string;
  hint: string;
  icon: string;
  target: string;
}

const query = ref("");
const cursor = ref(0);
const loading = ref(true);
const agents = ref<AgentLite[]>([]);

onMounted(async () => {
  try {
    agents.value = (await fetchAgents({ detail: false })) ?? [];
  } finally {
    loading.value = false;
  }
});

const places = computed<Result[]>(() => {
  const out: Result[] = [];
  for (const c of store.state.tree as Array<{
    label: string;
    raw: string;
    children: Array<{ label: string; raw: string }>;
  }>) {
    out.push({
      key: c.raw,
      kind: "client",
      label: c.label,
      hint: "Client",
      icon: "business",
      target: c.raw,
    });
    for (const s of c.children)
      out.push({
        key: s.raw,
        kind: "site",
        label: s.label,
        hint: c.label,
        icon: "apartment",
        target: s.raw,
      });
  }
  return out;
});

const results = computed<Result[]>(() => {
  const q = query.value.trim().toLowerCase();
  const agentResults: Result[] = agents.value
    .filter(
      (a) =>
        !q ||
        a.hostname.toLowerCase().includes(q) ||
        `${a.client} ${a.site}`.toLowerCase().includes(q),
    )
    .map((a) => ({
      key: a.agent_id,
      kind: "agent",
      label: a.hostname,
      hint: `${a.client} · ${a.site}`,
      icon: "computer",
      target: a.agent_id,
    }));
  const placeResults = places.value.filter(
    (p) => !q || p.label.toLowerCase().includes(q),
  );
  // hostnames that start with the query first
  agentResults.sort(
    (a, b) =>
      Number(!a.label.toLowerCase().startsWith(q)) -
        Number(!b.label.toLowerCase().startsWith(q)) ||
      a.label.localeCompare(b.label),
  );
  return [...agentResults.slice(0, 8), ...placeResults.slice(0, 6)];
});

watch(results, () => {
  cursor.value = 0;
});

function move(step: number) {
  const n = results.value.length;
  if (n) cursor.value = (cursor.value + step + n) % n;
}

function choose(r: Result | undefined) {
  if (!r) return;
  if (r.kind === "agent") {
    // in the list on screen: open it in the side panel; otherwise its page
    const onScreen =
      router.currentRoute.value.name === "Dashboard" &&
      (store.state.agents as Array<{ agent_id: string }>).some(
        (a) => a.agent_id === r.target,
      );
    if (onScreen) store.commit("setActiveRow", r.target);
    else router.push(`/agents/${r.target}`);
  } else {
    store.commit("setSelectedTree", r.target);
    store.commit("destroySubTable");
    store.dispatch("refreshDashboard");
    if (router.currentRoute.value.name !== "Dashboard")
      router.push({ name: "Dashboard" });
  }
  onDialogOK();
}
</script>

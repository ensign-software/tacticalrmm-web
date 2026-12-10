<template>
  <q-list dense style="min-width: 220px">
    <q-item clickable v-close-popup @click="edit">
      <q-item-section side><q-icon name="edit" size="xs" /></q-item-section>
      <q-item-section>Edit</q-item-section>
    </q-item>
    <q-item v-if="isClient" clickable v-close-popup @click="addSite">
      <q-item-section side><q-icon name="add" size="xs" /></q-item-section>
      <q-item-section>Add site</q-item-section>
    </q-item>
    <q-item
      v-else
      clickable
      v-close-popup
      @click="$emit('install-agent', node.id)"
    >
      <q-item-section side
        ><q-icon name="cloud_download" size="xs"
      /></q-item-section>
      <q-item-section>Install agent</q-item-section>
    </q-item>
    <q-separator />
    <q-item clickable v-close-popup @click="toggleMaintenance">
      <q-item-section side
        ><q-icon name="construction" size="xs"
      /></q-item-section>
      <q-item-section>{{
        inMaintenance ? "Disable maintenance mode" : "Enable maintenance mode"
      }}</q-item-section>
    </q-item>
    <q-item clickable v-close-popup @click="runChecks">
      <q-item-section side
        ><q-icon name="fas fa-check-double" size="xs"
      /></q-item-section>
      <q-item-section>Run checks</q-item-section>
    </q-item>
    <q-item clickable v-close-popup @click="assignPolicy">
      <q-item-section side><q-icon name="policy" size="xs" /></q-item-section>
      <q-item-section>Assign automation policy</q-item-section>
    </q-item>
    <q-item clickable v-close-popup @click="assignAlertTemplate">
      <q-item-section side><q-icon name="error" size="xs" /></q-item-section>
      <q-item-section>Assign alert template</q-item-section>
    </q-item>
    <q-item clickable @click="loadURLActions">
      <q-item-section side
        ><q-icon name="open_in_new" size="xs"
      /></q-item-section>
      <q-item-section>Run URL action</q-item-section>
      <q-item-section side
        ><q-icon name="chevron_right" size="xs"
      /></q-item-section>
      <q-menu auto-close anchor="top end" self="top start">
        <q-list dense>
          <q-item
            v-for="action in urlActions"
            :key="action.id"
            clickable
            v-close-popup
            @click="runURLAction(action.id)"
          >
            <q-item-section>{{ action.name }}</q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-item>
    <q-item v-if="hasIntegrations" clickable>
      <q-item-section side
        ><q-icon name="analytics" size="xs"
      /></q-item-section>
      <q-item-section>Reporting</q-item-section>
      <q-item-section side
        ><q-icon name="chevron_right" size="xs"
      /></q-item-section>
      <IntegrationsContextMenu :type="kind" :id="node.id" />
    </q-item>
    <q-separator />
    <q-item clickable v-close-popup @click="remove">
      <q-item-section side
        ><q-icon name="delete" size="xs" color="negative"
      /></q-item-section>
      <q-item-section class="text-negative">Delete</q-item-section>
    </q-item>
  </q-list>
</template>

<script setup lang="ts">
// The client/site menu from the classic tree, for the fleet sidebar.
import { computed, getCurrentInstance, ref } from "vue";
import { openURL, useQuasar } from "quasar";
import { useStore } from "vuex";
import axios from "axios";
import { removeClient, removeSite } from "@/api/clients";
import { notifySuccess, notifyWarning } from "@/utils/notify";
import PolicyAdd from "@/components/automation/modals/PolicyAdd.vue";
import ClientsForm from "@/components/clients/ClientsForm.vue";
import SitesForm from "@/components/clients/SitesForm.vue";
import DeleteClient from "@/components/clients/DeleteClient.vue";
import AlertTemplateAdd from "@/components/modals/alerts/AlertTemplateAdd.vue";
import IntegrationsContextMenu from "@/components/ui/IntegrationsContextMenu.vue";

// a node from the store's tree: a client (with children) or a site
interface TreeNode {
  id: number;
  label: string;
  raw: string;
  color?: string;
  children?: unknown[];
  client?: { agent_count: number } & Record<string, unknown>;
  site?: { agent_count: number } & Record<string, unknown>;
}

const props = defineProps<{ node: TreeNode }>();
const emit = defineEmits<{
  (e: "install-agent", siteId: number): void;
  (e: "removed"): void;
}>();

const $q = useQuasar();
const store = useStore();

const isClient = computed(() => Boolean(props.node.children));
const kind = computed(() => (isClient.value ? "client" : "site"));
const object = computed(() =>
  isClient.value ? props.node.client : props.node.site,
);
const inMaintenance = computed(() => props.node.color === "green");

// integrations are installed as a global property by the reporting plugin
const integrations = getCurrentInstance()?.appContext.config.globalProperties
  .$integrations as
  | { clientMenuIntegrations?: unknown[]; siteMenuIntegrations?: unknown[] }
  | undefined;
const hasIntegrations = computed(() =>
  isClient.value
    ? (integrations?.clientMenuIntegrations?.length ?? 0) > 0
    : (integrations?.siteMenuIntegrations?.length ?? 0) > 0,
);

function reloadTree() {
  store.dispatch("loadTree");
}

function edit() {
  $q.dialog({
    component: isClient.value ? ClientsForm : SitesForm,
    componentProps: isClient.value
      ? { client: props.node.client }
      : { site: props.node.site },
  }).onOk(reloadTree);
}

function addSite() {
  $q.dialog({
    component: SitesForm,
    componentProps: { client: props.node.id },
  }).onOk(reloadTree);
}

function assignPolicy() {
  $q.dialog({
    component: PolicyAdd,
    componentProps: { type: kind.value, object: object.value },
  }).onOk(reloadTree);
}

function assignAlertTemplate() {
  $q.dialog({
    component: AlertTemplateAdd,
    componentProps: { type: kind.value, object: object.value },
  }).onOk(() => store.dispatch("refreshDashboard"));
}

async function toggleMaintenance() {
  try {
    const { data } = await axios.post("/agents/maintenance/bulk/", {
      id: props.node.id,
      type: props.node.raw.split("|")[0],
      action: !inMaintenance.value,
    });
    notifySuccess(data);
    store.dispatch("refreshDashboard");
  } catch (e) {
    console.error(e);
  }
}

async function runChecks() {
  try {
    const { data } = await axios.post(
      `/checks/${kind.value}/${props.node.id}/csbulkrun/`,
    );
    notifySuccess(data);
  } catch (e) {
    console.error(e);
  }
}

interface URLAction {
  id: number;
  name: string;
  action_type: string;
}
const urlActions = ref<URLAction[]>([]);
async function loadURLActions() {
  const { data } = await axios.get<URLAction[]>("/core/urlaction/");
  urlActions.value = data
    .filter((a) => a.action_type === "web")
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!urlActions.value.length)
    notifyWarning(
      "No URL actions configured. Add them in Settings, Global Settings, URL Actions.",
    );
}
async function runURLAction(action: number) {
  const { data } = await axios.patch("/core/urlaction/run/", {
    [kind.value]: props.node.id,
    action,
  });
  openURL(data);
}

function remove() {
  const count = object.value?.agent_count ?? 0;
  if (count > 0) {
    $q.dialog({
      component: DeleteClient,
      componentProps: { object: object.value, type: kind.value },
    }).onOk(() => emit("removed"));
    return;
  }
  $q.dialog({
    title: "Are you sure?",
    message: `Delete ${kind.value}: ${props.node.label}.`,
    cancel: true,
    ok: { label: "Delete", color: "negative" },
  }).onOk(async () => {
    $q.loading.show();
    try {
      notifySuccess(
        isClient.value
          ? await removeClient(props.node.id)
          : await removeSite(props.node.id),
      );
      emit("removed");
    } catch (e) {
      console.error(e);
    }
    $q.loading.hide();
  });
}
</script>

<template>
  <div v-if="agentPlatform.toLowerCase() !== 'windows'" class="q-pa-sm">
    Only supported for Windows agents at this time
  </div>
  <q-table
    v-else
    dense
    :table-class="{
      'table-bgcolor': !$q.dark.isActive,
      'table-bgcolor-dark': $q.dark.isActive,
    }"
    class="remote-bg-tbl-sticky"
    :style="{ 'max-height': `${$q.screen.height - 36}px` }"
    :rows="visibleServices"
    :columns="columns"
    :pagination="{ rowsPerPage: 0, sortBy: 'display_name', descending: false }"
    :filter="filter"
    row-key="display_name"
    binary-state-sort
    :rows-per-page-options="[0]"
    :loading="loading"
  >
    <template v-slot:top>
      <div class="row items-center no-wrap full-width process-toolbar">
        <q-btn
          outline
          dense
          no-caps
          class="q-px-sm"
          icon="refresh"
          label="Refresh"
          @click="getServices"
        />
        <q-btn-toggle
          v-model="statusFilter"
          dense
          no-caps
          unelevated
          toggle-color="primary"
          :options="statusOptions"
          aria-label="Show services"
        />
        <q-space />
        <q-input
          v-model="filter"
          outlined
          dense
          clearable
          placeholder="Search services"
          class="process-search"
        >
          <template v-slot:prepend>
            <q-icon name="search" size="xs" />
          </template>
        </q-input>
      </div>
      <!-- file download doesn't work so disabling -->
      <export-table-btn
        v-show="false"
        class="q-ml-sm"
        :columns="columns"
        :data="services"
      />
    </template>
    <template v-slot:body="props">
      <q-tr
        :props="props"
        class="cursor-pointer"
        @dblclick="showServiceDetail(props.row)"
      >
        <q-menu context-menu auto-close>
          <q-list dense style="min-width: 200px">
            <q-item clickable @click="sendServiceAction(props.row, 'start')">
              <q-item-section>Start</q-item-section>
            </q-item>
            <q-item clickable @click="sendServiceAction(props.row, 'stop')">
              <q-item-section>Stop</q-item-section>
            </q-item>
            <q-item clickable @click="sendServiceAction(props.row, 'restart')">
              <q-item-section>Restart</q-item-section>
            </q-item>
            <q-separator />
            <q-item clickable @click="showServiceDetail(props.row)">
              <q-item-section>Service Details</q-item-section>
            </q-item>
          </q-list>
        </q-menu>
        <q-td key="display_name" :props="props">
          {{ truncateText(props.row.display_name, 40) }}
        </q-td>
        <q-td key="name" :props="props">{{ props.row.name }}</q-td>
        <q-td key="start_type" :props="props">{{
          props.row.start_type.toLowerCase() === "automatic" &&
          props.row.autodelay
            ? `${props.row.start_type} (Delayed)`
            : `${props.row.start_type}`
        }}</q-td>
        <q-td key="pid" :props="props">{{
          props.row.pid === 0 ? "" : props.row.pid
        }}</q-td>
        <q-td key="status" :props="props"
          ><span
            class="service-status"
            :class="{
              'service-status--running': props.row.status === 'running',
            }"
            >{{ props.row.status }}</span
          ></q-td
        >
        <q-td key="username" :props="props">{{
          props.row.username ? props.row.username : "LocalSystem"
        }}</q-td>
        <q-td key="actions" :props="props" class="service-actions">
          <q-btn
            v-if="props.row.status !== 'running'"
            flat
            dense
            no-caps
            size="sm"
            label="Start"
            :aria-label="`Start ${props.row.display_name}`"
            @click.stop="sendServiceAction(props.row, 'start')"
          />
          <template v-else>
            <q-btn
              flat
              dense
              no-caps
              size="sm"
              label="Restart"
              :aria-label="`Restart ${props.row.display_name}`"
              @click.stop="sendServiceAction(props.row, 'restart')"
            />
            <q-btn
              flat
              dense
              no-caps
              size="sm"
              label="Stop"
              class="text-negative"
              :aria-label="`Stop ${props.row.display_name}`"
              @click.stop="sendServiceAction(props.row, 'stop')"
            />
          </template>
        </q-td>
      </q-tr>
    </template>
  </q-table>
</template>

<script>
// composition imports
import { ref, computed, onMounted } from "vue";
import { useQuasar } from "quasar";
import { getAgentServices, sendAgentServiceAction } from "@/api/services";
import { notifySuccess } from "@/utils/notify";
import { truncateText } from "@/utils/format";

// ui imports
import ServiceDetail from "@/components/agents/remotebg/ServiceDetail.vue";
import ExportTableBtn from "@/components/ui/ExportTableBtn.vue";

// static data
const columns = [
  {
    name: "display_name",
    label: "Display Name",
    field: "display_name",
    align: "left",
    sortable: true,
  },
  {
    name: "name",
    label: "Name",
    field: "name",
    align: "left",
    sortable: true,
  },
  {
    name: "start_type",
    label: "Startup",
    field: "start_type",
    align: "left",
    sortable: true,
  },
  {
    name: "pid",
    label: "PID",
    field: "pid",
    align: "left",
    sortable: true,
  },
  {
    name: "status",
    label: "Status",
    field: "status",
    align: "left",
    sortable: true,
  },
  {
    name: "username",
    label: "Log On As",
    field: "username",
    align: "left",
    sortable: true,
  },
  {
    name: "actions",
    label: "",
    field: "name",
    align: "right",
  },
];

const statusOptions = [
  { label: "All", value: "" },
  { label: "Running", value: "running" },
  { label: "Stopped", value: "stopped" },
];

// static data
const startupOptions = [
  {
    label: "Automatic (Delayed Start)",
    value: "autodelay",
  },
  {
    label: "Automatic",
    value: "automatic",
  },
  {
    label: "Manual",
    value: "manual",
  },
  {
    label: "Disabled",
    value: "disabled",
  },
];

export default {
  name: "ServicesManager",
  components: {
    ExportTableBtn,
  },
  props: {
    agent_id: !String,
    agentPlatform: !String,
  },
  setup(props) {
    // quasar setup
    const $q = useQuasar();

    // services manager setup
    const services = ref([]);
    const filter = ref("");
    const loading = ref(false);
    const statusFilter = ref("");
    const visibleServices = computed(() =>
      statusFilter.value === "running"
        ? services.value.filter((s) => s.status === "running")
        : statusFilter.value === "stopped"
          ? services.value.filter((s) => s.status !== "running")
          : services.value,
    );

    function showServiceDetail(service) {
      $q.dialog({
        component: ServiceDetail,
        componentProps: {
          service: service,
          agent_id: props.agent_id,
        },
      }).onOk(getServices);
    }

    async function getServices() {
      loading.value = true;
      services.value = await getAgentServices(props.agent_id);
      loading.value = false;
    }

    // stopping or restarting a service can drop every user on a session
    // host (Remote Desktop, print spooler, the agent itself), so ask first
    function sendServiceAction(service, action) {
      if (action === "start") return runServiceAction(service, action);
      const verb = action === "stop" ? "Stop" : "Restart";
      $q.dialog({
        title: `${verb} ${service.display_name}?`,
        message:
          action === "stop"
            ? `${service.name} stops until someone starts it again. Anything that depends on it stops too.`
            : `${service.name} stops and starts again. Anything using it is interrupted for a moment.`,
        cancel: true,
        ok: {
          label: `${verb} service`,
          color: action === "stop" ? "negative" : "primary",
        },
      }).onOk(() => runServiceAction(service, action));
    }

    async function runServiceAction(service, action) {
      loading.value = true;

      try {
        const result = await sendAgentServiceAction(
          props.agent_id,
          service.name,
          { sv_action: action },
        );
        notifySuccess(result);
        await getServices();
      } catch (e) {
        console.error(e);
      }
      loading.value = false;
    }

    // vue lifecycle hooks
    onMounted(() => {
      if (props.agentPlatform === "windows") getServices();
    });
    return {
      // reactive data
      services,
      filter,
      loading,
      statusFilter,
      visibleServices,

      // dialogs
      showServiceDetail,

      // non-reactive data
      columns,
      startupOptions,
      statusOptions,

      // methods
      getServices,
      sendServiceAction,
      truncateText,
    };
  },
};
</script>

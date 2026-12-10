<template>
  <div v-if="agentPlatform.toLowerCase() !== 'windows'" class="q-pa-sm">
    Only supported for Windows agents at this time
  </div>
  <div v-else>
    <div class="row items-center no-wrap q-pt-sm q-px-sm eventlog-presets">
      <span class="process-stat__label">Quick filters</span>
      <q-btn
        v-for="p in presets"
        :key="p.key"
        dense
        no-caps
        :outline="preset !== p.key"
        :unelevated="preset === p.key"
        :color="preset === p.key ? 'primary' : undefined"
        class="q-px-sm"
        :label="p.label"
        @click="applyPreset(p)"
      >
        <q-tooltip>{{ p.hint }}</q-tooltip>
      </q-btn>
      <q-btn
        v-if="preset"
        flat
        dense
        no-caps
        label="Clear"
        @click="preset = ''"
      />
      <q-space />
      <q-select
        dense
        options-dense
        outlined
        v-model="days"
        :options="dayOptions"
        emit-value
        map-options
        class="eventlog-days"
        aria-label="How far back"
      />
      <span v-if="events" class="process-stat__label"
        >{{ visibleEvents.length }} of {{ events.length }}
        {{ logType }} events</span
      >
    </div>
    <q-table
      dense
      :table-class="{
        'table-bgcolor': !$q.dark.isActive,
        'table-bgcolor-dark': $q.dark.isActive,
      }"
      class="remote-bg-tbl-sticky"
      :rows="visibleEvents"
      :columns="columns"
      :style="{ 'max-height': `${$q.screen.height - 85}px` }"
      :pagination="{ rowsPerPage: 0, sortBy: 'record', descending: true }"
      :filter="filter"
      row-key="uid"
      binary-state-sort
      virtual-scroll
      :rows-per-page-options="[0]"
      :loading="loading"
    >
      <template v-slot:top>
        <q-btn dense flat push @click="getEventLog" icon="refresh" />
        <q-space />
        <q-radio
          v-model="logType"
          color="cyan"
          val="Application"
          label="Application"
        />
        <q-radio v-model="logType" color="cyan" val="System" label="System" />
        <q-radio
          v-model="logType"
          color="cyan"
          val="Security"
          label="Security"
        />
        <q-space />
        <q-input
          v-model="filter"
          style="width: 300px"
          outlined
          label="Search"
          dense
          clearable
        >
          <template v-slot:prepend>
            <q-icon name="search" />
          </template>
        </q-input>
        <!-- file download doesn't work so disabling -->
        <export-table-btn
          v-show="false"
          class="q-ml-sm"
          :columns="columns"
          :data="events"
        />
      </template>
      <template v-slot:body="props">
        <q-tr :props="props">
          <q-td>{{ props.row.eventType }}</q-td>
          <q-td>{{ props.row.source }}</q-td>
          <q-td>{{ props.row.eventID }}</q-td>
          <q-td>{{ props.row.time }}</q-td>
          <q-td @click="showEventMessage(props.row.message)">
            <span
              style="cursor: pointer; text-decoration: underline"
              class="text-primary"
              >{{ truncateText(props.row.message, 30) }}</span
            >
          </q-td>
        </q-tr>
      </template>
    </q-table>
  </div>
</template>

<script>
// composition imports
import { ref, computed, watch, onMounted } from "vue";
import { useQuasar } from "quasar";
import { fetchAgentEventLog } from "@/api/agents";
import { truncateText } from "@/utils/format";

// ui imports
import ExportTableBtn from "@/components/ui/ExportTableBtn.vue";
import PreDialog from "@/components/ui/PreDialog.vue";

// static data
const columns = [
  {
    name: "eventType",
    label: "Type",
    field: "eventType",
    align: "left",
    sortable: true,
  },
  {
    name: "source",
    label: "Source",
    field: "source",
    align: "left",
    sortable: true,
  },
  {
    name: "eventID",
    label: "Event ID",
    field: "eventID",
    align: "left",
    sortable: true,
  },
  { name: "time", label: "Time", field: "time", align: "left", sortable: true },
  {
    name: "message",
    label: "Message (click to view full)",
    field: "message",
    align: "left",
    sortable: true,
  },
];

const dayOptions = [1, 2, 3, 4, 5, 10, 30, 60, 90, 180, 360, 9999].map((d) => ({
  value: d,
  label: d === 9999 ? "All time" : d === 1 ? "Last 24 hours" : `Last ${d} days`,
}));

// the checks support do most often, one click each. Event ids are the
// standard Windows ones: 1000/1002/1026 application crash, hang and .NET
// crash; 4625 failed sign-in; 41/6008 unexpected shutdown, 1074 a restart
// someone or something asked for.
const presets = [
  {
    key: "errors",
    label: "Errors",
    hint: "Errors in the Application log",
    log: "Application",
    match: (e) => e.eventType === "ERROR",
  },
  {
    key: "crashes",
    label: "App crashes",
    hint: "Programs that crashed or stopped responding (1000, 1002, 1026)",
    log: "Application",
    match: (e) => [1000, 1002, 1026].includes(Number(e.eventID)),
  },
  {
    key: "signins",
    label: "Failed sign-ins",
    hint: "Wrong password or refused sign-in (Security 4625). Can be slow",
    log: "Security",
    match: (e) => Number(e.eventID) === 4625 || e.eventType === "AUDIT_FAILURE",
  },
  {
    key: "restarts",
    label: "Restarts",
    hint: "Unexpected shutdowns (41, 6008) and requested restarts (1074)",
    log: "System",
    match: (e) => [41, 6008, 1074].includes(Number(e.eventID)),
  },
  {
    key: "system-errors",
    label: "System errors",
    hint: "Errors in the System log (drivers, disks, services)",
    log: "System",
    match: (e) => e.eventType === "ERROR",
  },
];

export default {
  name: "EventLogManager",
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

    // eventlog manager
    const events = ref([]);
    const logType = ref("Application");
    const days = ref(1);
    const filter = ref("");
    const loading = ref(false);

    const preset = ref("");
    const visibleEvents = computed(() => {
      const p = presets.find((x) => x.key === preset.value);
      return p ? events.value.filter(p.match) : events.value;
    });
    function applyPreset(p) {
      preset.value = p.key;
      logType.value = p.log; // the watcher reloads if the log changed
    }
    // picking another log by hand drops a preset meant for a different log
    watch(logType, (now) => {
      const p = presets.find((x) => x.key === preset.value);
      if (p && p.log !== now) preset.value = "";
    });

    watch([logType, days], getEventLog);

    async function getEventLog() {
      loading.value = true;
      try {
        events.value = await fetchAgentEventLog(
          props.agent_id,
          logType.value,
          days.value,
        );
      } catch (e) {
        console.error(e);
      } finally {
        loading.value = false;
      }
    }

    function showEventMessage(message) {
      $q.dialog({
        component: PreDialog,
        componentProps: {
          dialogStyle: "width: 85vw; max-width: 90vw",
          message: message,
        },
      });
    }

    // vue lifecycle hooks
    onMounted(() => {
      if (props.agentPlatform === "windows") getEventLog();
    });

    return {
      // reactive data
      events,
      logType,
      days,
      filter,
      loading,
      preset,
      visibleEvents,

      // non-reactive data
      columns,
      dayOptions,
      presets,

      // methods
      getEventLog,
      showEventMessage,
      applyPreset,
      truncateText,
    };
  },
};
</script>

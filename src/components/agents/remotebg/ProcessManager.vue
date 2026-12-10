<template>
  <q-table
    dense
    :table-class="{
      'table-bgcolor': !$q.dark.isActive,
      'table-bgcolor-dark': $q.dark.isActive,
    }"
    class="remote-bg-tbl-sticky"
    :style="{ 'max-height': `${$q.screen.height - 36}px` }"
    :rows="visibleProcesses"
    :columns="columns"
    :pagination="{ rowsPerPage: 0, sortBy: 'cpu_percent', descending: true }"
    :filter="filter"
    row-key="id"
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
          :icon="isPolling ? 'pause' : 'play_arrow'"
          :label="isPolling ? 'Pause' : 'Resume'"
          @click="isPolling ? stopPoll() : startPoll()"
        />
        <div class="process-stat">
          <span class="process-stat__label">CPU</span>
          <span class="process-stat__value">{{ totalCpuUsage }}%</span>
          <q-tooltip max-width="260px"
            >Average use since each process started, as a share of the whole
            machine ({{ threads }} logical processors). Not a live
            reading.</q-tooltip
          >
        </div>
        <div class="process-stat">
          <span class="process-stat__label">Memory</span>
          <span class="process-stat__value"
            >{{ bytes2Human(totalRamUsage) }}
            <span class="process-stat__of">of {{ total_ram }} GB</span></span
          >
        </div>
        <div class="process-stepper" role="group" aria-label="Refresh interval">
          <span class="process-stat__label">Refresh every</span>
          <q-btn
            flat
            dense
            round
            size="sm"
            icon="remove"
            aria-label="Refresh less often"
            :disable="pollInterval === 1"
            @click="pollIntervalChanged('subtract')"
          />
          <span class="process-stepper__value">{{ pollInterval }}s</span>
          <q-btn
            flat
            dense
            round
            size="sm"
            icon="add"
            aria-label="Refresh more often"
            @click="pollIntervalChanged('add')"
          />
        </div>
        <q-space />
        <q-select
          v-model="userFilter"
          :options="userOptions"
          emit-value
          map-options
          outlined
          dense
          options-dense
          class="process-user"
          aria-label="Show processes for"
        />
        <q-input
          v-model="filter"
          outlined
          dense
          clearable
          placeholder="Search processes"
          class="process-search"
        >
          <template v-slot:prepend>
            <q-icon name="search" size="xs" />
          </template>
        </q-input>
      </div>
    </template>
    <template v-slot:body="props">
      <q-tr :props="props" class="cursor-pointer">
        <q-menu context-menu auto-close>
          <q-list dense style="min-width: 200px">
            <q-item
              clickable
              @click="killProcess(props.row.pid, props.row.name)"
            >
              <q-item-section side>
                <q-icon name="block" size="xs" />
              </q-item-section>
              <q-item-section>End process</q-item-section>
            </q-item>
          </q-list>
        </q-menu>
        <q-td>{{ props.row.name }}</q-td>
        <q-td>{{ machineCpu(props.row.cpu_percent) }}%</q-td>
        <q-td>{{ bytes2Human(props.row.membytes) }}</q-td>
        <q-td>{{ props.row.username }}</q-td>
        <q-td>{{ props.row.pid }}</q-td>
        <q-td class="text-right process-actions">
          <q-btn
            flat
            dense
            no-caps
            size="sm"
            label="End"
            class="process-end"
            :aria-label="`End ${props.row.name} (PID ${props.row.pid})`"
            @click.stop="killProcess(props.row.pid, props.row.name)"
          />
        </q-td>
      </q-tr>
    </template>
  </q-table>
</template>

<script>
import { ref, computed, onMounted, onBeforeUnmount } from "vue";
import { useQuasar } from "quasar";
import {
  fetchAgent,
  fetchAgentProcesses,
  killAgentProcess,
} from "@/api/agents";
import { bytes2Human } from "@/utils/format";
import { notifySuccess } from "@/utils/notify";

const columns = [
  {
    name: "name",
    label: "Name",
    field: "name",
    align: "left",
    sortable: true,
  },
  {
    name: "cpu_percent",
    label: "CPU",
    field: "cpu_percent",
    align: "left",
    sortable: true,
    sort: (a, b) => parseFloat(a) - parseFloat(b),
  },
  {
    name: "membytes",
    label: "Memory",
    field: "membytes",
    align: "left",
    sortable: true,
  },
  {
    name: "username",
    label: "User",
    field: "username",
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
  { name: "actions", label: "", field: "pid", align: "right" },
];

export default {
  name: "ProcessManager",
  props: {
    agent_id: !String,
  },
  setup(props) {
    const $q = useQuasar();
    // polling setup
    const pollInterval = ref(2);
    const poll = ref(null);
    const isPolling = computed(() => !!poll.value);

    function startPoll() {
      stopPoll();
      getProcesses();
      poll.value = setInterval(() => {
        getProcesses();
      }, pollInterval.value * 1000);
    }

    function stopPoll() {
      if (poll.value) {
        clearInterval(poll.value);
        poll.value = null;
      }
    }

    function pollIntervalChanged(action) {
      if (action === "add") {
        pollInterval.value++;
      } else if (action === "subtract" && pollInterval.value > 1) {
        pollInterval.value--;
      }
      if (isPolling.value) {
        startPoll();
      }
    }

    // process manager logic
    const processes = ref([]);
    const filter = ref("");
    const total_ram = ref(0);

    const loading = ref(false);

    // the agent reports each process's CPU as an average since it started,
    // summed over all cores (gopsutil CPUPercent), so a busy process on a
    // 16-thread host can read 400%. Divide by the logical processor count so
    // every figure is a share of the whole machine.
    const threads = ref(1);
    function threadsFrom(cpuModel) {
      if (!Array.isArray(cpuModel)) return 1;
      const n = cpuModel.reduce((acc, m) => {
        const hit = /(\d+)T\s*$/.exec(String(m));
        return acc + (hit ? parseInt(hit[1], 10) : 0);
      }, 0);
      return n > 0 ? n : 1;
    }
    function machineCpu(value) {
      const v = parseFloat(value);
      if (isNaN(v)) return "0.0";
      return (v / threads.value).toFixed(1);
    }

    // show one user's processes (session hosts run dozens of customers)
    const userFilter = ref("");
    const userOptions = computed(() => {
      const byUser = new Map();
      for (const p of processes.value) {
        const u = p.username || "";
        const e = byUser.get(u) || { count: 0, mem: 0 };
        e.count++;
        e.mem += p.membytes || 0;
        byUser.set(u, e);
      }
      const users = [...byUser.entries()]
        .filter(([u]) => u)
        .sort((a, b) => b[1].mem - a[1].mem)
        .map(([u, e]) => ({
          label: `${u} (${e.count}, ${bytes2Human(e.mem)})`,
          value: u,
        }));
      return [{ label: "All users", value: "" }, ...users];
    });
    const visibleProcesses = computed(() =>
      userFilter.value
        ? processes.value.filter((p) => p.username === userFilter.value)
        : processes.value,
    );

    const totalCpuUsage = computed(() => {
      if (!Array.isArray(processes.value) || processes.value.length === 0) {
        return "0.0";
      }

      const total = processes.value.reduce((acc, proc) => {
        const cpuPercent = parseFloat(proc.cpu_percent);

        if (isNaN(cpuPercent)) {
          return acc;
        }

        return acc + cpuPercent;
      }, 0);

      return Math.min(100, total / threads.value).toFixed(1);
    });

    const totalRamUsage = computed(() => {
      return processes.value.reduce((acc, proc) => acc + proc.membytes, 0);
    });

    async function getProcesses() {
      loading.value = true;
      try {
        processes.value = await fetchAgentProcesses(props.agent_id);
      } catch (error) {
        console.error(error);
      }
      loading.value = false;
    }

    // ending a process is not undoable, so ask first and name it
    function killProcess(pid, name) {
      $q.dialog({
        title: `End ${name}?`,
        message: `Process ${pid} stops immediately. Anything unsaved in it is lost.`,
        cancel: true,
        ok: { label: "End process", color: "negative" },
      }).onOk(async () => {
        loading.value = true;
        try {
          notifySuccess(await killAgentProcess(props.agent_id, pid));
          getProcesses();
        } catch (e) {
          console.error(e);
        }
        loading.value = false;
      });
    }

    // lifecycle hooks
    onMounted(async () => {
      const agent = await fetchAgent(props.agent_id);
      total_ram.value = agent.total_ram;
      threads.value = threadsFrom(agent.cpu_model);
      startPoll();
    });

    onBeforeUnmount(() => clearInterval(poll.value));

    return {
      // reactive data
      processes,
      filter,
      total_ram,
      isPolling,
      pollInterval,
      loading,
      totalCpuUsage,
      totalRamUsage,
      threads,
      userFilter,
      userOptions,
      visibleProcesses,

      // non-reactive data
      columns,

      //methods
      getProcesses,
      killProcess,
      startPoll,
      stopPoll,
      pollIntervalChanged,
      bytes2Human,
      machineCpu,
    };
  },
};
</script>

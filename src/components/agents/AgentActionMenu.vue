<template>
  <q-list dense class="agent-action-menu" style="min-width: 220px">
    <!-- connect -->
    <q-item clickable v-close-popup @click="runTakeControl(agent.agent_id)">
      <q-item-section avatar><q-icon name="desktop_windows" /></q-item-section>
      <q-item-section>Take control</q-item-section>
    </q-item>
    <q-item
      clickable
      v-close-popup
      @click="runRemoteBackground(agent.agent_id, agent.plat)"
    >
      <q-item-section avatar><q-icon name="settings_remote" /></q-item-section>
      <q-item-section>Remote background</q-item-section>
    </q-item>
    <q-item clickable v-close-popup @click="launchWebVNC(agent.agent_id)">
      <q-item-section avatar><q-icon name="screen_share" /></q-item-section>
      <q-item-section>VNC</q-item-section>
    </q-item>

    <q-separator spaced />
    <!-- run -->
    <q-item clickable v-close-popup @click="showSendCommand(agent)">
      <q-item-section avatar><q-icon name="terminal" /></q-item-section>
      <q-item-section>Send command</q-item-section>
    </q-item>
    <q-item clickable v-close-popup @click="showRunScript(agent)">
      <q-item-section avatar><q-icon name="code" /></q-item-section>
      <q-item-section>Run script</q-item-section>
    </q-item>
    <q-item clickable :disable="favoriteScripts.length === 0">
      <q-item-section avatar><q-icon name="star_outline" /></q-item-section>
      <q-item-section>Run favourite script</q-item-section>
      <q-item-section side><q-icon name="chevron_right" /></q-item-section>
      <q-menu auto-close anchor="top end" self="top start">
        <q-list dense>
          <q-item
            v-for="script in favoriteScripts"
            :key="script.value"
            clickable
            v-close-popup
            @click="showRunScript(agent, script.value)"
          >
            <q-item-section>{{ script.label }}</q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-item>
    <q-item clickable :disable="urlActions.length === 0">
      <q-item-section avatar><q-icon name="open_in_new" /></q-item-section>
      <q-item-section>Run URL action</q-item-section>
      <q-item-section side><q-icon name="chevron_right" /></q-item-section>
      <q-menu auto-close anchor="top end" self="top start">
        <q-list dense>
          <q-item
            v-for="action in urlActions"
            :key="action.id"
            clickable
            v-close-popup
            @click="
              runURLAction({ agent_id: agent.agent_id, action: action.id })
            "
          >
            <q-item-section>{{ action.name }}</q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-item>

    <q-separator spaced />
    <!-- maintain -->
    <q-item clickable>
      <q-item-section avatar
        ><q-icon name="system_update_alt"
      /></q-item-section>
      <q-item-section>Patches</q-item-section>
      <q-item-section side><q-icon name="chevron_right" /></q-item-section>
      <q-menu auto-close anchor="top end" self="top start">
        <q-list dense>
          <q-item clickable @click="runPatchStatusScan(agent)">
            <q-item-section>Scan for updates</q-item-section>
          </q-item>
          <q-item clickable @click="installPatches(agent)">
            <q-item-section>Install approved updates now</q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-item>
    <q-item clickable v-close-popup @click="runChecks(agent)">
      <q-item-section avatar><q-icon name="fact_check" /></q-item-section>
      <q-item-section>Run checks</q-item-section>
    </q-item>
    <q-item clickable v-close-popup @click="toggleMaintenance(agent)">
      <q-item-section avatar><q-icon name="construction" /></q-item-section>
      <q-item-section>{{
        agent.maintenance_mode
          ? "Turn off maintenance mode"
          : "Turn on maintenance mode"
      }}</q-item-section>
    </q-item>
    <q-item clickable v-close-popup @click="showPolicyAdd(agent)">
      <q-item-section avatar><q-icon name="policy" /></q-item-section>
      <q-item-section>Assign automation policy</q-item-section>
    </q-item>
    <q-item
      v-if="
        $integrations &&
        $integrations.agentMenuIntegrations &&
        $integrations.agentMenuIntegrations.length > 0
      "
      clickable
    >
      <q-item-section avatar><q-icon name="analytics" /></q-item-section>
      <q-item-section>Reporting</q-item-section>
      <q-item-section side><q-icon name="chevron_right" /></q-item-section>
      <integrations-context-menu type="agent" :id="agent.agent_id" />
    </q-item>
    <q-item clickable v-close-popup @click="showPendingActionsModal(agent)">
      <q-item-section avatar><q-icon name="pending_actions" /></q-item-section>
      <q-item-section>Pending actions</q-item-section>
    </q-item>
    <q-item clickable v-close-popup @click="showEditAgent(agent.agent_id)">
      <q-item-section avatar><q-icon name="edit" /></q-item-section>
      <q-item-section>Edit agent</q-item-section>
    </q-item>

    <q-separator spaced />
    <!-- power -->
    <q-item clickable v-close-popup @click="wakeUp(agent)">
      <q-item-section avatar><q-icon name="bolt" /></q-item-section>
      <q-item-section>Wake up (WoL)</q-item-section>
    </q-item>
    <q-item clickable>
      <q-item-section avatar><q-icon name="restart_alt" /></q-item-section>
      <q-item-section>Reboot</q-item-section>
      <q-item-section side><q-icon name="chevron_right" /></q-item-section>
      <q-menu auto-close anchor="top end" self="top start">
        <q-list dense>
          <q-item clickable @click="rebootNow(agent)">
            <q-item-section>Now</q-item-section>
          </q-item>
          <q-item clickable @click="showRebootLaterModal(agent)">
            <q-item-section>Later…</q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-item>
    <q-item clickable v-close-popup @click="shutdown(agent)">
      <q-item-section avatar
        ><q-icon name="power_settings_new"
      /></q-item-section>
      <q-item-section>Shut down</q-item-section>
    </q-item>

    <q-separator spaced />
    <!-- repair and remove -->
    <q-item clickable v-close-popup @click="showAgentRecovery(agent)">
      <q-item-section avatar><q-icon name="healing" /></q-item-section>
      <q-item-section>Agent recovery</q-item-section>
    </q-item>
    <q-item
      clickable
      v-close-popup
      class="text-negative"
      @click="pingAgent(agent)"
    >
      <q-item-section avatar
        ><q-icon name="delete_outline" color="negative"
      /></q-item-section>
      <q-item-section>Remove agent</q-item-section>
    </q-item>
  </q-list>
</template>

<script>
// composition imports
import { ref, inject, onMounted } from "vue";
import { useStore } from "vuex";
import { useQuasar } from "quasar";
import { fetchURLActions, runURLAction } from "@/api/core";
import {
  editAgent,
  agentRebootNow,
  agentShutdown,
  sendAgentPing,
  removeAgent,
  runRemoteBackground,
  runTakeControl,
  runWebVNC,
  wakeUpWOL,
} from "@/api/agents";
import { runAgentUpdateScan, runAgentUpdateInstall } from "@/api/winupdates";
import { runAgentChecks } from "@/api/checks";
import { fetchScripts } from "@/api/scripts";
import { notifySuccess, notifyError } from "@/utils/notify";

// ui imports
import PendingActions from "@/components/logs/PendingActions.vue";
import AgentRecovery from "@/components/modals/agents/AgentRecovery.vue";
import PolicyAdd from "@/components/automation/modals/PolicyAdd.vue";
import RebootLater from "@/components/modals/agents/RebootLater.vue";
import EditAgent from "@/components/modals/agents/EditAgent.vue";
import SendCommand from "@/components/modals/agents/SendCommand.vue";
import RunScript from "@/components/modals/agents/RunScript.vue";
import IntegrationsContextMenu from "@/components/ui/IntegrationsContextMenu.vue";
import ConfirmYesDialog from "@/components/agents/ConfirmYesDialog.vue";

export default {
  name: "AgentActionMenu",
  components: {
    IntegrationsContextMenu,
  },
  props: {
    agent: !Object,
  },
  setup() {
    // setup quasar
    const $q = useQuasar();

    // setup vuex
    const store = useStore();

    const refreshDashboard = inject("refreshDashboard");

    const urlActions = ref([]);
    const favoriteScripts = ref([]);

    function showEditAgent(agent_id) {
      $q.dialog({
        component: EditAgent,
        componentProps: {
          agent_id: agent_id,
        },
      }).onOk(refreshDashboard);
    }

    function showPendingActionsModal(agent) {
      $q.dialog({
        component: PendingActions,
        componentProps: {
          agent: agent,
        },
      });
    }

    async function getURLActions() {
      try {
        urlActions.value = (await fetchURLActions())
          .filter((action) => action.action_type === "web")
          .sort((a, b) => a.name.localeCompare(b.name));
      } catch (e) {
        console.error(e);
      }
    }

    function showSendCommand(agent) {
      $q.dialog({
        component: SendCommand,
        componentProps: {
          agent: agent,
        },
      });
    }

    function showRunScript(agent, script = undefined) {
      $q.dialog({
        component: RunScript,
        componentProps: {
          agent,
          script,
        },
      });
    }

    async function getFavoriteScripts() {
      favoriteScripts.value = [];

      try {
        const data = await fetchScripts({
          showCommunityScripts: store.state.showCommunityScripts,
        });

        const scripts = data.filter((script) => !!script.favorite);

        favoriteScripts.value = scripts
          .map((script) => ({
            label: script.name,
            value: script.id,
            timeout: script.default_timeout,
            args: script.args,
          }))
          .sort((a, b) => a.label.localeCompare(b.label));
      } catch (e) {
        console.error(e);
      }
    }

    async function toggleMaintenance(agent) {
      let data = {
        maintenance_mode: !agent.maintenance_mode,
      };

      try {
        await editAgent(agent.agent_id, data);
        notifySuccess(
          `Maintenance mode was ${
            agent.maintenance_mode ? "disabled" : "enabled"
          } on ${agent.hostname}`,
        );
        store.commit("setRefreshSummaryTab", true);
        refreshDashboard();
      } catch (e) {
        console.error(e);
      }
    }

    async function runPatchStatusScan(agent) {
      try {
        await runAgentUpdateScan(agent.agent_id);
        notifySuccess(`Scan will be run shortly on ${agent.hostname}`);
      } catch (e) {
        console.error(e);
      }
    }

    async function installPatches(agent) {
      try {
        const data = await runAgentUpdateInstall(agent.agent_id);
        notifySuccess(data);
      } catch (e) {
        console.error(e);
      }
    }

    async function runChecks(agent) {
      try {
        const data = await runAgentChecks(agent.agent_id);
        notifySuccess(data);
      } catch (e) {
        console.error(e);
      }
    }

    async function wakeUp(agent) {
      try {
        const data = await wakeUpWOL(agent.agent_id);
        notifySuccess(data);
      } catch (e) {
        console.error(e);
      }
    }

    function showRebootLaterModal(agent) {
      $q.dialog({
        component: RebootLater,
        componentProps: {
          agent: agent,
        },
      }).onOk(refreshDashboard);
    }

    function launchWebVNC(agent_id) {
      $q.dialog({
        title: "VNC Server Port",
        message: "Enter the VNC server port:",
        prompt: {
          model: "5900",
          type: "text",
        },
        cancel: true,
        ok: { label: "Launch", color: "primary" },
        persistent: true,
      }).onOk((port) => {
        runWebVNC(agent_id, port);
      });
    }

    function rebootNow(agent) {
      $q.dialog({
        title: "Are you sure?",
        message: `Reboot ${agent.hostname} now`,
        cancel: true,
        persistent: true,
      }).onOk(async () => {
        $q.loading.show();
        try {
          await agentRebootNow(agent.agent_id);
          notifySuccess(`${agent.hostname} will now be restarted`);
          $q.loading.hide();
        } catch (e) {
          $q.loading.hide();
          console.error(e);
        }
      });
    }

    function shutdown(agent) {
      $q.dialog({
        component: ConfirmYesDialog,
        componentProps: {
          hostname: agent.hostname,
          actionVerb: "shutdown",
          title: "Confirm Shutdown",
          okLabel: "Shutdown",
          okColor: "negative",
        },
      }).onOk(async () => {
        $q.loading.show();
        try {
          await agentShutdown(agent.agent_id);
          notifySuccess(`${agent.hostname} will now be shutdown`);
          $q.loading.hide();
        } catch (e) {
          $q.loading.hide();
          console.error(e);
        }
      });
    }

    function showPolicyAdd(agent) {
      $q.dialog({
        component: PolicyAdd,
        componentProps: {
          type: "agent",
          object: agent,
        },
      }).onOk(refreshDashboard);
    }

    function showAgentRecovery(agent) {
      $q.dialog({
        component: AgentRecovery,
        componentProps: {
          agent: agent,
        },
      });
    }

    async function pingAgent(agent) {
      try {
        $q.loading.show();
        const data = await sendAgentPing(agent.agent_id);
        $q.loading.hide();
        if (data.status === "offline") {
          $q.dialog({
            title: "Agent offline",
            message: `${agent.hostname} cannot be contacted.
                  Would you like to continue with the uninstall?
                  If so, the agent will need to be manually uninstalled from the computer.`,
            cancel: { label: "No", color: "negative" },
            ok: { label: "Yes", color: "positive" },
            persistent: true,
          })
            .onOk(() => deleteAgent(agent))
            .onCancel(() => {
              return;
            });
        } else if (data.status === "online") {
          deleteAgent(agent);
        } else {
          notifyError("Something went wrong");
        }
      } catch (e) {
        $q.loading.hide();
        console.error(e);
      }
    }

    function deleteAgent(agent) {
      $q.dialog({
        component: ConfirmYesDialog,
        componentProps: {
          hostname: agent.hostname,
          actionVerb: "deletion",
          title: "Confirm Deletion",
          okLabel: "Uninstall",
          okColor: "negative",
        },
      }).onOk(async () => {
        try {
          const data = await removeAgent(agent.agent_id);
          notifySuccess(data);
          refreshDashboard(
            false /* clearTreeSelected */,
            true /* clearSubTable */,
          );
        } catch (e) {
          console.error(e);
        }
      });
    }

    onMounted(async () => {
      await getURLActions();
      await getFavoriteScripts();
    });

    return {
      // reactive data
      urlActions,
      favoriteScripts,

      // methods
      showEditAgent,
      showPendingActionsModal,
      runTakeControl,
      runRemoteBackground,
      getURLActions,
      runURLAction,
      showSendCommand,
      showRunScript,
      getFavoriteScripts,
      toggleMaintenance,
      runPatchStatusScan,
      installPatches,
      runChecks,
      showRebootLaterModal,
      rebootNow,
      shutdown,
      showPolicyAdd,
      showAgentRecovery,
      pingAgent,
      wakeUp,
      launchWebVNC,
    };
  },
};
</script>

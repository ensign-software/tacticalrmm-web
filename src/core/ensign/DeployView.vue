<template>
  <q-page class="fleet-page deploy-page column no-wrap" :style-fn="pageHeight">
    <header class="fleet-head row items-end no-wrap">
      <div class="col fleet-head__title">
        <h1 class="fleet-h1 ellipsis">Deploy application</h1>
        <div class="fleet-muted ellipsis">
          Upload a build once, then roll it out: test server, one server, then
          the rest.
        </div>
      </div>
      <div v-if="storage" class="deploy-storage" aria-label="Release storage">
        <div class="row items-baseline no-wrap q-gutter-x-xs">
          <span class="fleet-muted">Storage</span>
          <span class="fleet-mono"
            >{{ bytes(storage.usedBytes) }} of
            {{ bytes(storage.capBytes) }}</span
          >
        </div>
        <q-linear-progress
          :value="storage.usedBytes / storage.capBytes"
          :color="
            storage.usedBytes / storage.capBytes > 0.8 ? 'warning' : 'primary'
          "
          rounded
          size="6px"
        />
        <div class="fleet-muted text-caption">
          {{ bytes(storage.diskFreeBytes) }} free on the server
        </div>
      </div>
    </header>

    <div v-if="fatal" class="deploy-fatal q-pa-lg">
      <q-icon name="cloud_off" size="md" class="q-mr-sm" />{{ fatal }}
    </div>

    <template v-else>
      <div class="fleet-toolbar row items-center no-wrap">
        <div class="fleet-segment" role="tablist" aria-label="Deploy sections">
          <button
            v-for="t in tabs"
            :key="t.value"
            type="button"
            role="tab"
            :aria-selected="tab === t.value"
            class="fleet-segment__item"
            :class="{ 'fleet-segment__item--on': tab === t.value }"
            @click="tab = t.value"
          >
            {{ t.label }}
          </button>
        </div>
        <q-space />
        <q-btn
          flat
          dense
          no-caps
          icon="refresh"
          label="Refresh"
          :loading="loading"
          @click="loadAll"
        />
      </div>

      <div class="col scroll deploy-body">
        <!-- ============ DEPLOY ============ -->
        <section v-if="tab === 'deploy'" class="deploy-section">
          <q-card flat bordered class="deploy-card">
            <q-card-section>
              <div class="deploy-h2">New deployment</div>
              <div class="row q-col-gutter-md items-start">
                <q-select
                  v-model="newRelease"
                  class="col-12 col-md-6"
                  outlined
                  dense
                  :options="readyReleases"
                  option-value="id"
                  :option-label="(r: Release) => `${r.app} ${r.version}`"
                  label="Build"
                  emit-value
                  map-options
                  aria-label="Build"
                >
                  <template #option="scope">
                    <q-item v-bind="scope.itemProps">
                      <q-item-section>
                        <q-item-label
                          >{{ scope.opt.app }}
                          {{ scope.opt.version }}</q-item-label
                        >
                        <q-item-label caption
                          >{{ scope.opt.fileCount }} files ·
                          {{ bytes(scope.opt.totalBytes) }} · uploaded by
                          {{ scope.opt.createdBy }}
                          {{ when(scope.opt.createdAt) }}</q-item-label
                        >
                      </q-item-section>
                      <q-item-section v-if="scope.opt.requiresDrain" side>
                        <q-badge color="warning" text-color="dark"
                          >closes {{ scope.opt.app }}</q-badge
                        >
                      </q-item-section>
                    </q-item>
                  </template>
                  <template #no-option>
                    <q-item
                      ><q-item-section class="fleet-muted"
                        >No builds yet: upload one under Builds.</q-item-section
                      ></q-item
                    >
                  </template>
                </q-select>
              </div>
            </q-card-section>

            <q-card-section v-if="chosenRelease" class="q-pt-none">
              <div v-if="!candidateHosts.length" class="fleet-muted">
                No server has confirmed folders for
                {{ chosenRelease.app }}. Scan and confirm them under Server
                folders first.
              </div>
              <template v-else>
                <div class="fleet-muted q-mb-sm">
                  Servers with {{ chosenRelease.app }}
                </div>
                <q-list bordered separator class="rounded-borders">
                  <q-item
                    v-for="h in candidateHosts"
                    :key="h.agentId"
                    tag="label"
                    dense
                  >
                    <q-item-section side>
                      <q-checkbox
                        v-model="picked"
                        :val="h.agentId"
                        :disable="h.testHost && livePicked.length > 0"
                        :aria-label="h.hostname"
                      />
                    </q-item-section>
                    <q-item-section>
                      <q-item-label>
                        {{ h.hostname }}
                        <q-badge
                          v-if="h.testHost"
                          outline
                          color="primary"
                          class="q-ml-xs"
                          >test server · goes first</q-badge
                        >
                      </q-item-label>
                      <q-item-label caption class="fleet-mono">{{
                        h.folders.join("  ·  ")
                      }}</q-item-label>
                    </q-item-section>
                    <q-item-section side class="fleet-mono text-right">
                      {{ currentVersion(h) || "not scanned" }}
                    </q-item-section>
                  </q-item>
                </q-list>
                <div
                  v-if="livePicked.length > 1"
                  class="row items-center q-mt-md q-gutter-sm"
                >
                  <span>Wave 2 (one server):</span>
                  <q-select
                    v-model="secondWave"
                    dense
                    outlined
                    emit-value
                    map-options
                    :options="
                      livePicked.map((id) => ({
                        label: hostName(id),
                        value: id,
                      }))
                    "
                    style="min-width: 14rem"
                    aria-label="Wave 2 server"
                  />
                  <span class="fleet-muted">then wave 3: the rest</span>
                </div>
                <div
                  v-if="livePicked.length && !testPicked.length"
                  class="text-negative q-mt-sm"
                >
                  Tick the test server: it goes first.
                </div>
              </template>
            </q-card-section>

            <q-card-actions v-if="chosenRelease" align="right">
              <q-btn
                unelevated
                no-caps
                color="primary"
                label="Create deployment"
                :disable="!canCreate"
                :loading="creating"
                @click="createDeployment"
              />
            </q-card-actions>
          </q-card>

          <div v-if="openDeployments.length" class="deploy-h2 q-mt-lg">
            In progress
          </div>
          <q-card
            v-for="d in openDeployments"
            :key="d.id"
            flat
            bordered
            class="deploy-card q-mb-md"
          >
            <q-card-section class="row items-center no-wrap">
              <div class="col">
                <div class="text-subtitle1">
                  {{ d.release.app }} {{ d.release.version }}
                  <q-badge
                    v-if="d.release.requiresDrain"
                    color="warning"
                    text-color="dark"
                    class="q-ml-xs"
                    >closes {{ d.release.app }}</q-badge
                  >
                </div>
                <div class="fleet-muted text-caption">
                  Made by {{ d.createdBy }} {{ when(d.createdAt) }}
                </div>
              </div>
              <q-btn
                flat
                dense
                no-caps
                label="Cancel deployment"
                :disable="d.targets.some((t) => t.state === 'running')"
                @click="cancelDeployment(d)"
              />
            </q-card-section>
            <q-separator />
            <q-card-section
              v-for="w in d.waves"
              :key="w.wave"
              class="deploy-wave"
            >
              <div class="row items-center no-wrap q-mb-sm">
                <div class="col">
                  <span class="text-weight-medium"
                    >Wave {{ w.wave }}: {{ waveName(w.wave) }}</span
                  >
                  <span v-if="w.approvedAt" class="fleet-muted q-ml-sm"
                    >approved by {{ w.approvedBy }}
                    {{ when(w.approvedAt) }}</span
                  >
                  <span v-else-if="!w.canApprove" class="fleet-muted q-ml-sm"
                    >waits for wave {{ w.wave - 1 }} to finish</span
                  >
                </div>
                <q-btn
                  v-if="!w.approvedAt"
                  unelevated
                  no-caps
                  color="primary"
                  :label="`Approve and start wave ${w.wave}`"
                  :disable="!w.canApprove || busy.has(d.id)"
                  @click="approveAndStart(d, w.wave)"
                />
              </div>
              <q-list bordered separator class="rounded-borders">
                <q-item
                  v-for="t in d.targets.filter((x) => x.wave === w.wave)"
                  :key="t.id"
                >
                  <q-item-section>
                    <q-item-label>{{ t.hostname }}</q-item-label>
                    <q-item-label caption class="fleet-mono">{{
                      t.folders.join("  ·  ")
                    }}</q-item-label>
                    <q-item-label
                      v-if="t.report?.step || t.report?.error"
                      caption
                      :class="{ 'text-negative': t.report?.error }"
                      >{{ t.report?.error || t.report?.step }}</q-item-label
                    >
                    <q-item-label
                      v-for="f in folderOutcomes(t)"
                      :key="f.folder"
                      caption
                      >{{ f.folder }}: {{ f.state
                      }}<template v-if="f.changed || f.added || f.removed">
                        ({{ f.changed ?? 0 }} changed, {{ f.added ?? 0 }} added,
                        {{ f.removed ?? 0 }} removed)</template
                      ><template v-if="f.usersOnOld">
                        · {{ f.usersOnOld }} still on the old build until they
                        reopen it</template
                      ></q-item-label
                    >
                  </q-item-section>
                  <q-item-section side>
                    <div class="row items-center no-wrap q-gutter-x-sm">
                      <span
                        class="deploy-state"
                        :class="`deploy-state--${t.state}`"
                        >{{ stateLabel(t) }}</span
                      >
                      <q-spinner
                        v-if="t.state === 'running'"
                        size="1em"
                        color="primary"
                      />
                      <q-btn
                        v-if="
                          w.approvedAt &&
                          (t.state === 'pending' || t.state === 'failed')
                        "
                        flat
                        dense
                        no-caps
                        :label="t.state === 'failed' ? 'Try again' : 'Start'"
                        :disable="busy.has(t.id)"
                        @click="startOne(d, t)"
                      />
                      <q-btn
                        v-if="t.jobId && t.state !== 'running'"
                        flat
                        dense
                        no-caps
                        label="Roll back"
                        :disable="busy.has(t.id) || t.state === 'rolledback'"
                        @click="rollback(d, t)"
                      />
                      <q-btn
                        v-if="t.state === 'pending'"
                        flat
                        dense
                        round
                        size="sm"
                        icon="close"
                        :aria-label="`Remove ${t.hostname}`"
                        @click="removeTarget(d, t)"
                      />
                    </div>
                  </q-item-section>
                </q-item>
              </q-list>
            </q-card-section>
          </q-card>

          <div v-if="pastDeployments.length" class="deploy-h2 q-mt-lg">
            Finished
          </div>
          <q-list
            v-if="pastDeployments.length"
            bordered
            separator
            class="rounded-borders deploy-card"
          >
            <q-expansion-item
              v-for="d in pastDeployments"
              :key="d.id"
              dense
              :label="`${d.release.app} ${d.release.version}`"
              :caption="`${d.state === 'cancelled' ? 'Cancelled' : 'Finished'} · made by ${d.createdBy} ${when(d.createdAt)} · ${summary(d)}`"
            >
              <q-list dense class="q-pl-lg">
                <q-item v-for="t in d.targets" :key="t.id">
                  <q-item-section>{{ t.hostname }}</q-item-section>
                  <q-item-section side>
                    <div class="row items-center no-wrap q-gutter-x-sm">
                      <span
                        class="deploy-state"
                        :class="`deploy-state--${t.state}`"
                        >{{ stateLabel(t) }}</span
                      >
                      <q-btn
                        v-if="t.jobId && t.state === 'done'"
                        flat
                        dense
                        no-caps
                        label="Roll back"
                        :disable="busy.has(t.id)"
                        @click="rollback(d, t)"
                      />
                    </div>
                  </q-item-section>
                </q-item>
              </q-list>
            </q-expansion-item>
          </q-list>
        </section>

        <!-- ============ BUILDS ============ -->
        <section v-else-if="tab === 'builds'" class="deploy-section">
          <q-card flat bordered class="deploy-card">
            <q-card-section>
              <div class="deploy-h2">Upload a build</div>
              <div class="fleet-muted q-mb-md">
                A zip of one application's build output, exactly as it goes into
                the program folder. Every file is checked and fingerprinted
                here; files already stored are not kept twice.
              </div>
              <div class="row q-col-gutter-md">
                <q-select
                  v-model="up.app"
                  class="col-12 col-sm-6"
                  outlined
                  dense
                  :options="apps"
                  label="Application"
                  aria-label="Application"
                />
                <q-input
                  v-model.trim="up.version"
                  class="col-12 col-sm-6"
                  outlined
                  dense
                  label="Version"
                  hint="For example 66.1.0.124"
                  aria-label="Version"
                  :rules="[
                    (v: string) =>
                      !v || VERSION.test(v) || 'Letters, numbers, . _ - only',
                  ]"
                />
                <q-file
                  v-model="up.file"
                  class="col-12 col-sm-6"
                  outlined
                  dense
                  accept=".zip"
                  label="Build zip"
                  aria-label="Build zip"
                  clearable
                >
                  <template #prepend><q-icon name="folder_zip" /></template>
                </q-file>
                <q-input
                  v-model="up.notes"
                  class="col-12 col-sm-6"
                  outlined
                  dense
                  label="Notes (optional)"
                  maxlength="500"
                  aria-label="Notes"
                />
                <div class="col-12">
                  <q-toggle
                    v-model="up.requiresDrain"
                    label="This build can't run beside the old one (it closes Ensign for anyone using it)"
                  />
                  <div class="fleet-muted text-caption q-pl-xl">
                    Leave off for normal builds: users already in Ensign keep
                    the old build until they reopen it. Turn on when the build
                    changes shared data or adds libraries the old version would
                    pick up.
                  </div>
                </div>
              </div>
              <q-linear-progress
                v-if="uploading"
                class="q-mt-md"
                :value="upProgress"
                :indeterminate="upProgress >= 1"
                rounded
                size="6px"
              />
              <div
                v-if="uploading && upProgress >= 1"
                class="fleet-muted q-mt-xs"
              >
                Checking and fingerprinting the files…
              </div>
            </q-card-section>
            <q-card-actions align="right">
              <q-btn
                unelevated
                no-caps
                color="primary"
                label="Upload"
                :disable="!canUpload"
                :loading="uploading"
                @click="upload"
              />
            </q-card-actions>
          </q-card>

          <div class="deploy-h2 q-mt-lg">Builds</div>
          <q-list bordered separator class="rounded-borders deploy-card">
            <q-item v-if="!releases.length">
              <q-item-section class="fleet-muted">None yet.</q-item-section>
            </q-item>
            <q-expansion-item
              v-for="r in releases"
              :key="r.id"
              dense
              :label="`${r.app} ${r.version}`"
              :caption="buildCaption(r)"
              @show="loadFiles(r)"
            >
              <div class="q-px-lg q-pb-md">
                <div v-if="r.notes" class="q-mb-sm">{{ r.notes }}</div>
                <div v-if="r.templateCount" class="q-mb-sm">
                  This build includes {{ r.templateCount }} data template file{{
                    r.templateCount === 1 ? "" : "s"
                  }}, so it closes {{ r.app }} for anyone using it on each
                  server (after a warning) before installing.
                </div>
                <div v-if="r.dropped?.length" class="fleet-muted q-mb-sm">
                  Left out (data and settings files: each server keeps its own):
                  <span class="fleet-mono">{{ r.dropped.join(", ") }}</span>
                </div>
                <div
                  v-if="r.manifestSha256"
                  class="fleet-muted fleet-mono text-caption q-mb-sm"
                >
                  manifest {{ r.manifestSha256.slice(0, 16) }}…
                </div>
                <q-markup-table
                  v-if="files[r.id]"
                  flat
                  dense
                  bordered
                  class="deploy-files"
                >
                  <thead>
                    <tr>
                      <th class="text-left">File</th>
                      <th class="text-right">Size</th>
                      <th class="text-left">SHA-256</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="f in files[r.id]" :key="f.path">
                      <td class="fleet-mono">{{ f.path }}</td>
                      <td class="text-right">{{ bytes(f.size) }}</td>
                      <td class="fleet-mono fleet-muted">
                        {{ f.sha256.slice(0, 16) }}…
                      </td>
                    </tr>
                  </tbody>
                </q-markup-table>
              </div>
            </q-expansion-item>
          </q-list>
        </section>

        <!-- ============ SERVER FOLDERS ============ -->
        <section v-else-if="tab === 'folders'" class="deploy-section">
          <q-card flat bordered class="deploy-card">
            <q-card-section class="row items-center no-wrap">
              <div class="col">
                <div class="deploy-h2">Server folders</div>
                <div class="fleet-muted">
                  Which folders on each server hold which application. Scan,
                  check the guesses, then confirm once per server. Copies like
                  "Electrical - Copy" stay unassigned unless you choose
                  otherwise.
                </div>
              </div>
              <q-btn
                unelevated
                no-caps
                color="primary"
                icon="travel_explore"
                label="Scan online servers"
                :loading="scanningAll"
                :disable="!windowsAgents.length"
                @click="scanAll"
              />
            </q-card-section>
          </q-card>

          <q-card
            v-for="a in windowsAgents"
            :key="a.agent_id"
            flat
            bordered
            class="deploy-card q-mt-md"
          >
            <q-card-section class="row items-center no-wrap q-py-sm">
              <div class="col">
                <span class="text-weight-medium">{{ a.hostname }}</span>
                <q-badge
                  v-if="isTest(a.hostname)"
                  outline
                  color="primary"
                  class="q-ml-xs"
                  >test server</q-badge
                >
                <span class="fleet-muted q-ml-sm">{{
                  confirmedSummary(a.agent_id)
                }}</span>
              </div>
              <span v-if="a.status !== 'online'" class="fleet-muted q-mr-sm"
                >offline</span
              >
              <q-btn
                flat
                dense
                no-caps
                label="Scan"
                :loading="scans[a.agent_id]?.scanning"
                :disable="a.status !== 'online'"
                @click="scan(a)"
              />
            </q-card-section>
            <template v-if="scans[a.agent_id]?.done">
              <q-separator />
              <q-card-section
                v-if="scans[a.agent_id].error"
                class="text-negative"
              >
                {{ scans[a.agent_id].error }}
              </q-card-section>
              <q-card-section
                v-else-if="!scans[a.agent_id].folders.length"
                class="fleet-muted"
              >
                No Ensign program folders here.
              </q-card-section>
              <template v-else>
                <q-markup-table flat dense class="deploy-files">
                  <thead>
                    <tr>
                      <th class="text-left">Folder</th>
                      <th class="text-left">Installed</th>
                      <th class="text-left" style="width: 16rem">
                        Application
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="f in scans[a.agent_id].folders" :key="f.path">
                      <td class="fleet-mono">{{ f.path }}</td>
                      <td class="fleet-mono">
                        {{
                          f.version ||
                          (f.exeDate
                            ? `build of ${f.exeDate.slice(0, 10)}`
                            : "")
                        }}
                      </td>
                      <td>
                        <q-select
                          v-model="scans[a.agent_id].assign[f.path]"
                          dense
                          outlined
                          clearable
                          :options="apps"
                          placeholder="Not deployed to"
                          :aria-label="`Application for ${f.path}`"
                        />
                      </td>
                    </tr>
                  </tbody>
                </q-markup-table>
                <q-card-actions align="right">
                  <q-btn
                    unelevated
                    no-caps
                    color="primary"
                    label="Confirm folders"
                    :loading="scans[a.agent_id].saving"
                    @click="confirmFolders(a)"
                  />
                </q-card-actions>
              </template>
            </template>
          </q-card>
        </section>

        <!-- ============ HISTORY ============ -->
        <section v-else class="deploy-section">
          <q-markup-table
            flat
            bordered
            dense
            class="deploy-card deploy-history"
          >
            <thead>
              <tr>
                <th class="text-left">When</th>
                <th class="text-left">Who</th>
                <th class="text-left">What</th>
                <th class="text-left">Server</th>
                <th class="text-left">Detail</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(e, i) in history" :key="i">
                <td class="fleet-mono">{{ when(e.at) }}</td>
                <td>{{ e.by }}</td>
                <td>{{ eventLabel(e.kind) }}</td>
                <td>{{ e.hostname }}</td>
                <td class="fleet-muted">{{ eventDetail(e) }}</td>
              </tr>
              <tr v-if="!history.length">
                <td colspan="5" class="fleet-muted">Nothing yet.</td>
              </tr>
            </tbody>
          </q-markup-table>
        </section>
      </div>
    </template>
  </q-page>
</template>

<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from "vue";

// the layout does not scroll: give the page the viewport's height so its body (col scroll) does
const pageHeight = (offset: number, height: number) => ({
  height: `${height - offset}px`,
});
import { useQuasar } from "quasar";
import { fetchAgents } from "@/api/agents";
import { notifySuccess } from "@/utils/notify";
import { runSupportScript } from "./supportScripts";
import {
  bytes,
  releasesApi,
  ReleasesError,
  SCRIPT_DETECT_APPS,
  SCRIPT_RELEASE_STATUS,
  SCRIPT_ROLLBACK_RELEASE,
  SCRIPT_START_RELEASE,
  when,
  type DetectResult,
  type DetectedFolder,
  type Deployment,
  type FolderOutcome,
  type HistoryEvent,
  type HostApp,
  type HostReport,
  type Release,
  type ReleaseJob,
  type Storage,
  type Target,
} from "./releasesApi";

const $q = useQuasar();
const VERSION = /^[0-9A-Za-z][0-9A-Za-z._-]{0,39}$/;
const tabs = [
  { label: "Deploy", value: "deploy" },
  { label: "Builds", value: "builds" },
  { label: "Server folders", value: "folders" },
  { label: "History", value: "history" },
] as const;
type Tab = (typeof tabs)[number]["value"];
const tab = ref<Tab>("deploy");

const fatal = ref("");
const loading = ref(false);
const apps = ref<string[]>([]);
const testHosts = ref<string[]>([]);
const storage = ref<Storage | null>(null);
const releases = ref<Release[]>([]);
const deployments = ref<Deployment[]>([]);
const hostApps = ref<HostApp[]>([]);
const history = ref<HistoryEvent[]>([]);
const files = reactive<Record<string, Release["files"]>>({});

interface AgentRow {
  agent_id: string;
  hostname: string;
  plat: string;
  status: string;
}
const agents = ref<AgentRow[]>([]);
const windowsAgents = computed(() =>
  agents.value
    .filter((a) => a.plat === "windows")
    .sort((x, y) => x.hostname.localeCompare(y.hostname)),
);
const isTest = (h: string) => testHosts.value.includes(h.toLowerCase());

const asList = <T,>(v: T[] | T | null | undefined): T[] =>
  v == null ? [] : ([] as T[]).concat(v);

function fail(e: unknown, what: string) {
  const msg = e instanceof Error ? e.message : String(e);
  $q.notify({ type: "negative", message: `${what}: ${msg}`, timeout: 8000 });
}

async function loadAll() {
  loading.value = true;
  try {
    const [me, st, rel, dep, hosts, hist] = await Promise.all([
      releasesApi.me(),
      releasesApi.storage(),
      releasesApi.releases(),
      releasesApi.deployments(),
      releasesApi.hosts(),
      releasesApi.history(),
    ]);
    apps.value = me.apps;
    testHosts.value = me.testHosts.map((h) => h.toLowerCase());
    storage.value = st;
    releases.value = rel.items;
    deployments.value = dep.items;
    hostApps.value = hosts.items;
    history.value = hist.items;
    fatal.value = "";
    resumePolling();
  } catch (e) {
    if (
      e instanceof ReleasesError &&
      ["not_installed", "not_allowed"].includes(e.code)
    )
      fatal.value =
        e.code === "not_allowed"
          ? "Only Tactical administrators can deploy applications."
          : e.message;
    else fail(e, "Could not load");
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  await loadAll();
  try {
    // the full list: the short one (detail=false) has no platform or online status
    agents.value = ((await fetchAgents()) ?? []) as AgentRow[];
  } catch (e) {
    fail(e, "Could not list servers");
  }
});

// ---------------------------------------------------------------- builds
const up = reactive({
  app: null as string | null,
  version: "",
  notes: "",
  requiresDrain: false,
  file: null as File | null,
});
const uploading = ref(false);
const upProgress = ref(0);
const canUpload = computed(
  () => !!up.app && VERSION.test(up.version) && !!up.file && !uploading.value,
);

async function upload() {
  if (!up.app || !up.file) return;
  uploading.value = true;
  upProgress.value = 0;
  try {
    const r = await releasesApi.upload(
      up.file,
      {
        app: up.app,
        version: up.version,
        requiresDrain: up.requiresDrain,
        notes: up.notes,
      },
      (f) => (upProgress.value = f),
    );
    notifySuccess(
      `${r.app} ${r.version}: ${r.fileCount} files checked and stored` +
        (r.dropped.length
          ? `; left out ${r.dropped.length} data or settings file${r.dropped.length === 1 ? "" : "s"}`
          : "") +
        (r.templateCount
          ? `; includes data templates, so it closes ${r.app} for its users`
          : ""),
    );
    up.version = "";
    up.notes = "";
    up.file = null;
    up.requiresDrain = false;
    await loadAll();
  } catch (e) {
    fail(e, "Upload failed");
  } finally {
    uploading.value = false;
  }
}

function buildCaption(r: Release) {
  const parts = [];
  if (r.state === "ready")
    parts.push(`${r.fileCount} files`, bytes(r.totalBytes));
  else if (r.state === "failed") parts.push(`failed: ${r.error}`);
  else parts.push(r.state);
  if (r.templateCount) parts.push(`data templates: closes ${r.app}`);
  else if (r.requiresDrain) parts.push(`closes ${r.app}`);
  if (r.dropped?.length)
    parts.push(`${r.dropped.length} data or settings files left out`);
  parts.push(`by ${r.createdBy} ${when(r.createdAt)}`);
  return parts.join(" · ");
}

async function loadFiles(r: Release) {
  if (files[r.id] || r.state !== "ready") return;
  try {
    files[r.id] = (await releasesApi.release(r.id)).files ?? [];
  } catch (e) {
    fail(e, "Could not load the file list");
  }
}

// ---------------------------------------------------------------- server folders
interface Scan {
  scanning: boolean;
  done: boolean;
  saving: boolean;
  error: string;
  folders: DetectedFolder[];
  assign: Record<string, string | null>;
}
const scans = reactive<Record<string, Scan>>({});
const scanningAll = ref(false);

function guessApp(agentId: string, f: DetectedFolder): string | null {
  const confirmed = hostApps.value.find(
    (h) => h.agentId === agentId && h.folders.includes(f.path),
  );
  if (confirmed) return confirmed.app;
  if (f.app && apps.value.includes(f.app)) return f.app;
  const name = f.name || f.path.split("\\").pop() || "";
  const exact = apps.value.find((a) => a.toLowerCase() === name.toLowerCase());
  if (exact) return exact;
  if (/^C:\\EESData\\/i.test(f.path)) {
    const ees = apps.value.find(
      (a) => a.toLowerCase() === `ees ${name}`.toLowerCase(),
    );
    if (ees) return ees;
  }
  return null;
}

async function scan(a: AgentRow) {
  scans[a.agent_id] = {
    scanning: true,
    done: false,
    saving: false,
    error: "",
    folders: [],
    assign: {},
  };
  // the reactive copy, so the page follows the scan
  const s = scans[a.agent_id];
  try {
    const r = await runSupportScript<DetectResult>(
      a.agent_id,
      SCRIPT_DETECT_APPS,
      { hashes: false },
    );
    if (!r.ok) throw new Error(r.error || "The scan failed.");
    s.folders = asList(r.folders).sort((x, y) => x.path.localeCompare(y.path));
    for (const f of s.folders) s.assign[f.path] = guessApp(a.agent_id, f);
    // what is installed where keeps rollback targets from being cleaned up
    await releasesApi
      .recordInstalled(
        a.agent_id,
        a.hostname,
        s.folders.map((f) => ({ path: f.path, releaseId: f.releaseId })),
      )
      .catch(() => undefined);
  } catch (e) {
    s.error = e instanceof Error ? e.message : String(e);
  } finally {
    s.scanning = false;
    s.done = true;
  }
}

async function scanAll() {
  scanningAll.value = true;
  const queue = windowsAgents.value.filter((a) => a.status === "online");
  const worker = async () => {
    for (let a = queue.shift(); a; a = queue.shift()) await scan(a);
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  scanningAll.value = false;
}

function confirmedSummary(agentId: string) {
  const mine = hostApps.value.filter((h) => h.agentId === agentId);
  if (!mine.length) return "no folders confirmed";
  return `${mine.length} application${mine.length === 1 ? "" : "s"} confirmed`;
}

async function confirmFolders(a: AgentRow) {
  const s = scans[a.agent_id];
  const byApp: Record<string, string[]> = {};
  for (const [path, app] of Object.entries(s.assign))
    if (app) (byApp[app] ??= []).push(path);
  // apps confirmed before but with no folder now are cleared
  for (const h of hostApps.value.filter((x) => x.agentId === a.agent_id))
    byApp[h.app] ??= [];
  s.saving = true;
  try {
    for (const [app, folders] of Object.entries(byApp))
      await releasesApi.confirmFolders(a.agent_id, a.hostname, app, folders);
    hostApps.value = (await releasesApi.hosts()).items;
    notifySuccess(`${a.hostname}: folders confirmed`);
  } catch (e) {
    fail(e, "Could not save");
  } finally {
    s.saving = false;
  }
}

// ---------------------------------------------------------------- new deployment
const newRelease = ref<string | null>(null);
const picked = ref<string[]>([]);
const secondWave = ref<string | null>(null);
const creating = ref(false);
const readyReleases = computed(() =>
  releases.value.filter((r) => r.state === "ready"),
);
const chosenRelease = computed(
  () => releases.value.find((r) => r.id === newRelease.value) ?? null,
);
const candidateHosts = computed(() =>
  chosenRelease.value
    ? hostApps.value
        .filter((h) => h.app === chosenRelease.value?.app)
        .sort(
          (x, y) =>
            Number(y.testHost) - Number(x.testHost) ||
            x.hostname.localeCompare(y.hostname),
        )
    : [],
);
const hostName = (id: string) =>
  hostApps.value.find((h) => h.agentId === id)?.hostname ?? id;
const testPicked = computed(() =>
  picked.value.filter(
    (id) => candidateHosts.value.find((h) => h.agentId === id)?.testHost,
  ),
);
const livePicked = computed(() =>
  picked.value.filter((id) => !testPicked.value.includes(id)),
);
watch(newRelease, () => {
  // the test server is always included
  picked.value = candidateHosts.value
    .filter((h) => h.testHost)
    .map((h) => h.agentId);
  secondWave.value = null;
});
watch(livePicked, (live) => {
  if (live.length && !testPicked.value.length)
    picked.value = [
      ...picked.value,
      ...candidateHosts.value.filter((h) => h.testHost).map((h) => h.agentId),
    ];
  if (!secondWave.value || !live.includes(secondWave.value))
    secondWave.value = live[0] ?? null;
});
const canCreate = computed(
  () =>
    !!chosenRelease.value &&
    picked.value.length > 0 &&
    (livePicked.value.length === 0 || testPicked.value.length > 0) &&
    !creating.value,
);

function currentVersion(h: HostApp): string {
  const s = scans[h.agentId];
  if (!s?.done) return "";
  const v = h.folders
    .map((p) => s.folders.find((f) => f.path === p))
    .map(
      (f) =>
        f?.version || (f?.exeDate ? `build of ${f.exeDate.slice(0, 10)}` : "?"),
    );
  return [...new Set(v)].join(", ");
}

async function createDeployment() {
  if (!chosenRelease.value) return;
  creating.value = true;
  try {
    const d = await releasesApi.createDeployment(
      chosenRelease.value.id,
      picked.value,
      livePicked.value.length ? secondWave.value : null,
    );
    deployments.value = [d, ...deployments.value];
    newRelease.value = null;
    notifySuccess("Deployment made: approve wave 1 to start the test server");
  } catch (e) {
    fail(e, "Could not create the deployment");
  } finally {
    creating.value = false;
  }
}

// ---------------------------------------------------------------- running
const openDeployments = computed(() =>
  deployments.value.filter((d) => d.state === "open"),
);
const pastDeployments = computed(() =>
  deployments.value.filter((d) => d.state !== "open").slice(0, 15),
);
const busy = reactive(new Set<string>());
const pollers = new Map<string, ReturnType<typeof setTimeout>>();
const missed = new Map<string, number>();

function replace(d: Deployment) {
  const i = deployments.value.findIndex((x) => x.id === d.id);
  if (i >= 0) deployments.value[i] = d;
}

function waveName(w: number) {
  return w === 1 ? "test server" : w === 2 ? "one server" : "the rest";
}
function stateLabel(t: Target) {
  if (t.state === "running")
    return (
      {
        queued: "Queued",
        downloading: "Downloading",
        verifying: "Checking files",
        draining: "Closing Ensign",
        installing: "Installing",
      }[t.report?.state ?? ""] ?? "Starting"
    );
  return {
    pending: "Waiting",
    done: "Done",
    failed: "Failed",
    rolledback: "Rolled back",
  }[t.state];
}
function folderOutcomes(t: Target): FolderOutcome[] {
  const r = t.report as (HostReport & { folders?: unknown }) | null;
  return asList(r?.folders as FolderOutcome[] | FolderOutcome | undefined);
}
function summary(d: Deployment) {
  const done = d.targets.filter((t) => t.state === "done").length;
  return `${done} of ${d.targets.length} servers updated`;
}

const HOST_STATES = new Set([
  "queued",
  "downloading",
  "verifying",
  "draining",
  "installing",
  "done",
  "failed",
  "rolledback",
]);

function toReport(
  jobId: string,
  r: ReleaseJob | { ok: false; error: string },
): HostReport & { folders?: unknown } {
  if (!("jobId" in r) || !r.jobId)
    return {
      jobId,
      state: "failed",
      error: ("error" in r && r.error) || "The script gave no answer.",
    };
  return {
    jobId,
    state: HOST_STATES.has(r.state) ? r.state : "failed",
    step: r.step,
    error: r.error ?? undefined,
    installed: r.installed ?? undefined,
    // the outcome per folder, without the planned file lists (they can run to every file in the build)
    folders: asList(r.folders)
      .slice(0, 40)
      .map((f) => ({
        folder: f.folder,
        state: f.state,
        changed: f.changed,
        added: f.added,
        removed: f.removed,
        usersOnOld: f.usersOnOld,
        closed: f.closed,
        error: f.error,
      })),
  };
}

async function sendReport(d: Deployment, t: Target, report: HostReport) {
  try {
    const nd = await releasesApi.report(d.id, t.id, report);
    replace(nd);
    return nd;
  } catch (e) {
    fail(e, `${t.hostname}: could not record the result`);
  }
}

function poll(deploymentId: string, targetId: string, delay = 8000) {
  if (pollers.has(targetId)) return;
  pollers.set(
    targetId,
    setTimeout(async () => {
      pollers.delete(targetId);
      const d = deployments.value.find((x) => x.id === deploymentId);
      const t = d?.targets.find((x) => x.id === targetId);
      if (!d || !t || t.state !== "running" || !t.jobId) return;
      const r = await runSupportScript<ReleaseJob>(
        t.agentId,
        SCRIPT_RELEASE_STATUS,
        { jobId: t.jobId },
      ).catch((e: unknown) => ({
        ok: false as const,
        error: e instanceof Error ? e.message : String(e),
      }));
      if (!r.ok && !("jobId" in r) && !("state" in r)) {
        // no answer from the server: it may be briefly unreachable, so keep watching, but not for ever
        const misses = (missed.get(targetId) ?? 0) + 1;
        missed.set(targetId, misses);
        if (misses < 6) {
          poll(deploymentId, targetId, 20000);
          return;
        }
        await sendReport(d, t, {
          jobId: t.jobId,
          state: "failed",
          error: `No answer from ${t.hostname} about this job: ${r.error}`,
        });
        missed.delete(targetId);
        return;
      }
      missed.delete(targetId);
      const nd = await sendReport(d, t, toReport(t.jobId, r));
      const nt = nd?.targets.find((x) => x.id === targetId);
      if (nt?.state === "running") poll(deploymentId, targetId);
      else if (nd) refreshSide();
    }, delay),
  );
}

function resumePolling() {
  for (const d of deployments.value)
    for (const t of d.targets)
      if (t.state === "running" && t.jobId) poll(d.id, t.id, 1000);
}

async function refreshSide() {
  try {
    const [st, hist] = await Promise.all([
      releasesApi.storage(),
      releasesApi.history(),
    ]);
    storage.value = st;
    history.value = hist.items;
  } catch {
    /* the next refresh will catch up */
  }
}

async function runTarget(d: Deployment, t: Target) {
  busy.add(t.id);
  try {
    const s = await releasesApi.start(d.id, t.id);
    const tt = { ...t, jobId: s.input.jobId, state: "running" as const };
    replace({
      ...d,
      targets: d.targets.map((x) => (x.id === t.id ? tt : x)),
    });
    const r = await runSupportScript<ReleaseJob>(
      s.agentId,
      SCRIPT_START_RELEASE,
      s.input,
    ).catch((e: unknown) => ({
      ok: false as const,
      error: e instanceof Error ? e.message : String(e),
    }));
    const cur = deployments.value.find((x) => x.id === d.id) ?? d;
    const nd = await sendReport(cur, tt, toReport(s.input.jobId, r));
    if (nd?.targets.find((x) => x.id === t.id)?.state === "running")
      poll(d.id, t.id);
  } catch (e) {
    fail(e, `${t.hostname}: could not start`);
    await loadAll();
  } finally {
    busy.delete(t.id);
  }
}

function confirm(title: string, message: string, ok: string) {
  return new Promise<boolean>((resolve) =>
    $q
      .dialog({
        title,
        message,
        cancel: { flat: true, noCaps: true, label: "Cancel" },
        ok: { unelevated: true, noCaps: true, color: "primary", label: ok },
        persistent: true,
      })
      .onOk(() => resolve(true))
      .onCancel(() => resolve(false)),
  );
}

function drainNote(d: Deployment) {
  const r = d.release;
  if (r.templateCount)
    return ` This release will close users of ${r.app}: it includes data templates, so anyone using ${r.app} is warned, then closed after 10 minutes.`;
  return r.requiresDrain
    ? ` This release will close users of ${r.app}: anyone using it is warned, then closed after 10 minutes.`
    : ` Anyone already in ${r.app} keeps the old build until they reopen it.`;
}

async function approveAndStart(d: Deployment, wave: number) {
  const hosts = d.targets.filter((t) => t.wave === wave);
  const ok = await confirm(
    `Start wave ${wave}?`,
    `Install ${d.release.app} ${d.release.version} on ${hosts.map((t) => t.hostname).join(", ")}.` +
      drainNote(d),
    "Approve and start",
  );
  if (!ok) return;
  busy.add(d.id);
  try {
    replace(await releasesApi.approveWave(d.id, wave));
  } catch (e) {
    busy.delete(d.id);
    return fail(e, "Could not approve");
  }
  busy.delete(d.id);
  const cur = deployments.value.find((x) => x.id === d.id) ?? d;
  const queue = cur.targets.filter(
    (t) => t.wave === wave && t.state === "pending",
  );
  const worker = async () => {
    for (let t = queue.shift(); t; t = queue.shift())
      await runTarget(deployments.value.find((x) => x.id === d.id) ?? cur, t);
  };
  await Promise.all([worker(), worker(), worker()]);
}

async function startOne(d: Deployment, t: Target) {
  const ok = await confirm(
    `${t.state === "failed" ? "Try again" : "Start"} on ${t.hostname}?`,
    `Install ${d.release.app} ${d.release.version} into ${t.folders.join(", ")}.` +
      drainNote(d),
    t.state === "failed" ? "Try again" : "Start",
  );
  if (ok) await runTarget(d, t);
}

async function rollback(d: Deployment, t: Target) {
  const ok = await confirm(
    `Roll back ${t.hostname}?`,
    `Put back the files ${d.release.app} ${d.release.version} replaced in ${t.folders.join(", ")}.`,
    "Roll back",
  );
  if (!ok) return;
  busy.add(t.id);
  try {
    const s = await releasesApi.rollback(d.id, t.id);
    const r = await runSupportScript<ReleaseJob>(
      s.agentId,
      SCRIPT_ROLLBACK_RELEASE,
      s.input,
    ).catch((e: unknown) => ({
      ok: false as const,
      error: e instanceof Error ? e.message : String(e),
    }));
    const report = toReport(s.input.jobId, r);
    if (report.state !== "rolledback") report.state = "failed";
    await sendReport(
      deployments.value.find((x) => x.id === d.id) ?? d,
      t,
      report,
    );
    if (report.state === "rolledback")
      notifySuccess(`${t.hostname} rolled back`);
    else
      fail(
        new Error(report.error || "see the server's row"),
        `${t.hostname}: roll back failed`,
      );
    await loadAll();
  } catch (e) {
    fail(e, "Could not roll back");
  } finally {
    busy.delete(t.id);
  }
}

async function removeTarget(d: Deployment, t: Target) {
  try {
    replace(await releasesApi.remove(d.id, t.id));
  } catch (e) {
    fail(e, "Could not remove");
  }
}

async function cancelDeployment(d: Deployment) {
  const ok = await confirm(
    "Cancel this deployment?",
    "Servers already updated keep the new build (roll them back separately if needed). Nothing else will be started.",
    "Cancel deployment",
  );
  if (!ok) return;
  try {
    replace(await releasesApi.cancel(d.id));
  } catch (e) {
    fail(e, "Could not cancel");
  }
}

onBeforeUnmount(() => {
  for (const t of pollers.values()) clearTimeout(t);
  pollers.clear();
});

// ---------------------------------------------------------------- history
const EVENT_LABELS: Record<string, string> = {
  release_uploaded: "Build uploaded",
  release_failed: "Build refused",
  folders_confirmed: "Folders confirmed",
  deployment_created: "Deployment made",
  deployment_cancelled: "Deployment cancelled",
  wave_approved: "Wave approved",
  host_started: "Install started",
  host_done: "Installed",
  host_failed: "Install failed",
  host_rollback_requested: "Roll back started",
  host_rolledback: "Rolled back",
  host_removed: "Server removed",
  cleanup: "Clean-up",
};
const eventLabel = (k: string) => EVENT_LABELS[k] ?? k.replace(/_/g, " ");
function eventDetail(e: HistoryEvent): string {
  const d = e.detail as Record<string, unknown>;
  const rel = releases.value.find((r) => r.id === e.releaseId);
  const dep = deployments.value.find((x) => x.id === e.deploymentId);
  const name = rel
    ? `${rel.app} ${rel.version}`
    : dep
      ? `${dep.release.app} ${dep.release.version}`
      : d.app
        ? `${d.app} ${d.version ?? ""}`
        : "";
  const extra = [
    d.wave ? `wave ${d.wave}` : "",
    d.error ? String(d.error) : "",
    Array.isArray(d.folders) ? (d.folders as string[]).join(", ") : "",
    Array.isArray(d.retired) && d.retired.length
      ? `retired ${(d.retired as string[]).join(", ")}`
      : "",
  ].filter(Boolean);
  return [name.trim(), ...extra].filter(Boolean).join(" · ");
}
</script>

<style scoped lang="scss">
.deploy-body {
  padding: 16px 24px 32px;
}
.deploy-section {
  max-width: 1100px;
}
.deploy-h2 {
  font-size: 1rem;
  font-weight: 600;
  margin-bottom: 8px;
}
.deploy-storage {
  min-width: 13rem;
  text-align: right;
}
.deploy-fatal {
  display: flex;
  align-items: center;
}
.deploy-files td {
  white-space: nowrap;
}
.deploy-history td {
  vertical-align: top;
}
.deploy-state {
  font-size: 0.8rem;
  font-weight: 600;
  padding: 1px 8px;
  border-radius: 10px;
  border: 1px solid currentColor;
  white-space: nowrap;
}
.deploy-state--pending {
  opacity: 0.7;
}
.deploy-state--running {
  color: var(--q-primary);
}
.deploy-state--done {
  color: var(--q-positive);
}
.deploy-state--failed {
  color: var(--q-negative);
}
.deploy-state--rolledback {
  color: var(--q-warning);
}
</style>

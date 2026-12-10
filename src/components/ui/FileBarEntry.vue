<template>
  <q-item v-if="sidebar" clickable class="filebar-entry">
    <q-item-section v-if="icon" avatar>
      <q-icon :name="icon" size="xs" />
    </q-item-section>
    <q-item-section>{{ label }}</q-item-section>
    <q-item-section side>
      <q-icon name="chevron_right" size="xs" />
    </q-item-section>
    <slot />
  </q-item>
  <q-btn v-else size="md" dense no-caps flat :label="label">
    <slot />
  </q-btn>
</template>

<script setup lang="ts">
// One top-level FileBar menu: a button in the classic bar, a row with a
// fly-out in the sidebar. The menu itself is the default slot either way.
defineProps<{ label: string; icon?: string; sidebar?: boolean }>();
</script>

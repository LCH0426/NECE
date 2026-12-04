<script setup lang="ts">
import { EyeIcon, EyeOffIcon } from '@lucide/vue'

import UiButton from '@/components/ui/button/Button.vue'

defineProps<{ xuid: string }>()

const visible = ref(false)
</script>

<template>
  <div class="flex items-center gap-1">
    <span v-if="visible" class="font-mono text-xs">{{ xuid }}</span>
    <UiButton
      variant="ghost"
      size="icon"
      class="size-6"
      :title="visible ? '隐藏 XUID' : '显示 XUID'"
      @click="visible = !visible"
    >
      <component :is="visible ? EyeOffIcon : EyeIcon" class="size-3.5" />
    </UiButton>
  </div>
</template>

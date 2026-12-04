<script setup lang="ts">
import { useRouter } from 'vue-router'

import Loading from '@/components/loading.vue'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const authStore = useAuthStore()
router.push({ path: authStore.isAdmin ? '/dashboard' : '/players/profile' })
</script>

<template>
  <div class="flex items-center justify-center w-screen h-screen">
    <Loading />
  </div>
</template>

<route lang="yaml">
meta:
  layout: false
</route>

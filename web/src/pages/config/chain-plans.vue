<script setup lang="ts">
import { RefreshCwIcon, SaveIcon } from '@lucide/vue'
import { toast } from 'vue-sonner'

import { BasicPage } from '@/components/global-layout'
import { usePlayerApi } from '@/services/api/player.api'

const { getChainPlanConfig, updateChainPlanConfig } = usePlayerApi()

const PLAN_KEYS = ['free', 'lite', 'standard', 'pro', 'max', 'ultra']
const PLAN_LABELS: Record<string, string> = {
  free: 'Free',
  lite: 'Lite',
  standard: 'Standard',
  pro: 'Pro',
  max: 'Max',
  ultra: 'Ultra',
}

const loading = ref(true)
const saving = ref(false)
const form = ref<Record<string, { price: number, dailyLimit: number, duration: number }>>({})

async function fetchConfig() {
  loading.value = true
  try {
    const res = await getChainPlanConfig()
    if (res.code === 200) {
      const next: Record<string, { price: number, dailyLimit: number, duration: number }> = {}
      for (const key of PLAN_KEYS) {
        const item = res.data?.[key]
        next[key] = {
          price: Number(item?.price) || 0,
          dailyLimit: Number(item?.dailyLimit) || 0,
          duration: Number(item?.duration) || 0,
        }
      }
      form.value = next
    }
    else {
      toast.error(res.msg || '获取套餐配置失败')
    }
  }
  catch {
    toast.error('获取套餐配置失败')
  }
  finally {
    loading.value = false
  }
}

function limitRatio(key: string): string {
  if (key === 'ultra')
    return '无限'
  if (key === 'lite')
    return '1×'
  const base = form.value.lite?.dailyLimit || 0
  const cur = form.value[key]?.dailyLimit || 0
  if (!base)
    return '-'
  const ratio = cur / base
  return `${Number.isInteger(ratio) ? ratio : ratio.toFixed(2)}×`
}

function priceRatio(key: string): string {
  if (key === 'free')
    return '-'
  if (key === 'lite')
    return '1×'
  const base = form.value.lite?.price || 0
  const cur = form.value[key]?.price || 0
  if (!base)
    return '-'
  const ratio = cur / base
  return `${Number.isInteger(ratio) ? ratio : ratio.toFixed(2)}×`
}

async function save() {
  const payload: Record<string, { price: number, dailyLimit: number }> = {}
  for (const key of PLAN_KEYS) {
    const item = form.value[key]
    if (!item)
      continue
    const price = Math.floor(Number(item.price))
    const limit = Math.floor(Number(item.dailyLimit))
    if (!Number.isFinite(price) || price < 0) {
      toast.error(`${PLAN_LABELS[key]} 的价格无效`)
      return
    }
    if (key !== 'ultra' && (!Number.isFinite(limit) || limit < 0)) {
      toast.error(`${PLAN_LABELS[key]} 的额度无效`)
      return
    }
    payload[key] = { price, dailyLimit: key === 'ultra' ? 0 : limit }
  }
  saving.value = true
  try {
    const res = await updateChainPlanConfig(payload)
    if (res.code === 200) {
      toast.success('套餐配置已保存')
      await fetchConfig()
    }
    else {
      toast.error(res.msg || '保存失败')
    }
  }
  catch (error: any) {
    toast.error(error?.data?.msg || '保存失败')
  }
  finally {
    saving.value = false
  }
}

onMounted(() => {
  fetchConfig()
})
</script>

<template>
  <BasicPage title="套餐配置" description="配置 Block ++ 各档套餐的价格与每日额度，保存后立即生效" sticky>
    <template #actions>
      <div class="flex flex-wrap items-center gap-2">
        <UiButton variant="outline" size="sm" :disabled="loading" @click="fetchConfig">
          <RefreshCwIcon class="size-4 mr-1" />
          刷新
        </UiButton>
        <UiButton size="sm" :disabled="saving || loading" @click="save">
          <SaveIcon class="size-4 mr-1" />
          {{ saving ? '保存中...' : '保存' }}
        </UiButton>
      </div>
    </template>

    <div v-if="loading" class="flex items-center justify-center py-12">
      <UiSpinner class="size-6" />
    </div>
    <div v-else class="border rounded-lg overflow-x-auto">
      <div class="grid grid-cols-[100px_1fr_80px_1fr_80px] items-center gap-3 px-4 py-3 border-b text-xs font-medium text-muted-foreground bg-muted/40 min-w-[520px]">
        <span>套餐</span>
        <span>每日额度</span>
        <span>额度倍数</span>
        <span>价格</span>
        <span>价格倍数</span>
      </div>
      <div
        v-for="key in PLAN_KEYS"
        :key="key"
        class="grid grid-cols-[100px_1fr_80px_1fr_80px] items-center gap-3 px-4 py-3 border-b last:border-b-0 min-w-[520px]"
      >
        <span class="text-sm font-medium">{{ PLAN_LABELS[key] }}</span>
        <span v-if="key === 'ultra'" class="text-sm text-muted-foreground">无限</span>
        <UiInput v-else v-model="form[key].dailyLimit" type="number" :min="0" />
        <span class="text-xs text-muted-foreground">{{ limitRatio(key) }}</span>
        <UiInput v-model="form[key].price" type="number" :min="0" />
        <span class="text-xs text-muted-foreground">{{ priceRatio(key) }}</span>
      </div>
    </div>
  </BasicPage>
</template>

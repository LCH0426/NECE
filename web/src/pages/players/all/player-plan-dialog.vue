<script setup lang="ts">
import { toast } from 'vue-sonner'

import type { IChainPlanData, IPlayer } from '@/services/api/player.api'

import { usePlayerApi } from '@/services/api/player.api'

const props = defineProps<{
  player: IPlayer
  open: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  'success': []
}>()

const { getChainPlan, updateChainPlan } = usePlayerApi()

const PLAN_LABELS: Record<string, string> = {
  free: 'Free',
  lite: 'Lite',
  standard: 'Standard',
  pro: 'Pro',
  max: 'Max',
  ultra: 'Ultra',
}

const loading = ref(false)
const saving = ref(false)
const errorMsg = ref('')
const result = ref('')

const planData = ref<IChainPlanData | null>(null)
const action = ref<'grant' | 'upgrade' | 'extend'>('grant')
const selectedPlan = ref('lite')
const days = ref(7)
const sendMail = ref(true)
const mailContent = ref('')
const mailTouched = ref(false)

const currentPlan = computed(() => planData.value?.plan || 'free')
const canExtend = computed(() => currentPlan.value !== 'free' && currentPlan.value !== 'ultra')

const planOptions = computed(() => {
  const plans = planData.value?.plans || {}
  return ['lite', 'standard', 'pro', 'max', 'ultra']
    .filter(key => key === 'ultra' || plans[key])
    .map((key) => {
      if (key === 'ultra')
        return { value: key, label: 'Ultra（永久有效，额度不限）' }
      const p = plans[key]
      return { value: key, label: `${PLAN_LABELS[key]}（每日 ${p?.dailyLimit ?? '-'}，默认 ${p?.duration ?? '-'} 天）` }
    })
})

function formatTime(ms: number): string {
  if (!ms)
    return '-'
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const currentExpireText = computed(() => {
  if (!planData.value)
    return '-'
  if (currentPlan.value === 'ultra')
    return '永久有效'
  if (currentPlan.value === 'free')
    return '-'
  return formatTime(planData.value.expireTime)
})

const estimatedExpireText = computed(() => {
  if (selectedPlan.value === 'ultra')
    return '永久有效'
  const base = action.value === 'extend' && planData.value?.expireTime && planData.value.expireTime > Date.now()
    ? planData.value.expireTime
    : Date.now()
  return formatTime(base + Number(days.value || 0) * 24 * 60 * 60 * 1000)
})

function buildMail(): string {
  const name = PLAN_LABELS[selectedPlan.value] || selectedPlan.value
  const expire = estimatedExpireText.value
  if (action.value === 'extend')
    return `您的 Block ++ 套餐已延长 ${days.value} 天，当前到期时间：${expire}。`
  if (action.value === 'upgrade') {
    return selectedPlan.value === 'ultra'
      ? `您的 Block ++ 套餐已升级为 ${name}，永久有效。`
      : `您的 Block ++ 套餐已升级为 ${name}，有效期 ${days.value} 天，到期时间：${expire}。`
  }
  return selectedPlan.value === 'ultra'
    ? `您的 Block ++ 套餐已发放为 ${name}，永久有效。`
    : `您的 Block ++ 套餐已发放为 ${name}，有效期 ${days.value} 天，到期时间：${expire}。`
}

function refreshMail() {
  if (!mailTouched.value)
    mailContent.value = buildMail()
}

watch([action, selectedPlan, days, () => planData.value?.expireTime], refreshMail)

watch(selectedPlan, (val) => {
  if (val !== 'ultra') {
    const duration = planData.value?.plans?.[val]?.duration
    if (duration)
      days.value = duration
  }
})

async function fetchPlan() {
  if (!props.player?.xuid)
    return
  loading.value = true
  errorMsg.value = ''
  try {
    const res = await getChainPlan(props.player.xuid)
    if (res.code === 200) {
      planData.value = res.data
      if (res.data.plan && res.data.plan !== 'free' && res.data.plan !== 'ultra') {
        selectedPlan.value = res.data.plan
        action.value = 'extend'
      }
      else {
        action.value = 'grant'
      }
      if (!mailTouched.value)
        mailContent.value = buildMail()
    }
    else {
      errorMsg.value = res.msg || '获取套餐信息失败'
    }
  }
  catch {
    errorMsg.value = '获取套餐信息失败'
  }
  finally {
    loading.value = false
  }
}

async function handleSubmit() {
  if (!props.player?.xuid)
    return
  errorMsg.value = ''
  result.value = ''
  const dayCount = Math.floor(Number(days.value))
  const needDays = action.value === 'extend' || selectedPlan.value !== 'ultra'
  if (needDays && (!Number.isFinite(dayCount) || dayCount < 1 || dayCount > 3650)) {
    errorMsg.value = '天数需在 1-3650 之间'
    return
  }
  saving.value = true
  try {
    const res = await updateChainPlan(props.player.xuid, {
      action: action.value,
      plan: action.value === 'extend' ? undefined : selectedPlan.value,
      days: needDays ? dayCount : undefined,
      sendMail: sendMail.value,
      mailContent: sendMail.value ? mailContent.value : undefined,
    })
    if (res.code === 200) {
      const planName = PLAN_LABELS[res.data.plan] || res.data.plan
      result.value = `操作成功：${planName}${res.data.mailSent ? '，邮件已发送' : ''}`
      toast.success(result.value)
      emit('success')
      await fetchPlan()
    }
    else {
      errorMsg.value = res.msg || '操作失败'
    }
  }
  catch (error: any) {
    errorMsg.value = error?.data?.msg || '操作失败'
  }
  finally {
    saving.value = false
  }
}

function handleClose() {
  emit('update:open', false)
}


watch(() => props.open, (val) => {
  if (val) {
    mailTouched.value = false
    result.value = ''
    errorMsg.value = ''
    sendMail.value = true
    action.value = canExtend.value ? 'extend' : 'grant'
    fetchPlan()
  }
  else {
    planData.value = null
  }
}, { immediate: true })
</script>

<template>
  <UiDialog :open="open" @update:open="handleClose">
    <UiDialogContent class="sm:max-w-[520px]">
      <UiDialogHeader>
        <UiDialogTitle>套餐配置</UiDialogTitle>
        <UiDialogDescription>
          配置玩家 {{ player.name }} 的 Block ++ 套餐
        </UiDialogDescription>
      </UiDialogHeader>

      <div v-if="loading" class="flex items-center justify-center py-10">
        <UiSpinner class="size-5" />
      </div>

      <div v-else class="space-y-4 py-2">
        <div class="rounded-lg border p-3 text-sm space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-muted-foreground">当前套餐</span>
            <span class="font-medium">{{ PLAN_LABELS[currentPlan] || currentPlan }}</span>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-muted-foreground">到期时间</span>
            <span class="font-mono text-xs">{{ currentExpireText }}</span>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-muted-foreground">今日用量</span>
            <span class="font-mono text-xs">{{ planData?.dailyUsed ?? 0 }}</span>
          </div>
        </div>

        <div class="space-y-2">
          <label class="text-sm font-medium">操作类型</label>
          <UiSelect v-model="action">
            <UiSelectTrigger>
              <UiSelectValue />
            </UiSelectTrigger>
            <UiSelectContent>
              <UiSelectItem value="grant">
                发放套餐
              </UiSelectItem>
              <UiSelectItem value="upgrade">
                升级套餐
              </UiSelectItem>
              <UiSelectItem value="extend" :disabled="!canExtend">
                延长套餐
              </UiSelectItem>
            </UiSelectContent>
          </UiSelect>
          <p v-if="action === 'extend' && !canExtend" class="text-xs text-muted-foreground">
            当前套餐无法延长（Free 请先发放，Ultra 永久有效）
          </p>
        </div>

        <div v-if="action !== 'extend'" class="space-y-2">
          <label class="text-sm font-medium">选择套餐</label>
          <UiSelect v-model="selectedPlan">
            <UiSelectTrigger>
              <UiSelectValue />
            </UiSelectTrigger>
            <UiSelectContent>
              <UiSelectItem v-for="item in planOptions" :key="item.value" :value="item.value">
                {{ item.label }}
              </UiSelectItem>
            </UiSelectContent>
          </UiSelect>
        </div>

        <div class="space-y-2">
          <label class="text-sm font-medium">天数</label>
          <UiInput
            v-model="days"
            type="number"
            :min="1"
            :max="3650"
            :disabled="action !== 'extend' && selectedPlan === 'ultra'"
            placeholder="请输入天数"
          />
          <p class="text-xs text-muted-foreground">
            预计到期：{{ estimatedExpireText }}
          </p>
        </div>

        <div class="space-y-2 rounded-lg border p-3">
          <div class="flex items-center gap-2">
            <UiCheckbox
              :model-value="sendMail"
              @update:model-value="(v: any) => { sendMail = !!v }"
            />
            <span class="text-sm font-medium">同时发送邮件通知</span>
          </div>
          <UiTextarea
            v-if="sendMail"
            v-model="mailContent"
            :rows="4"
            placeholder="邮件内容"
            @update:model-value="mailTouched = true"
          />
        </div>

        <div v-if="errorMsg" class="text-sm text-destructive">
          {{ errorMsg }}
        </div>
        <div v-if="result" class="rounded-md bg-muted p-3 text-sm">
          {{ result }}
        </div>
      </div>

      <UiDialogFooter>
        <UiButton variant="outline" @click="handleClose">
          关闭
        </UiButton>
        <UiButton :disabled="saving || loading" @click="handleSubmit">
          {{ saving ? '处理中...' : '确认' }}
        </UiButton>
      </UiDialogFooter>
    </UiDialogContent>
  </UiDialog>

  
</template>

<script setup lang="ts">
import { CrosshairIcon, FilterIcon, MapPinIcon, MaximizeIcon, MinimizeIcon, PlusIcon, UsersIcon, XIcon } from '@lucide/vue'
import { toast } from 'vue-sonner'

import type { IOnlinePlayer, IPlayer } from '@/services/api/player.api'
import type { IMapConfig, IMapLandmarks, IMapMeta } from '@/services/api/map.api'

import { BasicPage } from '@/components/global-layout'
import { cn } from '@/lib/utils'
import { useMapApi } from '@/services/api/map.api'
import { usePlayerApi } from '@/services/api/player.api'
import { useAuthStore } from '@/stores/auth'

const { getMapConfig, getMapMeta, getMapLandmarks, triggerMapRender, getMapSettings, updateMapSettings } = useMapApi()
const { getPlayers, getOnlinePlayers } = usePlayerApi()
const authStore = useAuthStore()

const config = ref<IMapConfig | null>(null)
const meta = ref<IMapMeta | null>(null)
const rendering = ref(false)
const mapRef = ref<{ locate: (x: number, z: number) => void, focus: (x: number, z: number) => void, updateSize: () => void } | null>(null)
const mapBox = ref<HTMLElement | null>(null)
const mapHeight = ref(0)
const isFullscreen = ref(false)
const locateX = ref('')
const locateZ = ref('')
const currentDim = ref('overworld')
const landmarks = ref<IMapLandmarks>({ available: false, homes: [], lands: [], warps: [] })
const showHomes = ref(true)
const showLands = ref(true)
const showWarps = ref(true)
const playerFilter = ref('')
const filterDialogOpen = ref(false)
const filterSearch = ref('')
const filterLoading = ref(false)
const filterPlayers = ref<IPlayer[]>([])
const filterSelected = ref<IPlayer | null>(null)
const onlinePlayers = ref<IOnlinePlayer[]>([])
const onlineLoading = ref(false)

const dimensions = [
  { value: 'overworld', label: '主世界' },
  { value: 'nether', label: '地狱' },
  { value: 'end', label: '末地' },
]

const settingsDialogOpen = ref(false)
const settingsLoading = ref(false)
const settingsSaving = ref(false)
const settingsForm = reactive({
  autoRenderEnabled: true,
  scheduleMode: 'interval' as 'interval' | 'fixed',
  intervalMinutes: 120,
  fixedTimes: [] as { hour: string, minute: string }[],
  chunkProcessors: 0,
})

const hourOptions = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const minuteOptions = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))

const mapBoxClass = computed(() => cn(
  'border rounded-lg overflow-hidden bg-muted/20 relative',
  isFullscreen.value
    ? 'fixed inset-0 z-50 rounded-none border-0 bg-background'
    : 'h-[60vh]',
))

async function fetchConfig() {
  try {
    const res = await getMapConfig()
    if (res.code === 200)
      config.value = res.data
  }
  catch {}
}

async function fetchMeta() {
  try {
    const res = await getMapMeta(currentDim.value)
    if (res.code === 200)
      meta.value = res.data
  }
  catch {}
}

async function fetchLandmarks() {
  try {
    const res = await getMapLandmarks(
      currentDim.value,
      authStore.isAdmin && playerFilter.value.trim() ? playerFilter.value.trim() : undefined,
    )
    if (res.code === 200) {
      landmarks.value = res.data
      return
    }
  }
  catch {}
  landmarks.value = { available: false, homes: [], lands: [], warps: [] }
}

async function loadFilterPlayers() {
  filterLoading.value = true
  try {
    const res = await getPlayers({ search: filterSearch.value.trim(), page: 1, pageSize: 20 })
    if (res.code === 200)
      filterPlayers.value = res.data.players || []
    else
      filterPlayers.value = []
  }
  catch {
    filterPlayers.value = []
  }
  finally {
    filterLoading.value = false
  }
}

function openFilterDialog() {
  filterSearch.value = playerFilter.value
  filterSelected.value = null
  filterDialogOpen.value = true
  loadFilterPlayers()
}

function applyFilter() {
  playerFilter.value = filterSelected.value ? filterSelected.value.name : filterSearch.value.trim()
  filterDialogOpen.value = false
}

function clearFilter() {
  playerFilter.value = ''
  filterSearch.value = ''
  filterSelected.value = null
  filterDialogOpen.value = false
}

async function loadOnlinePlayers() {
  onlineLoading.value = true
  try {
    const res = await getOnlinePlayers()
    onlinePlayers.value = res.code === 200 ? (res.data.players || []) : []
  }
  catch {
    onlinePlayers.value = []
  }
  finally {
    onlineLoading.value = false
  }
}

function dimensionLabel(dim: number) {
  return dim === 1 ? '地狱' : dim === 2 ? '末地' : '主世界'
}

async function gotoPlayer(player: IOnlinePlayer) {
  if (!player.position)
    return
  const dim = player.dimension === 1 ? 'nether' : player.dimension === 2 ? 'end' : 'overworld'
  if (dim !== currentDim.value) {
    currentDim.value = dim
    meta.value = null
    await Promise.all([fetchMeta(), fetchLandmarks()])
    await nextTick()
  }
  mapRef.value?.focus(player.position.x, player.position.z)
}

async function switchDim(dim: string) {
  if (dim === currentDim.value)
    return
  currentDim.value = dim
  meta.value = null
  await Promise.all([fetchMeta(), fetchLandmarks()])
  await nextTick()
  mapRef.value?.updateSize()
}

async function refreshAll() {
  await Promise.all([fetchConfig(), fetchMeta(), fetchLandmarks()])
}

function locate(x: number, z: number) {
  mapRef.value?.locate(x, z)
}

function locateInput() {
  const x = Number(locateX.value)
  const z = Number(locateZ.value)
  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    toast.error('请输入有效的 X / Z 坐标')
    return
  }
  locate(x, z)
}

function focusLandmark(x: number, z: number) {
  mapRef.value?.focus(x, z)
}

function updateMapHeight() {
  if (isFullscreen.value || !mapBox.value)
    return
  const absTop = mapBox.value.getBoundingClientRect().top + window.scrollY
  mapHeight.value = Math.max(240, window.innerHeight - absTop - 16)
}

async function toggleFullscreen() {
  isFullscreen.value = !isFullscreen.value
  document.body.classList.toggle('map-fullscreen', isFullscreen.value)
  document.body.style.overflow = isFullscreen.value ? 'hidden' : ''
  await nextTick()
  if (!isFullscreen.value)
    updateMapHeight()
  mapRef.value?.updateSize()
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && isFullscreen.value)
    toggleFullscreen()
}

async function handleRender(force = false) {
  rendering.value = true
  try {
    const res = await triggerMapRender(force)
    if (res.code === 200) {
      toast.success(res.msg || '已开始渲染')
      await fetchConfig()
    }
    else {
      toast.error(res.msg || '触发渲染失败')
    }
  }
  catch (error: any) {
    toast.error(error?.data?.msg || '触发渲染失败')
  }
  finally {
    rendering.value = false
  }
}

async function openSettings() {
  settingsDialogOpen.value = true
  settingsLoading.value = true
  try {
    const res = await getMapSettings()
    if (res.code === 200) {
      settingsForm.autoRenderEnabled = res.data.autoRenderEnabled !== false
      settingsForm.scheduleMode = res.data.scheduleMode === 'fixed' ? 'fixed' : 'interval'
      settingsForm.intervalMinutes = Number(res.data.intervalMinutes) || 120
      settingsForm.fixedTimes = Array.isArray(res.data.fixedTimes)
        ? res.data.fixedTimes.map(t => ({ hour: String(t).slice(0, 2), minute: String(t).slice(3, 5) }))
        : []
      settingsForm.chunkProcessors = Number(res.data.chunkProcessors) || 0
    }
    else {
      toast.error(res.msg || '获取地图设置失败')
    }
  }
  catch {
    toast.error('获取地图设置失败')
  }
  finally {
    settingsLoading.value = false
  }
}

function addFixedTime() {
  settingsForm.fixedTimes.push({ hour: '04', minute: '00' })
}

function removeFixedTime(index: number) {
  settingsForm.fixedTimes.splice(index, 1)
}

async function saveSettings() {
  const fixedTimes = settingsForm.fixedTimes
    .map(t => `${t.hour}:${t.minute}`)
    .filter(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))
  if (settingsForm.autoRenderEnabled && settingsForm.scheduleMode === 'fixed' && fixedTimes.length === 0) {
    toast.error('请至少添加一个固定时间')
    return
  }
  settingsSaving.value = true
  try {
    const res = await updateMapSettings({
      autoRenderEnabled: settingsForm.autoRenderEnabled,
      scheduleMode: settingsForm.scheduleMode,
      intervalMinutes: Math.max(5, Math.min(10080, Math.floor(Number(settingsForm.intervalMinutes) || 120))),
      fixedTimes,
      chunkProcessors: Math.max(0, Math.min(256, Math.floor(Number(settingsForm.chunkProcessors) || 0))),
    })
    if (res.code === 200) {
      toast.success('地图设置已保存')
      settingsDialogOpen.value = false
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
    settingsSaving.value = false
  }
}

watch(() => config.value?.lastRender, (val, old) => {
  if (val && val !== old)
    fetchMeta()
})

let filterTimer: ReturnType<typeof setTimeout> | null = null
let searchTimer: ReturnType<typeof setTimeout> | null = null

watch(playerFilter, () => {
  if (!authStore.isAdmin)
    return
  if (filterTimer)
    clearTimeout(filterTimer)
  filterTimer = setTimeout(fetchLandmarks, 300)
})

watch(filterSearch, () => {
  if (!filterDialogOpen.value)
    return
  if (searchTimer)
    clearTimeout(searchTimer)
  searchTimer = setTimeout(loadFilterPlayers, 300)
})

let timer: ReturnType<typeof setInterval> | null = null

onMounted(async () => {
  await refreshAll()
  await nextTick()
  updateMapHeight()
  timer = setInterval(fetchConfig, 10000)
  window.addEventListener('resize', updateMapHeight)
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
  if (filterTimer)
    clearTimeout(filterTimer)
  if (searchTimer)
    clearTimeout(searchTimer)
  document.body.style.overflow = ''
  document.body.classList.remove('map-fullscreen')
  window.removeEventListener('resize', updateMapHeight)
  document.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <BasicPage
    title="网页地图"
    description="查看服务器卫星地图"
    sticky
  >
    <template #actions>
      <UiButton v-if="authStore.isAdmin" variant="outline" size="sm" @click="openSettings">
        管理
      </UiButton>
    </template>

    <div
      ref="mapBox"
      :class="mapBoxClass"
      :style="!isFullscreen && mapHeight ? { height: `${mapHeight}px` } : undefined"
    >
      <div class="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2">
        <UiSelect :model-value="currentDim" @update:model-value="(v) => switchDim(String(v))">
          <UiSelectTrigger class="h-8 w-32 rounded-md border-white/30 bg-background/40 shadow-lg backdrop-blur-md">
            <UiSelectValue />
          </UiSelectTrigger>
          <UiSelectContent>
            <UiSelectItem v-for="dim in dimensions" :key="dim.value" :value="dim.value">
              {{ dim.label }}
            </UiSelectItem>
          </UiSelectContent>
        </UiSelect>

        <UiDropdownMenu>
          <UiDropdownMenuTrigger as-child>
            <UiButton variant="outline" size="sm" class="h-8 rounded-md border-white/30 bg-background/40 shadow-lg backdrop-blur-md">
              图例
            </UiButton>
          </UiDropdownMenuTrigger>
          <UiDropdownMenuContent align="start" class="w-32">
            <UiDropdownMenuLabel>显示图例</UiDropdownMenuLabel>
            <UiDropdownMenuSeparator />
            <UiDropdownMenuCheckboxItem
              :model-value="showHomes"
              @update:model-value="(v: boolean) => showHomes = !!v"
              @select.prevent
            >
              家园
              <span class="ml-auto size-2.5 shrink-0 rounded-full bg-[#f59e0b]" />
            </UiDropdownMenuCheckboxItem>
            <UiDropdownMenuCheckboxItem
              :model-value="showLands"
              :disabled="!landmarks.available"
              @update:model-value="(v: boolean) => showLands = !!v"
              @select.prevent
            >
              领地
              <span class="ml-auto size-2.5 shrink-0 rounded-full bg-[#22c55e]" />
            </UiDropdownMenuCheckboxItem>
            <UiDropdownMenuCheckboxItem
              :model-value="showWarps"
              @update:model-value="(v: boolean) => showWarps = !!v"
              @select.prevent
            >
              地标
              <span class="ml-auto size-2.5 shrink-0 rounded-full bg-[#3b82f6]" />
            </UiDropdownMenuCheckboxItem>
          </UiDropdownMenuContent>
        </UiDropdownMenu>

        <UiButton
          v-if="authStore.isAdmin"
          variant="outline"
          size="sm"
          class="h-8 rounded-md border-white/30 bg-background/40 shadow-lg backdrop-blur-md"
          @click="openFilterDialog"
        >
          <FilterIcon class="size-4" />
          <span v-if="playerFilter" class="ml-1 max-w-24 truncate">{{ playerFilter }}</span>
        </UiButton>

        <UiDropdownMenu>
          <UiDropdownMenuTrigger as-child>
            <UiButton
              variant="outline"
              size="sm"
              class="h-8 rounded-md border-white/30 bg-background/40 shadow-lg backdrop-blur-md"
              :disabled="!meta?.hasMap || !meta.properties"
            >
              <MapPinIcon class="size-4" />
            </UiButton>
          </UiDropdownMenuTrigger>
          <UiDropdownMenuContent align="start" class="max-h-80 w-52 overflow-y-auto">
            <template v-if="landmarks.homes.length > 0">
              <UiDropdownMenuLabel>家园</UiDropdownMenuLabel>
              <UiDropdownMenuItem
                v-for="home in landmarks.homes"
                :key="'home-' + home.xuid + '-' + home.name"
                @click="focusLandmark(home.x, home.z)"
              >
                <MapPinIcon class="size-4 shrink-0 text-muted-foreground" />
                <span class="truncate">{{ home.name }}</span>
              </UiDropdownMenuItem>
            </template>
            <template v-if="landmarks.lands.length > 0">
              <UiDropdownMenuSeparator v-if="landmarks.homes.length > 0" />
              <UiDropdownMenuLabel>领地</UiDropdownMenuLabel>
              <UiDropdownMenuItem
                v-for="land in landmarks.lands"
                :key="'land-' + land.id"
                @click="focusLandmark(land.x, land.z)"
              >
                <MapPinIcon class="size-4 shrink-0 text-muted-foreground" />
                <span class="truncate">{{ land.name }}</span>
              </UiDropdownMenuItem>
            </template>
            <div
              v-if="landmarks.homes.length === 0 && landmarks.lands.length === 0"
              class="px-2 py-3 text-center text-xs text-muted-foreground"
            >
              暂无可定位的家园或领地
            </div>
          </UiDropdownMenuContent>
        </UiDropdownMenu>

        <UiDropdownMenu v-if="authStore.isAdmin" @update:open="(open: boolean) => open && loadOnlinePlayers()">
          <UiDropdownMenuTrigger as-child>
            <UiButton
              variant="outline"
              size="sm"
              class="h-8 rounded-md border-white/30 bg-background/40 shadow-lg backdrop-blur-md"
            >
              <UsersIcon class="size-4" />
            </UiButton>
          </UiDropdownMenuTrigger>
          <UiDropdownMenuContent align="start" class="max-h-80 w-52 overflow-y-auto">
            <UiDropdownMenuLabel>在线玩家 {{ onlinePlayers.length }}</UiDropdownMenuLabel>
            <UiDropdownMenuSeparator />
            <div v-if="onlineLoading" class="px-2 py-3 text-center text-xs text-muted-foreground">
              加载中...
            </div>
            <div v-else-if="onlinePlayers.length === 0" class="px-2 py-3 text-center text-xs text-muted-foreground">
              当前离线
            </div>
            <template v-else>
              <UiDropdownMenuItem
                v-for="p in onlinePlayers"
                :key="p.xuid"
                @click="gotoPlayer(p)"
              >
                <span class="truncate">{{ p.name }}</span>
                <span class="ml-auto shrink-0 text-[11px] text-muted-foreground">{{ dimensionLabel(p.dimension) }}</span>
              </UiDropdownMenuItem>
            </template>
          </UiDropdownMenuContent>
        </UiDropdownMenu>
      </div>

      <template v-if="meta?.hasMap && meta.properties">
        <SatelliteMap
          ref="mapRef"
          :properties="meta.properties"
          :tile-base="`/api/v1/map/site/${meta.key}/${currentDim}`"
          :version="config?.lastRender || meta.lastRender || 0"
          :homes="showHomes ? landmarks.homes : []"
          :lands="showLands ? landmarks.lands : []"
          :warps="showWarps ? landmarks.warps : []"
          :can-copy="authStore.isAdmin"
          class="h-full"
        />
        <div class="absolute bottom-3 left-3 z-10 flex items-center gap-0.5 rounded-md border border-white/30 bg-background/40 p-0.5 shadow-lg backdrop-blur-md">
          <UiInput
            v-model="locateX"
            type="number"
            placeholder="X"
            class="h-6 w-14 border-0 bg-transparent px-1 text-center text-xs shadow-none focus-visible:ring-0"
          />
          <UiInput
            v-model="locateZ"
            type="number"
            placeholder="Z"
            class="h-6 w-14 border-0 bg-transparent px-1 text-center text-xs shadow-none focus-visible:ring-0"
          />
          <UiButton variant="ghost" size="icon" class="size-6 rounded-md" @click="locateInput">
            <CrosshairIcon class="size-3.5" />
          </UiButton>
        </div>
        <div class="absolute bottom-3 right-3 z-10">
          <UiButton
            variant="ghost"
            size="icon"
            class="size-9 rounded-md bg-transparent text-foreground drop-shadow-md hover:bg-background/40 hover:backdrop-blur-sm"
            @click="toggleFullscreen"
          >
            <component :is="isFullscreen ? MinimizeIcon : MaximizeIcon" class="size-5" />
          </UiButton>
        </div>
      </template>
      <div v-else class="flex flex-col items-center justify-center gap-3 h-full text-sm text-muted-foreground px-6 text-center">
        <template v-if="config?.rendering">
          地图正在渲染中，请稍候...
        </template>
        <template v-else>
          <span>地图尚未生成。</span>
          <UiButton v-if="authStore.isAdmin" size="sm" :disabled="rendering" @click="handleRender(false)">
            开始渲染
          </UiButton>
          <span v-else>请联系管理员在面板中渲染地图。</span>
        </template>
      </div>
    </div>

    <UiDialog v-model:open="filterDialogOpen">
      <UiDialogContent class="sm:max-w-[420px]">
        <UiDialogHeader>
          <UiDialogTitle>筛选玩家</UiDialogTitle>
          <UiDialogDescription>
            搜索并选择玩家，地图只显示该玩家的家园与领地
          </UiDialogDescription>
        </UiDialogHeader>

        <div class="space-y-3 py-2">
          <UiInput v-model="filterSearch" placeholder="搜索玩家名 / UID" />
          <div class="h-60 overflow-y-auto rounded-md border">
            <div v-if="filterLoading" class="flex items-center justify-center py-6 text-sm text-muted-foreground">
              加载中...
            </div>
            <template v-else>
              <button
                v-for="p in filterPlayers"
                :key="p.xuid"
                class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-accent"
                :class="filterSelected?.xuid === p.xuid ? 'bg-accent' : ''"
                @click="filterSelected = p"
              >
                <span class="truncate">{{ p.name }}</span>
                <span class="shrink-0 font-mono text-xs text-muted-foreground">UID {{ p.uid }}</span>
              </button>
              <div v-if="filterPlayers.length === 0" class="flex items-center justify-center py-6 text-sm text-muted-foreground">
                没有匹配的玩家
              </div>
            </template>
          </div>
        </div>

        <UiDialogFooter>
          <UiButton variant="outline" @click="clearFilter">
            清除筛选
          </UiButton>
          <UiButton variant="outline" @click="filterDialogOpen = false">
            取消
          </UiButton>
          <UiButton :disabled="!filterSelected && !filterSearch.trim()" @click="applyFilter">
            应用
          </UiButton>
        </UiDialogFooter>
      </UiDialogContent>
    </UiDialog>

    <UiDialog v-model:open="settingsDialogOpen">
      <UiDialogContent class="sm:max-w-[460px]">
        <UiDialogHeader>
          <UiDialogTitle>地图管理</UiDialogTitle>
          <UiDialogDescription>
            定时渲染与渲染并发设置，保存后立即生效
          </UiDialogDescription>
        </UiDialogHeader>

        <div v-if="settingsLoading" class="flex items-center justify-center py-8">
          <UiSpinner class="size-5" />
        </div>
        <div v-else class="space-y-4 py-2">
          <div class="flex items-center justify-between gap-4">
            <div>
              <div class="text-sm font-medium">
                开启定时渲染
              </div>
              <div class="text-xs text-muted-foreground">
                按设定间隔自动重新渲染地图
              </div>
            </div>
            <UiSwitch v-model="settingsForm.autoRenderEnabled" />
          </div>
          <div class="space-y-1">
            <label class="text-sm font-medium">定时方式</label>
            <UiSelect v-model="settingsForm.scheduleMode">
              <UiSelectTrigger class="w-full">
                <UiSelectValue />
              </UiSelectTrigger>
              <UiSelectContent>
                <UiSelectItem value="interval">
                  循环计时
                </UiSelectItem>
                <UiSelectItem value="fixed">
                  固定时间
                </UiSelectItem>
              </UiSelectContent>
            </UiSelect>
          </div>
          <div v-if="settingsForm.scheduleMode === 'interval'" class="space-y-1">
            <label class="text-sm font-medium">渲染间隔（分钟）</label>
            <UiInput
              v-model="settingsForm.intervalMinutes"
              type="number"
              :min="5"
              :max="10080"
              :disabled="!settingsForm.autoRenderEnabled"
            />
            <p class="text-xs text-muted-foreground">
              最小 5 分钟，最大 7 天
            </p>
          </div>
          <div v-else class="space-y-2">
            <label class="text-sm font-medium">固定时间</label>
            <div
              v-for="(item, index) in settingsForm.fixedTimes"
              :key="index"
              class="flex items-center gap-2"
            >
              <UiSelect v-model="item.hour" :disabled="!settingsForm.autoRenderEnabled">
                <UiSelectTrigger class="w-20">
                  <UiSelectValue />
                </UiSelectTrigger>
                <UiSelectContent class="max-h-60">
                  <UiSelectItem v-for="h in hourOptions" :key="h" :value="h">
                    {{ h }}
                  </UiSelectItem>
                </UiSelectContent>
              </UiSelect>
              <span class="text-muted-foreground">:</span>
              <UiSelect v-model="item.minute" :disabled="!settingsForm.autoRenderEnabled">
                <UiSelectTrigger class="w-20">
                  <UiSelectValue />
                </UiSelectTrigger>
                <UiSelectContent class="max-h-60">
                  <UiSelectItem v-for="m in minuteOptions" :key="m" :value="m">
                    {{ m }}
                  </UiSelectItem>
                </UiSelectContent>
              </UiSelect>
              <UiButton
                variant="ghost"
                size="icon"
                class="size-8"
                :disabled="!settingsForm.autoRenderEnabled"
                @click="removeFixedTime(index)"
              >
                <XIcon class="size-4" />
              </UiButton>
            </div>
            <UiButton
              variant="outline"
              size="sm"
              :disabled="!settingsForm.autoRenderEnabled"
              @click="addFixedTime"
            >
              <PlusIcon class="size-4 mr-1" />
              添加时间
            </UiButton>
            <p class="text-xs text-muted-foreground">
              24 小时制，到点自动渲染
            </p>
          </div>
          <div class="space-y-1">
            <label class="text-sm font-medium">并发处理区块数</label>
            <UiInput v-model="settingsForm.chunkProcessors" type="number" :min="0" :max="256" />
            <p class="text-xs text-muted-foreground">
              0 = 自动（由渲染程序自动决定）。数值越大越吃 CPU，可按服务器核心数限制。
            </p>
          </div>
          <div class="flex items-center justify-between gap-3 border-t pt-3">
            <span class="text-xs text-muted-foreground">需要立即更新地图？</span>
            <UiButton size="sm" :disabled="rendering || config?.rendering" @click="handleRender(false)">
              {{ config?.rendering ? '渲染中...' : '立即开始渲染' }}
            </UiButton>
          </div>
        </div>

        <UiDialogFooter>
          <UiButton variant="outline" @click="settingsDialogOpen = false">
            取消
          </UiButton>
          <UiButton :disabled="settingsSaving || settingsLoading" @click="saveSettings">
            {{ settingsSaving ? '保存中...' : '保存' }}
          </UiButton>
        </UiDialogFooter>
      </UiDialogContent>
    </UiDialog>
  </BasicPage>
</template>

<style>
body.map-fullscreen [data-slot="sidebar"] {
  display: none !important;
}
</style>

<script setup lang="ts">
import { PlusIcon, RefreshCwIcon, SaveIcon, TrashIcon } from '@lucide/vue'
import { toast } from 'vue-sonner'

import type { ITitleShopItem } from '@/services/api/player.api'

import { BasicPage } from '@/components/global-layout'
import { usePlayerApi } from '@/services/api/player.api'

const { getTitleShop, addTitleShopItem, updateTitleShopItem, deleteTitleShopItem } = usePlayerApi()

const loading = ref(true)
const items = ref<ITitleShopItem[]>([])
const newName = ref('')
const newCost = ref<number>(0)
const adding = ref(false)
const rowSaving = ref<number | null>(null)
const rowDeleting = ref<number | null>(null)

async function fetchItems() {
  loading.value = true
  try {
    const res = await getTitleShop()
    if (res.code === 200)
      items.value = (res.data ?? []).map(i => ({ name: i.name, cost: Number(i.cost) || 0 }))
    else
      toast.error(res.msg || '获取称号配置失败')
  }
  catch {
    toast.error('获取称号配置失败')
  }
  finally {
    loading.value = false
  }
}

async function handleAdd() {
  const name = newName.value.trim()
  if (!name) {
    toast.error('请输入称号名称')
    return
  }
  adding.value = true
  try {
    const res = await addTitleShopItem({ name, cost: Math.max(0, Math.floor(Number(newCost.value) || 0)) })
    if (res.code === 200) {
      toast.success('添加成功')
      newName.value = ''
      newCost.value = 0
      await fetchItems()
    }
    else {
      toast.error(res.msg || '添加失败')
    }
  }
  catch (error: any) {
    toast.error(error?.data?.msg || '添加失败')
  }
  finally {
    adding.value = false
  }
}

async function handleSaveRow(index: number) {
  const item = items.value[index]
  if (!item)
    return
  rowSaving.value = index
  try {
    const res = await updateTitleShopItem(index, {
      name: item.name.trim(),
      cost: Math.max(0, Math.floor(Number(item.cost) || 0)),
    })
    if (res.code === 200) {
      toast.success('已保存')
      await fetchItems()
    }
    else {
      toast.error(res.msg || '保存失败')
    }
  }
  catch (error: any) {
    toast.error(error?.data?.msg || '保存失败')
  }
  finally {
    rowSaving.value = null
  }
}

async function handleDelete(index: number) {
  rowDeleting.value = index
  try {
    const res = await deleteTitleShopItem(index)
    if (res.code === 200) {
      toast.success('已删除')
      await fetchItems()
    }
    else {
      toast.error(res.msg || '删除失败')
    }
  }
  catch (error: any) {
    toast.error(error?.data?.msg || '删除失败')
  }
  finally {
    rowDeleting.value = null
  }
}

onMounted(() => {
  fetchItems()
})
</script>

<template>
  <BasicPage title="称号配置" description="配置游戏内可购买的称号，保存后立即生效" sticky>
    <template #actions>
      <UiButton variant="outline" size="sm" :disabled="loading" @click="fetchItems">
        <RefreshCwIcon class="size-4 mr-1" />
        刷新
      </UiButton>
    </template>

    <div class="border rounded-lg p-4 mb-4">
      <div class="flex items-end gap-3 flex-wrap">
        <div class="space-y-1">
          <label class="text-xs text-muted-foreground">称号名称</label>
          <UiInput v-model="newName" placeholder="例如：冒险家" class="w-[220px]" />
        </div>
        <div class="space-y-1">
          <label class="text-xs text-muted-foreground">价格</label>
          <UiInput v-model="newCost" type="number" :min="0" class="w-[160px]" />
        </div>
        <UiButton size="sm" :disabled="adding" @click="handleAdd">
          <PlusIcon class="size-4 mr-1" />
          {{ adding ? '添加中...' : '添加' }}
        </UiButton>
      </div>
    </div>

    <div v-if="loading" class="flex items-center justify-center py-12">
      <UiSpinner class="size-6" />
    </div>
    <div v-else class="border rounded-lg overflow-x-auto">
      <div class="grid grid-cols-[1fr_180px_120px_80px] items-center gap-3 px-4 py-3 border-b text-xs font-medium text-muted-foreground bg-muted/40 min-w-[520px]">
        <span>称号名称</span>
        <span>价格</span>
        <span>操作</span>
        <span />
      </div>
      <div v-if="items.length === 0" class="py-10 text-center text-sm text-muted-foreground">
        暂无称号
      </div>
      <div
        v-for="(item, index) in items"
        :key="index"
        class="grid grid-cols-[1fr_180px_120px_80px] items-center gap-3 px-4 py-3 border-b last:border-b-0 min-w-[520px]"
      >
        <UiInput v-model="item.name" />
        <UiInput v-model="item.cost" type="number" :min="0" />
        <UiButton variant="outline" size="sm" :disabled="rowSaving === index" @click="handleSaveRow(index)">
          <SaveIcon class="size-4 mr-1" />
          {{ rowSaving === index ? '保存中...' : '保存' }}
        </UiButton>
        <UiButton
          variant="ghost"
          size="icon"
          class="size-8 text-destructive"
          :disabled="rowDeleting === index"
          @click="handleDelete(index)"
        >
          <TrashIcon class="size-4" />
        </UiButton>
      </div>
    </div>
  </BasicPage>
</template>

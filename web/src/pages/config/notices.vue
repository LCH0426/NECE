<script setup lang="ts">
import { RefreshCwIcon, SendIcon, TrashIcon, UsersIcon } from '@lucide/vue'
import { toast } from 'vue-sonner'

import type { INoticeItem, INoticeRead } from '@/services/api/notice.api'

import { BasicPage } from '@/components/global-layout'
import { useNoticeApi } from '@/services/api/notice.api'

const { getNotices, createNotice, deleteNotice, getNoticeReads } = useNoticeApi()

const loading = ref(true)
const items = ref<INoticeItem[]>([])
const content = ref('')
const author = ref('系统')
const publishing = ref(false)

const deleteDialogOpen = ref(false)
const deleteTarget = ref<INoticeItem | null>(null)
const deleting = ref(false)

const readsDialogOpen = ref(false)
const readsLoading = ref(false)
const readsTarget = ref<INoticeItem | null>(null)
const reads = ref<INoticeRead[]>([])

function formatTime(ts: number): string {
  if (!ts)
    return '-'
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

async function fetchList() {
  loading.value = true
  try {
    const res = await getNotices()
    if (res.code === 200)
      items.value = res.data ?? []
    else
      toast.error(res.msg || '获取公告列表失败')
  }
  catch {
    toast.error('获取公告列表失败')
  }
  finally {
    loading.value = false
  }
}

async function handlePublish() {
  const text = content.value.trim()
  if (!text) {
    toast.error('请输入公告内容')
    return
  }
  if (text.length > 2000) {
    toast.error('公告内容不能超过 2000 字符')
    return
  }
  publishing.value = true
  try {
    const res = await createNotice(text, author.value.trim() || '系统')
    if (res.code === 200) {
      toast.success('公告已发布')
      content.value = ''
      author.value = '系统'
      await fetchList()
    }
    else {
      toast.error(res.msg || '发布失败')
    }
  }
  catch (error: any) {
    toast.error(error?.data?.msg || '发布失败')
  }
  finally {
    publishing.value = false
  }
}

function openDelete(item: INoticeItem) {
  deleteTarget.value = item
  deleteDialogOpen.value = true
}

async function confirmDelete() {
  if (!deleteTarget.value)
    return
  deleting.value = true
  try {
    const res = await deleteNotice(deleteTarget.value.id)
    if (res.code === 200) {
      toast.success('公告已删除')
      deleteDialogOpen.value = false
      await fetchList()
    }
    else {
      toast.error(res.msg || '删除失败')
    }
  }
  catch (error: any) {
    toast.error(error?.data?.msg || '删除失败')
  }
  finally {
    deleting.value = false
  }
}

async function openReads(item: INoticeItem) {
  readsTarget.value = item
  reads.value = []
  readsDialogOpen.value = true
  readsLoading.value = true
  try {
    const res = await getNoticeReads(item.id)
    if (res.code === 200)
      reads.value = res.data.reads ?? []
    else
      toast.error(res.msg || '获取已读名单失败')
  }
  catch {
    toast.error('获取已读名单失败')
  }
  finally {
    readsLoading.value = false
  }
}

onMounted(() => {
  fetchList()
})
</script>

<template>
  <BasicPage title="公告管理" description="发布服务器公告，玩家进服时会弹窗提醒并记录已读" sticky>
    <template #actions>
      <div class="flex flex-wrap items-center gap-2">
        <UiButton variant="outline" size="sm" :disabled="loading" @click="fetchList">
          <RefreshCwIcon class="size-4 mr-1" />
          刷新
        </UiButton>
      </div>
    </template>

    <div class="border rounded-lg p-4 mb-4 space-y-3">
      <UiTextarea v-model="content" :rows="4" placeholder="输入公告内容（最多 2000 字符）" />
      <div class="flex flex-wrap items-center gap-3">
        <UiInput v-model="author" placeholder="署名" class="w-full sm:w-[200px]" />
        <span class="text-xs text-muted-foreground">默认署名：系统</span>
      </div>
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <span class="text-xs text-muted-foreground">{{ content.length }} / 2000</span>
        <UiButton size="sm" :disabled="publishing || !content.trim()" @click="handlePublish">
          <SendIcon class="size-4 mr-1" />
          {{ publishing ? '发布中...' : '发布公告' }}
        </UiButton>
      </div>
    </div>

    <div v-if="loading" class="flex items-center justify-center py-12">
      <UiSpinner class="size-6" />
    </div>
    <div v-else-if="items.length === 0" class="border rounded-lg py-12 text-center text-muted-foreground text-sm">
      暂无公告
    </div>
    <div v-else class="space-y-3">
      <div
        v-for="item in items"
        :key="item.id"
        class="border rounded-lg p-4 space-y-3"
      >
        <p class="text-sm whitespace-pre-wrap break-words">
          {{ item.content }}
        </p>
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{{ formatTime(item.created_at) }} · {{ item.author || '系统' }} · 已读 {{ item.read_count }} 人</span>
          <div class="flex items-center gap-1">
            <UiButton variant="outline" size="sm" @click="openReads(item)">
              <UsersIcon class="size-4 mr-1" />
              已读名单
            </UiButton>
            <UiButton variant="ghost" size="icon" class="size-8 text-destructive" @click="openDelete(item)">
              <TrashIcon class="size-4" />
            </UiButton>
          </div>
        </div>
      </div>
    </div>

    <UiDialog v-model:open="readsDialogOpen">
      <UiDialogContent class="sm:max-w-[520px] max-h-[80vh] overflow-y-auto">
        <UiDialogHeader>
          <UiDialogTitle>已读名单</UiDialogTitle>
          <UiDialogDescription>
            共 {{ reads.length }} 人已读 · 署名 {{ readsTarget?.author || '系统' }}
          </UiDialogDescription>
        </UiDialogHeader>
        <div v-if="readsLoading" class="flex items-center justify-center py-8">
          <UiSpinner class="size-5" />
        </div>
        <div v-else-if="reads.length === 0" class="py-8 text-center text-sm text-muted-foreground">
          暂无已读记录
        </div>
        <div v-else class="space-y-2">
          <div
            v-for="read in reads"
            :key="read.xuid"
            class="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
          >
            <span class="font-medium">{{ read.name || read.xuid }}</span>
            <span class="font-mono text-xs text-muted-foreground break-all">{{ read.xuid }}</span>
            <span class="text-xs text-muted-foreground">{{ formatTime(read.read_at) }}</span>
          </div>
        </div>
        <UiDialogFooter>
          <UiButton variant="outline" @click="readsDialogOpen = false">
            关闭
          </UiButton>
        </UiDialogFooter>
      </UiDialogContent>
    </UiDialog>

    <UiDialog v-model:open="deleteDialogOpen">
      <UiDialogContent class="sm:max-w-[425px]">
        <UiDialogHeader>
          <UiDialogTitle>删除公告</UiDialogTitle>
          <UiDialogDescription>
            确定要删除这条公告吗？已读记录也会一并删除。
          </UiDialogDescription>
        </UiDialogHeader>
        <div class="rounded-md bg-muted p-3 text-sm break-words">
          {{ deleteTarget?.content }}
        </div>
        <UiDialogFooter>
          <UiButton variant="outline" @click="deleteDialogOpen = false">
            取消
          </UiButton>
          <UiButton variant="destructive" :disabled="deleting" @click="confirmDelete">
            {{ deleting ? '删除中...' : '确认删除' }}
          </UiButton>
        </UiDialogFooter>
      </UiDialogContent>
    </UiDialog>
  </BasicPage>
</template>

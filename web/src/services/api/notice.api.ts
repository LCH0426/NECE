import { useApiFetch } from '@/composables/use-fetch'

import type { ILeResponse } from '../types/response.type'

export interface INoticeItem {
  id: number
  content: string
  created_at: number
  created_by: string
  author: string
  read_count: number
}

export interface INoticeRead {
  xuid: string
  name: string
  read_at: number
}

export function useNoticeApi() {
  const { apiFetch } = useApiFetch()

  function getNotices() {
    return apiFetch<ILeResponse<INoticeItem[]>>('/notices', {
      method: 'GET',
    })
  }

  function createNotice(content: string, author?: string) {
    return apiFetch<ILeResponse<{ id: number }>>('/notices', {
      method: 'POST',
      body: { content, author },
    })
  }

  function deleteNotice(id: number) {
    return apiFetch<ILeResponse<null>>(`/notices/${id}`, {
      method: 'DELETE',
    })
  }

  function getNoticeReads(id: number) {
    return apiFetch<ILeResponse<{ notice: INoticeItem, reads: INoticeRead[] }>>(`/notices/${id}/reads`, {
      method: 'GET',
    })
  }

  return { getNotices, createNotice, deleteNotice, getNoticeReads }
}

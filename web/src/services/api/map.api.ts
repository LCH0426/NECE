import { useApiFetch } from '@/composables/use-fetch'

import type { ILeResponse } from '../types/response.type'

export interface IMapConfig {
  key: string
  rendering: boolean
  lastRender: number
  lastError: string
  hasMap: boolean
  world: string
  renderStartedAt: number
}

export interface IMapProperties {
  minZoom: number
  maxZoom: number
  defaultZoom: number
  minRegionX: number
  minRegionZ: number
  maxRegionX: number
  maxRegionZ: number
  imageFormat: string
  centerX: number
  centerZ: number
  worldName: string
}

export interface IMapMeta extends IMapConfig {
  dimension: string
  properties: IMapProperties | null
}

export interface IMapSettings {
  autoRenderEnabled: boolean
  scheduleMode: 'interval' | 'fixed'
  intervalMinutes: number
  fixedTimes: string[]
  chunkProcessors: number
}

export interface IMapHome {
  owner: string
  xuid: string
  name: string
  x: number
  y: number
  z: number
}

export interface IMapWarp {
  name: string
  x: number
  y: number
  z: number
  cost: number
}

export interface IMapLand {
  id: string
  name: string
  owner: string
  xuid: string
  x1: number
  z1: number
  x2: number
  z2: number
  x: number
  y: number
  z: number
}

export interface IMapLandmarks {
  available: boolean
  homes: IMapHome[]
  lands: IMapLand[]
  warps: IMapWarp[]
}

export function useMapApi() {
  const { apiFetch } = useApiFetch()

  function getMapConfig() {
    return apiFetch<ILeResponse<IMapConfig>>('/map/config', {
      method: 'GET',
    })
  }

  function getMapMeta(dim?: string) {
    return apiFetch<ILeResponse<IMapMeta>>('/map/meta', {
      method: 'GET',
      params: dim ? { dim } : undefined,
    })
  }

  function getMapLandmarks(dim: string, player?: string) {
    return apiFetch<ILeResponse<IMapLandmarks>>('/map/landmarks', {
      method: 'GET',
      params: player ? { dim, player } : { dim },
    })
  }

  function triggerMapRender(force?: boolean) {
    return apiFetch<ILeResponse<null>>('/map/render', {
      method: 'POST',
      body: { force: !!force },
    })
  }

  function getMapSettings() {
    return apiFetch<ILeResponse<IMapSettings>>('/map/settings', {
      method: 'GET',
    })
  }

  function updateMapSettings(data: Partial<IMapSettings>) {
    return apiFetch<ILeResponse<IMapSettings>>('/map/settings', {
      method: 'PUT',
      body: data,
    })
  }

  return { getMapConfig, getMapMeta, getMapLandmarks, triggerMapRender, getMapSettings, updateMapSettings }
}

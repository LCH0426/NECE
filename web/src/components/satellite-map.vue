<script setup lang="ts">
import Map from 'ol/Map.js'
import View from 'ol/View.js'
import MousePosition from 'ol/control/MousePosition.js'
import { createStringXY } from 'ol/coordinate.js'
import { boundingExtent } from 'ol/extent.js'
import Feature from 'ol/Feature.js'
import Point from 'ol/geom/Point.js'
import Polygon from 'ol/geom/Polygon.js'
import TileLayer from 'ol/layer/Tile.js'
import VectorLayer from 'ol/layer/Vector.js'
import { addCoordinateTransforms, transform, transformExtent } from 'ol/proj.js'
import Projection from 'ol/proj/Projection.js'
import VectorSource from 'ol/source/Vector.js'
import XYZ from 'ol/source/XYZ.js'
import CircleStyle from 'ol/style/Circle.js'
import Fill from 'ol/style/Fill.js'
import Stroke from 'ol/style/Stroke.js'
import Style from 'ol/style/Style.js'
import Text from 'ol/style/Text.js'
import TileGrid from 'ol/tilegrid/TileGrid.js'
import 'ol/ol.css'
import { toast } from 'vue-sonner'

import type { IMapHome, IMapLand, IMapWarp } from '@/services/api/map.api'

import { clearTileCache, getCachedTile, putCachedTile } from '@/lib/tile-cache'

const props = defineProps<{
  properties: Record<string, any>
  tileBase: string
  version?: number
  homes?: IMapHome[]
  lands?: IMapLand[]
  warps?: IMapWarp[]
  canCopy?: boolean
}>()

interface IPopupInfo {
  left: number
  top: number
  kind: string
  title: string
  owner: string
  x: number
  y: number
  z: number
}

const mapEl = ref<HTMLDivElement | null>(null)
const xTicks = ref<{ label: string, pos: number }[]>([])
const zTicks = ref<{ label: string, pos: number }[]>([])
const popup = ref<IPopupInfo | null>(null)
let map: Map | null = null
let vectorSource: VectorSource | null = null
let dataProjection: Projection | null = null
let viewProjection: Projection | null = null
let tickFrame = 0

const TICK_STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000, 200000, 250000, 500000, 1000000]

/** 按当前缩放选择刻度间隔 */
function chooseTickStep(blocksPerPixel: number) {
  for (const step of TICK_STEPS) {
    if (step / blocksPerPixel >= 70)
      return step
  }
  return TICK_STEPS[TICK_STEPS.length - 1]
}

/** 计算左右/底部动态坐标轴刻度 */
function updateTicks() {
  if (!map || !dataProjection || !viewProjection)
    return
  const size = map.getSize()
  if (!size || !size[0] || !size[1])
    return
  const extent = map.getView().calculateExtent(size)
  const topLeft = transform([extent[0], extent[3]], viewProjection, dataProjection)
  const bottomRight = transform([extent[2], extent[1]], viewProjection, dataProjection)
  const xMin = topLeft[0]
  const xMax = bottomRight[0]
  const zMin = topLeft[1]
  const zMax = bottomRight[1]
  const width = size[0]
  const height = size[1]
  if (xMax <= xMin || zMax <= zMin)
    return
  const step = chooseTickStep((xMax - xMin) / width)

  const xs: { label: string, pos: number }[] = []
  for (let v = Math.ceil(xMin / step) * step; v <= xMax; v += step) {
    const pos = (v - xMin) / (xMax - xMin) * width
    if (pos < 28 || pos > width - 28)
      continue
    xs.push({ label: String(v), pos })
  }

  const zs: { label: string, pos: number }[] = []
  for (let v = Math.ceil(zMin / step) * step; v <= zMax; v += step) {
    const pos = (v - zMin) / (zMax - zMin) * height
    if (pos < 14 || pos > height - 14)
      continue
    zs.push({ label: String(v), pos })
  }

  xTicks.value = xs
  zTicks.value = zs
}

function scheduleTicks() {
  if (tickFrame)
    return
  tickFrame = requestAnimationFrame(function() {
    tickFrame = 0
    updateTicks()
  })
}

/** 点标记样式 */
function pointStyle(color: string, label: string) {
  return new Style({
    image: new CircleStyle({
      radius: 5,
      fill: new Fill({ color }),
      stroke: new Stroke({ color: 'rgba(255,255,255,0.9)', width: 1.5 }),
    }),
    text: new Text({
      text: label,
      offsetY: 13,
      font: '11px sans-serif',
      fill: new Fill({ color: '#ffffff' }),
      stroke: new Stroke({ color: 'rgba(0,0,0,0.75)', width: 3 }),
    }),
  })
}

/** 领地范围样式 */
function landStyle() {
  return new Style({
    fill: new Fill({ color: 'rgba(34,197,94,0.16)' }),
    stroke: new Stroke({ color: 'rgba(34,197,94,0.9)', width: 1.5 }),
  })
}

/** 刷新地标图层 */
function updateFeatures() {
  if (!vectorSource || !dataProjection || !viewProjection)
    return
  const toView = (x: number, z: number) => transform([x, z], dataProjection!, viewProjection!)
  const features: Feature[] = []

  ;(props.lands || []).forEach((land) => {
    const x1 = Math.min(land.x1, land.x2)
    const x2 = Math.max(land.x1, land.x2)
    const z1 = Math.min(land.z1, land.z2)
    const z2 = Math.max(land.z1, land.z2)
    const ring = [
      toView(x1, z1),
      toView(x2, z1),
      toView(x2, z2),
      toView(x1, z2),
      toView(x1, z1),
    ]
    const f = new Feature({ geometry: new Polygon([ring]) })
    f.set('info', { kind: 'land', title: land.name || land.id, owner: land.owner || '', x: land.x, y: land.y, z: land.z })
    f.setStyle(landStyle())
    features.push(f)
  })

  ;(props.homes || []).forEach((home) => {
    const f = new Feature({ geometry: new Point(toView(home.x, home.z)) })
    f.set('info', { kind: 'home', title: home.name, owner: home.owner || '', x: home.x, y: home.y, z: home.z })
    f.setStyle(pointStyle('#f59e0b', home.name))
    features.push(f)
  })

  ;(props.warps || []).forEach((warp) => {
    const f = new Feature({ geometry: new Point(toView(warp.x, warp.z)) })
    f.set('info', { kind: 'warp', title: warp.name, owner: '', x: warp.x, y: warp.y, z: warp.z })
    f.setStyle(pointStyle('#3b82f6', warp.name))
    features.push(f)
  })

  vectorSource.clear(true)
  vectorSource.addFeatures(features)
  popup.value = null
}

/** 复制 /tp 坐标 */
async function copyCoords() {
  if (!popup.value)
    return
  const { x, y, z } = popup.value
  const text = `/tp ${Math.floor(x)} ${Math.floor(y)} ${Math.floor(z)}`
  try {
    await navigator.clipboard.writeText(text)
    toast.success('已复制传送坐标')
  }
  catch (e) {
    const input = document.createElement('textarea')
    input.value = text
    input.style.position = 'fixed'
    input.style.opacity = '0'
    document.body.appendChild(input)
    input.select()
    let ok = false
    try { ok = document.execCommand('copy') } catch (_) {}
    document.body.removeChild(input)
    if (ok)
      toast.success('已复制传送坐标')
    else
      toast.error('复制失败')
  }
}

/** 优先从本地缓存读取瓦片，未命中时请求服务器并写入缓存 */
async function loadTile(image: HTMLImageElement, src: string) {
  let blob: Blob | null = null
  try {
    blob = await getCachedTile(src)
  }
  catch {}
  if (!blob) {
    try {
      const res = await fetch(src)
      if (res.ok) {
        blob = await res.blob()
        putCachedTile(src, blob)
      }
    }
    catch {}
  }
  if (blob) {
    const url = URL.createObjectURL(blob)
    const revoke = () => URL.revokeObjectURL(url)
    image.addEventListener('load', revoke, { once: true })
    image.addEventListener('error', revoke, { once: true })
    image.src = url
  }
  else {
    image.src = src
  }
}

function initMap() {
  if (!mapEl.value || !props.properties)
    return
  if (map) {
    map.setTarget(undefined as any)
    map = null
  }
  const p = props.properties
  const worldTileSize = 256
  const minRegionX = Number(p.minRegionX) || 0
  const minRegionZ = Number(p.minRegionZ) || 0
  const maxRegionX = Number(p.maxRegionX) || 0
  const maxRegionZ = Number(p.maxRegionZ) || 0
  const worldMinX = minRegionX * 512
  const worldMinZ = minRegionZ * 512
  const worldWidth = (maxRegionX + 1 - minRegionX) * 512
  const worldHeight = (maxRegionZ + 1 - minRegionZ) * 512
  const maxCoordValue = Math.max(
    Math.abs(worldMinX),
    Math.abs(worldMinZ),
    Math.abs(worldMinX + worldWidth),
    Math.abs(worldMinZ + worldHeight),
  )
  const blocksPerDegrees = Math.max(30000000, maxCoordValue) / 270
  const radius = 270

  viewProjection = new Projection({
    code: 'VIEW',
    units: 'degrees',
    extent: [-radius, -radius, radius, radius],
    worldExtent: [-radius, -radius, radius, radius],
    global: true,
  })
  dataProjection = new Projection({
    code: 'DATA',
    units: 'pixels',
    metersPerUnit: 1,
  })
  addCoordinateTransforms(
    viewProjection,
    dataProjection,
    c => [c[0] * blocksPerDegrees, -c[1] * blocksPerDegrees],
    c => [c[0] / blocksPerDegrees, -c[1] / blocksPerDegrees],
  )

  const mapExtent = transformExtent(
    boundingExtent([[worldMinX, worldMinZ], [worldMinX + worldWidth, worldMinZ + worldHeight]]),
    dataProjection,
    viewProjection,
  )
  const maxZoom = Number(p.maxZoom) || 1
  const minZoom = Number(p.minZoom) || -5
  const mapZoomLevels = maxZoom - minZoom
  const dpiScale = window.devicePixelRatio ?? 1
  const resolutions: number[] = []
  for (let z = 0; z <= mapZoomLevels; z++) {
    let b = 1 * Math.pow(2, mapZoomLevels - z - maxZoom)
    b = transform([b, b], dataProjection, viewProjection)[0]
    resolutions[z] = b * dpiScale
  }

  const tileGrid = new TileGrid({
    extent: mapExtent,
    origin: [0, 0],
    resolutions,
    tileSize: worldTileSize / dpiScale,
  })
  const imageFormat = p.imageFormat || 'png'

  const tileLayer = new TileLayer({
    source: new XYZ({
      projection: viewProjection,
      tileGrid,
      tilePixelRatio: dpiScale,
      tileSize: worldTileSize / dpiScale,
      tileUrlFunction: (coordinate) => {
        const tileX = coordinate[1]
        const tileY = coordinate[2]
        const worldZoom = -(mapZoomLevels - coordinate[0]) + maxZoom
        return `${props.tileBase}/tiles/zoom.${worldZoom}/${Math.floor(tileX / 10)}/${Math.floor(tileY / 10)}/tile.${tileX}.${tileY}.${imageFormat}?v=${props.version || 0}`
      },
      tileLoadFunction: (tile: any, src: string) => {
        loadTile(tile.getImage(), src)
      },
    }),
  })

  vectorSource = new VectorSource()
  const vectorLayer = new VectorLayer({
    source: vectorSource,
  })

  map = new Map({
    target: mapEl.value,
    controls: [
      new MousePosition({
        coordinateFormat: createStringXY(0),
        projection: dataProjection,
      }),
    ],
    layers: [tileLayer, vectorLayer],
    view: new View({
      center: transform([Number(p.centerX) || 0, Number(p.centerZ) || 0], dataProjection, viewProjection),
      extent: mapExtent,
      projection: viewProjection,
      resolutions,
      maxZoom: mapZoomLevels,
      zoom: mapZoomLevels - maxZoom,
      constrainResolution: true,
      constrainOnlyCenter: true,
      showFullExtent: true,
      enableRotation: false,
    }),
  })
  map.on('postrender', scheduleTicks)
  map.on('click', function(evt) {
    popup.value = null
    if (!map)
      return
    const pixel = map.getPixelFromCoordinate(evt.coordinate)
    map.forEachFeatureAtPixel(evt.pixel, function(feature) {
      const info = feature.get('info')
      if (!info || !pixel)
        return false
      popup.value = {
        left: pixel[0],
        top: pixel[1],
        kind: info.kind,
        title: info.title,
        owner: info.owner || '',
        x: info.x,
        y: info.y,
        z: info.z,
      }
      return true
    })
  })
  map.on('movestart', function() {
    popup.value = null
  })
  updateFeatures()
}

function locate(x: number, z: number) {
  if (!map || !dataProjection || !viewProjection)
    return
  map.getView().setCenter(transform([Number(x), Number(z)], dataProjection, viewProjection))
}

/** 居中并放大到目标位置 */
function focus(x: number, z: number) {
  if (!map || !dataProjection || !viewProjection)
    return
  const view = map.getView()
  view.setCenter(transform([Number(x), Number(z)], dataProjection, viewProjection))
  const maxZoom = view.getMaxZoom()
  if (typeof maxZoom === 'number')
    view.setZoom(Math.max(0, maxZoom - 2))
}

function updateSize() {
  nextTick(() => {
    try { map?.updateSize() } catch (e) {}
  })
}

onMounted(() => {
  initMap()
})

watch(() => props.properties, () => {
  initMap()
}, { deep: true })

watch(() => props.version, async (value, oldValue) => {
  if (value === oldValue)
    return
  await clearTileCache()
  initMap()
})

watch(() => [props.homes, props.lands, props.warps], () => {
  updateFeatures()
})

onUnmounted(() => {
  if (map) {
    map.setTarget(undefined as any)
    map = null
  }
})

defineExpose({ locate, focus, updateSize })
</script>

<template>
  <div class="relative w-full h-full overflow-hidden">
    <div ref="mapEl" class="w-full h-full" />

    <div class="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-5">
      <div
        v-for="tick in xTicks"
        :key="'x-' + tick.pos"
        class="absolute bottom-0.5 -translate-x-1/2 rounded bg-background/40 px-1 font-mono text-[10px] leading-none text-foreground/80 backdrop-blur-sm"
        :style="{ left: `${tick.pos}px` }"
      >
        {{ tick.label }}
      </div>
    </div>

    <div class="pointer-events-none absolute inset-y-0 left-0 z-[1]">
      <div
        v-for="tick in zTicks"
        :key="'z-' + tick.pos"
        class="absolute left-0.5 -translate-y-1/2 rounded bg-background/40 px-1 font-mono text-[10px] leading-none text-foreground/80 backdrop-blur-sm"
        :style="{ top: `${tick.pos}px` }"
      >
        {{ tick.label }}
      </div>
    </div>

    <div
      v-if="popup"
      class="absolute z-20 w-44 rounded-md border border-white/30 bg-background/85 p-2 text-xs shadow-xl backdrop-blur-md"
      :style="{ left: `${popup.left}px`, top: `${popup.top}px`, transform: 'translate(-50%, calc(-100% - 12px))' }"
    >
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="truncate text-sm font-medium">
            {{ popup.title }}
          </div>
          <div v-if="popup.owner" class="truncate text-muted-foreground">
            {{ popup.owner }}
          </div>
          <div class="mt-1 font-mono text-[11px] text-muted-foreground">
            {{ popup.x }} / {{ popup.y }} / {{ popup.z }}
          </div>
        </div>
        <button class="shrink-0 text-muted-foreground hover:text-foreground" @click="popup = null">
          ✕
        </button>
      </div>
      <button
        v-if="canCopy"
        class="mt-2 w-full rounded bg-primary px-2 py-1 text-primary-foreground hover:opacity-90"
        @click="copyCoords"
      >
        复制 /tp
      </button>
    </div>
  </div>
</template>

const DB_NAME = 'nece-map-cache'
const STORE_NAME = 'tiles'
const DB_VERSION = 1

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise)
    return dbPromise
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null)
        return
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME))
          db.createObjectStore(STORE_NAME, { keyPath: 'key' })
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    }
    catch {
      resolve(null)
    }
  })
  return dbPromise
}

/** 读取本地缓存瓦片 */
export async function getCachedTile(key: string): Promise<Blob | null> {
  const db = await openDb()
  if (!db)
    return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(key)
      req.onsuccess = () => resolve(req.result ? req.result.blob : null)
      req.onerror = () => resolve(null)
    }
    catch {
      resolve(null)
    }
  })
}

/** 写入本地缓存瓦片 */
export async function putCachedTile(key: string, blob: Blob): Promise<void> {
  const db = await openDb()
  if (!db)
    return
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put({ key, blob, time: Date.now() })
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    }
    catch {
      resolve()
    }
  })
}

/** 清空本地瓦片缓存 */
export async function clearTileCache(): Promise<void> {
  const db = await openDb()
  if (!db)
    return
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).clear()
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    }
    catch {
      resolve()
    }
  })
}

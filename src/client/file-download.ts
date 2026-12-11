/* preview-download-20261211: 预览窗工具条也要能下载当前文件。为了「侧栏行菜单的下载」和
 * 「预览窗的下载」是同一条路（同一个函数、同一套门控），第 4/9 轮那段下载实现从 FileTree.tsx
 * 原样搬到这里，两边都从这里引。搬动只改位置，不改判断、不改 URL、不改回退顺序。
 *
 * pwa-share-20261208:begin 单文件下载走系统分享面板（与 lib/client.js 产物同步）
 * 装机版（standalone）里 iOS 没有下载管理器：把顶层文档导航到带
 * `Content-Disposition: attachment` 的响应，会换成一个关不掉的系统文件页（WebKit Bug
 * 290847），dsh 页面就地没了。触屏 + 装机版 + 能把 File 交给系统（iOS 15+ /
 * Chrome 128+）这三条同时成立时，改走 fetch → File → navigator.share({files})：
 * 弹系统分享面板（用户选「存储到 "文件"」），dsh 页面原地不动。
 * 任一条件不成立 → 完全走原来的 anchor 下载（桌面 / 普通浏览器零变化）。
 */
import type { SessionScope } from './api.ts'
import { downloadUrl } from './api.ts'
import { baseName } from './paths.ts'

/** 分享路上愿意在页面内存里缓冲的字节上限：超过就不读 body，退回 anchor 让浏览器自己
 *  流式存盘。插件此前刻意弃用 blob 正是为了内存（见 saveArchive 上方的注释），iOS 上把
 *  整个文件塞进 WebKit 更容易被系统杀掉进程。插件里没有现成的体积常量，所以这里定一个
 *  保守值 64 MiB（比 iPhone 上一次能稳住的量保守，比常见源码/文档单文件大得多）。 */
export const SHARE_MAX_BYTES = 64 * 1024 * 1024

/** 环境判定：触屏（粗指针）+ 装机版（standalone）。两个信号都用 matchMedia，与插件里既有
 *  的用法同款（TasksGraph.tsx 的 prefers-reduced-motion）；navigator.standalone 是 iOS
 *  装机版的另一个信号，两个有一个成立就算装机版。matchMedia 不可用 / 抛异常一律算「不是
 *  装机版触屏」，也就是保持原来的 anchor 下载。 */
export function isStandaloneTouch(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    const coarse = window.matchMedia('(pointer: coarse)').matches
    const nav = window.navigator as Navigator & { standalone?: boolean }
    const installed = window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
    return coarse && installed
  } catch {
    return false
  }
}

/** 能力判定：这个平台能不能把「一个文件」交给系统分享面板（iOS 15 以下、桌面 Firefox 都
 *  没有）。用一个空 File 当探针现场问 canShare，而不是嗅探 UA；探针自己抛异常也算「不能」。 */
export function canShareFilesHere(): boolean {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false
    return navigator.canShare({ files: [new File([new Blob([])], 'probe.bin')] })
  } catch {
    return false
  }
}

/** fetch → File → 系统分享面板；`fallback` 就是原来的 anchor 下载。`fallbackOnce` 是「只回退
 *  一次」的守卫：任何一条回退分支都只点一次 anchor，分享失败之后也不会再补第二份下载。
 *  用户在分享面板里取消（AbortError）静默返回：不回退、不报错。
 *  同源 fetch 默认带 cookie，下载路由只认 cookie，所以不需要任何票据或额外参数。 */
export async function shareSavedFile(url: string, name: string, fallback: () => void): Promise<void> {
  let fellBack = false
  const fallbackOnce = (): void => {
    if (fellBack) return
    fellBack = true
    fallback()
  }
  try {
    const res = await fetch(url)
    if (!res.ok) {
      fallbackOnce()
      return
    }
    const declared = Number(res.headers.get('content-length'))
    if (Number.isFinite(declared) && declared > SHARE_MAX_BYTES) {
      fallbackOnce()
      return
    }
    const blob = await res.blob()
    const file = new File([blob], name, { type: blob.type || 'application/octet-stream' })
    if (!navigator.canShare({ files: [file] })) {
      fallbackOnce()
      return
    }
    await navigator.share({ files: [file] })
  } catch (error) {
    if ((error as { name?: string } | undefined)?.name === 'AbortError') return
    fallbackOnce()
  }
}
/* ── pwa-share-20261208:end ────────────────────────────────────────────── */

/**
 * 下载一个文件的**唯一入口**（侧栏行菜单、预览窗工具条都调它）。
 *
 * 两条分支一条没改：
 *   桌面 / 普通浏览器      → 原来那条 anchor 下载（一行没动，只是搬了位置）
 *   装机版触屏且能分享 File → fetch → File → navigator.share，失败只回退一次
 * 点击处理保持同步（不 await），把手势（transient activation）留给稍后的 navigator.share。
 * 文件名用 basename，不解析 content-disposition。
 */
export function downloadSingleFile(scope: SessionScope, path: string): void {
  const url = downloadUrl(scope, path)
  /* 原来的 anchor 下载，一行没改（只是收进一个可复用的闭包里，给分享失败时回退用）。 */
  const throughAnchor = (): void => {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.style.display = 'none'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  }
  /* pwa-share-20261208: 装机版触屏 + 能把文件交给系统 → 系统分享面板；任一条件不成立就照旧走 anchor。 */
  if (!isStandaloneTouch() || !canShareFilesHere()) {
    throughAnchor()
    return
  }
  void shareSavedFile(url, baseName(path), throughAnchor)
}

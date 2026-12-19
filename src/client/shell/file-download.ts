/**
 * pwa-share-20261220: 装机版（加到主屏的 PWA）里，**单个文件的下载出口**改走系统分享面板。
 *
 * 为什么：iOS 装机版没有下载管理器。把顶层文档导航到带 `Content-Disposition: attachment`
 * 的响应（就是原来那条 anchor 下载）会换成一个**关不掉的系统文件页**（WebKit Bug 290847），
 * dsh 页面就地没了。改成：把字节取进内存 → 造一个 `File` → `navigator.share({files})`
 * 交给系统分享面板，用户从中选「存储到 "文件"」/AirDrop/其它 app，**dsh 页面原地不动**。
 *
 * 三条规矩（都是旧补丁线踩过的坑）：
 *  1. **面板必须紧跟点击手势**：点击回调里同步发起，路上只允许 `fetch` 与读 body 这两次
 *     await；任何多余的 `await`（例如再去问一次权限、拼提示、等状态）都会把 iOS 的
 *     transient activation 吃掉，分享面板就弹不出来。
 *  2. **拿不到面板必须可见地兜底**：`canShare` 为假、或 `share` 抛非取消错误 →
 *     回退到**原来的下载出口**（只回退一次）并给一句一次性提示（`transient-notice.ts`）。
 *  3. **用户取消（AbortError）保持安静**：不回退、不报错、不提示。
 *
 * **非装机版一字不改**：手机浏览器网页版、桌面浏览器都走原来的 anchor 下载
 * （`downloadUrl(...)` + `<a download>`），一行行为都没变。
 */
import type { MouseEvent } from 'react'
import { downloadUrl, type SessionScope } from './api.ts'
import { t } from '../locales/index.ts'
import { showTransientNotice } from './transient-notice.ts'

/** 标记串（产物与自检里找这条改动就用它）。 */
export const PWA_SHARE_MARK = 'pwa-share-20261220'

/**
 * 分享路上愿意在页面内存里缓冲的字节上限：超过就不读 body，退回 anchor 让浏览器自己
 * 流式存盘。插件刻意不弃用流式下载正是为了内存（iOS 上把整个文件塞进 WebKit 更容易被
 * 系统杀掉进程），所以这里取一个保守值 64 MiB：比 iPhone 上一次能稳住的量保守，
 * 也比常见的源码 / 文档单文件大得多。
 */
export const SHARE_MAX_BYTES = 64 * 1024 * 1024

/**
 * 环境判定：**装机版**（standalone）。两个信号有一个成立就算：
 *   - `matchMedia('(display-mode: standalone)')`（Android / 桌面安装的 PWA 走这条）
 *   - `navigator.standalone`（iOS 装机版的私有信号，只有它有）
 *
 * **为什么不用 UA 猜**：UA 里既没有"装机版"这个状态，也拦不住 iPadOS 桌面模式 /
 * 各种套壳浏览器；猜错的方向还不止一个（把网页版误判成装机版，就会把本来正常的下载
 * 换成一次可能被系统挡掉的分享）。判定集中在这一处，能力判定另在 `canShareFilesHere`。
 * `matchMedia` 不可用或抛异常一律算「不是装机版」，也就是保持原来的 anchor 下载。
 */
export function isStandaloneHere(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    const nav = window.navigator as Navigator & { standalone?: boolean }
    return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
  } catch {
    return false
  }
}

/**
 * 能力判定：这个平台能不能把「一个文件」交给系统分享面板（iOS 15 以下、桌面 Firefox 都没有）。
 * 用一个空 `File` 当探针现场问 `canShare`，**不嗅探 UA**；探针自己抛异常也算「不能」。
 */
export function canShareFilesHere(): boolean {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false
    return navigator.canShare({ files: [new File([new Blob([])], 'probe.bin')] })
  } catch {
    return false
  }
}

/** 文件名：取路径最后一段。不解析 `content-disposition`（那条只有兜底路径需要）。 */
export function baseNameOf(path: string): string {
  const trimmed = path.replace(/[\\/]+$/u, '')
  const at = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  return at === -1 ? trimmed : trimmed.slice(at + 1)
}

/**
 * 原来的下载出口，语义一行没改：建一个隐藏 anchor、点一下、拿掉。
 * 分享失败时回退用的就是它（同源 fetch 带 cookie，下载路由也只认 cookie，不需要票据）。
 */
export function downloadThroughAnchor(scope: SessionScope, path: string): void {
  const anchor = document.createElement('a')
  anchor.href = downloadUrl(scope, path)
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

/**
 * fetch → `File` → 系统分享面板。`fallback` = 原来的 anchor 出口。
 * `fallbackOnce` 保证**只回退一次**：任何一条回退分支都只点一次 anchor，
 * 分享失败之后也不会再补第二份下载。用户在面板里取消（AbortError）静默返回。
 */
export async function shareSavedFile(
  scope: SessionScope,
  path: string,
  fallback: () => void,
): Promise<void> {
  let fellBack = false
  const fallbackOnce = (copyKey: 'downloadShareUnavailable' | 'downloadShareFailed'): void => {
    if (fellBack) return
    fellBack = true
    fallback()
    // 兜底必须看得见：用户点的是「下载」，走的是哪条路、为什么换路都得说一句。
    showTransientNotice(t(copyKey))
  }
  try {
    // 先问能力再花流量：这台机器交不出 File 就直接回退，并说一句为什么换了路。
    if (!canShareFilesHere()) {
      fallbackOnce('downloadShareUnavailable')
      return
    }
    const response = await fetch(downloadUrl(scope, path))
    if (!response.ok) {
      fallbackOnce('downloadShareFailed')
      return
    }
    const declared = Number(response.headers.get('content-length'))
    if (Number.isFinite(declared) && declared > SHARE_MAX_BYTES) {
      // 太大：不在页面内存里缓冲，退回浏览器自己的流式存盘。
      fallback()
      return
    }
    const blob = await response.blob()
    const file = new File([blob], baseNameOf(path), { type: blob.type || 'application/octet-stream' })
    if (!navigator.canShare({ files: [file] })) {
      fallbackOnce('downloadShareUnavailable')
      return
    }
    await navigator.share({ files: [file] })
  } catch (error) {
    // 用户在面板里取消：安静返回（这是正常操作，不是故障）。
    if ((error as { name?: string } | undefined)?.name === 'AbortError') return
    fallbackOnce('downloadShareFailed')
  }
}

/**
 * 单一入口。装机版 → 一律进分享那条路（能力不够时由那条路自己回退并**说明原因**）；
 * 非装机版 → 原来的 anchor 下载，一字未改。点击回调里**同步**调用（返回 void，不 await）：
 * 手势留给稍后的 `navigator.share`。
 */
export function downloadSingleFile(scope: SessionScope, path: string): void {
  if (!isStandaloneHere()) {
    downloadThroughAnchor(scope, path)
    return
  }
  void shareSavedFile(scope, path, () => { downloadThroughAnchor(scope, path) })
}

/**
 * 查看器里那条「下载」链接（`DownloadLink`）的 onClick：装机版接管这一次点击
 * （`preventDefault` 挡住会把页面吃掉的 anchor 导航），走同一个入口；
 * 非装机版直接返回，anchor 行为照旧（连事件都不拦）。
 */
export function fileDownloadClick(scope: SessionScope, path: string): (event: MouseEvent<HTMLAnchorElement>) => void {
  return (event: MouseEvent<HTMLAnchorElement>): void => {
    // 非装机版连事件都不碰（浏览器原生下载照旧）；装机版挡住 anchor 导航，走分享那条路。
    if (!isStandaloneHere()) return
    event.preventDefault()
    void shareSavedFile(scope, path, () => { downloadThroughAnchor(scope, path) })
  }
}

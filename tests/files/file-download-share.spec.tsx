/**
 * pwa-share-20261220: 装机版（加到主屏的 PWA）里，**单文件下载改走系统分享面板**。
 *
 * 契约（用户 2026-12-20 定的口径，第十六轮）：
 *   ① 装机版 + 能把 File 交给系统 → `navigator.share({files:[File]})`，
 *      File 的**名字与字节数**必须就是那个文件；**不再**触发 anchor 下载；
 *   ② 反向：非装机版（手机浏览器网页版 / 桌面）→ 走**原来的 anchor 出口**，`share` 一次都不调；
 *   ③ `canShare` 为假 → 回退 anchor ＋ 一条**可见提示**；
 *   ④ `share` 抛非取消错误 → 回退 anchor ＋ 可见提示；
 *   ⑤ `share` 抛 `AbortError`（用户在面板里取消）→ **安静**：不回退、不提示；
 *   ⑥ 声明体积超过 64 MiB → 不在页面内存里缓冲，直接回退 anchor（无提示，这是预期路径）；
 *   ⑦ 查看器里那条「下载」链接（`DownloadLink` + `fileDownloadClick`）同样遵守①②。
 *
 * 全部挂真组件（FileTree / DownloadLink）+ jsdom，`fetch` 与分享接口都是替身；
 * iPhone 真机行为另行登记在 PATCHES.md（本机无 iOS 环境）。
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement, type MouseEvent as ReactMouseEvent } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react-dom/test-utils'
import { FileTree } from '../../src/client/explorer/FileTree.tsx'
import { DownloadLink } from '../../src/client/ui/index.ts'
import { fileDownloadClick } from '../../src/client/shell/file-download.ts'
import { TRANSIENT_NOTICE_MARK } from '../../src/client/shell/transient-notice.ts'
import type { BetterSidebarService } from '../../src/client/service.ts'

import { setupReactAct } from '../test-utils.ts'
setupReactAct()

const { fsTree, fsTrees, gitStatus, fileApps, directoryApps, archiveBuild, archiveStatus } = vi.hoisted(() => ({
  fsTree: vi.fn(),
  fsTrees: vi.fn(),
  gitStatus: vi.fn(),
  fileApps: vi.fn(),
  directoryApps: vi.fn(),
  archiveBuild: vi.fn(),
  archiveStatus: vi.fn(),
}))

vi.mock('../../src/client/shell/api.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/client/shell/api.ts')>()
  return {
    ...actual,
    api: { fsTree, fsTrees, gitStatus, fileApps, directoryApps, archiveBuild, archiveStatus },
    archiveDownloadUrl: (id: string) => `/sidebar/archive/${id}`,
    isOutsideWorkspaceMessage: () => false,
  }
})

const service = {
  subscribe: () => () => {},
  fileIcon: () => null,
  folderIcon: () => null,
  getFileActions: () => [],
} as unknown as BetterSidebarService

const ENTRIES = [
  { name: 'report.pdf', path: '/tmp/report.pdf', isDir: false, hidden: false, isSymlink: false, broken: false },
  { name: 'notes.md', path: '/tmp/notes.md', isDir: false, hidden: false, isSymlink: false, broken: false },
]
const BODY = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])

/** 环境开关：装机版与否、能不能分享、分享时的行为。 */
const env = { standalone: false, canShare: true, shareError: undefined as unknown }

/** 观测点：anchor 被点了几次、share 收到什么。 */
let anchorClicks: string[] = []
let shareCalls: Array<{ files: File[] }> = []
let originalAnchorClick: () => void
const originals: Array<[object, string, PropertyDescriptor | undefined]> = []

function defineOn(target: object, key: string, value: unknown): void {
  originals.push([target, key, Object.getOwnPropertyDescriptor(target, key)])
  Object.defineProperty(target, key, { value, configurable: true, writable: true })
}

async function mountTree(): Promise<{ container: HTMLDivElement, unmount: () => void }> {
  const container = document.createElement('div')
  document.body.append(container)
  const root: Root = createRoot(container)
  await act(async () => {
    root.render(createElement(FileTree, {
      sessionId: 'pwa-share',
      cwd: '/tmp',
      expanded: [],
      revealed: [],
      onToggle: () => {},
      onOpenFile: () => {},
      onReferenceFile: () => {},
      refreshTick: 0,
      onUploadRequest: () => {},
      busy: false,
      service,
      openInApp: {
        available: () => true,
        probe: async () => true,
        directoryApps: vi.fn().mockResolvedValue([]),
        fileApps: vi.fn().mockResolvedValue([]),
        open: async () => true,
        reveal: async () => true,
      },
    }))
    await Promise.resolve()
  })
  return { container, unmount: () => { act(() => { root.unmount() }); container.remove() } }
}

function rowByName(container: HTMLElement, name: string): HTMLElement {
  const row = [...container.querySelectorAll<HTMLElement>('[role="button"]')]
    .find(el => el.querySelector('[class*="explorerName"]')?.textContent === name)
  if (row === undefined) throw new Error(`row not found: ${name}`)
  return row
}

/** 打开某一行的菜单并点「Download」，然后把分享那条异步链跑完。 */
async function downloadViaRowMenu(container: HTMLElement, name: string): Promise<void> {
  await act(async () => {
    rowByName(container, name).dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 30 }),
    )
  })
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    .find(el => (el.textContent ?? '') === 'Download')
  if (item === undefined) throw new Error('菜单里没有 Download')
  await act(async () => {
    item.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    // 分享那条链上有 fetch / blob / share 三次 await，多冲几轮微任务确保跑完。
    for (let i = 0; i < 8; i++) await Promise.resolve()
  })
}

function notices(): number {
  return document.querySelectorAll(`[data-dsh-mark="${TRANSIENT_NOTICE_MARK}"]`).length
}

beforeEach(() => {
  vi.useFakeTimers()
  env.standalone = false
  env.canShare = true
  env.shareError = undefined
  anchorClicks = []
  shareCalls = []

  // anchor 出口用计数替身：不真的导航（jsdom 会打一行 "not implemented" 噪音）。
  originalAnchorClick = HTMLAnchorElement.prototype.click
  defineOn(HTMLAnchorElement.prototype, 'click', function (this: HTMLAnchorElement) {
    anchorClicks.push(this.getAttribute('href') ?? '')
  })

  defineOn(window, 'matchMedia', (query: string) => ({
    matches: query === '(display-mode: standalone)' && env.standalone,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  defineOn(navigator, 'canShare', (data: { files?: File[] }) => env.canShare && (data.files?.length ?? 0) > 0)
  defineOn(navigator, 'share', async (data: { files?: File[] }) => {
    shareCalls.push({ files: data?.files ?? [] })
    if (env.shareError !== undefined) throw env.shareError
  })
  // fetch 只有一条被测路径：下载路由的字节。
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
    ok: true,
    status: 200,
    headers: { get: (k: string) => (k.toLowerCase() === 'content-length' ? String(BODY.length) : null) },
    blob: async () => new Blob([BODY], { type: 'application/pdf' }),
    url,
  })))

  fsTree.mockReset()
  fsTree.mockImplementation(async (_scope: unknown, path: string) => ({
    path, entries: path === '/tmp' ? ENTRIES : [], truncated: false,
  }))
  fsTrees.mockReset()
  fsTrees.mockImplementation(async (_scope: unknown, paths: readonly string[]) => ({
    levels: paths.map(p => ({ path: p, entries: p === '/tmp' ? ENTRIES : [], truncated: false })),
  }))
  gitStatus.mockReset()
  gitStatus.mockResolvedValue({ entries: [], truncated: false, error: null })
  fileApps.mockReset()
  fileApps.mockResolvedValue([])
  directoryApps.mockReset()
  directoryApps.mockResolvedValue([])
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  while (originals.length > 0) {
    const [target, key, descriptor] = originals.pop()!
    if (descriptor === undefined) delete (target as Record<string, unknown>)[key]
    else Object.defineProperty(target, key, descriptor)
  }
  HTMLAnchorElement.prototype.click = originalAnchorClick
  document.body.innerHTML = ''
})

describe('装机版单文件下载走系统分享面板', () => {
  it('① 装机版 + 能分享：share 收到那个文件（名字与字节数都对），不再触发 anchor 下载', async () => {
    env.standalone = true
    const tree = await mountTree()
    await downloadViaRowMenu(tree.container, 'report.pdf')
    expect(shareCalls.length, `share 调用次数 = ${shareCalls.length}`).toBe(1)
    const file = shareCalls[0]?.files[0]
    expect(file, 'share 必须带一个 File').toBeDefined()
    expect(file?.name).toBe('report.pdf')
    expect(file?.size).toBe(BODY.length)
    expect(anchorClicks.length, '装机版走分享时不该再点 anchor').toBe(0)
    expect(notices(), '成功路径不该弹提示').toBe(0)
    tree.unmount()
  })

  it('② 反向：非装机版（网页版 / 桌面）走原来的 anchor 出口，一次都不调 share', async () => {
    env.standalone = false
    const tree = await mountTree()
    await downloadViaRowMenu(tree.container, 'report.pdf')
    expect(anchorClicks.length, `anchor 点击次数 = ${anchorClicks.length}`).toBe(1)
    expect(anchorClicks[0]).toContain('/sidebar/')
    expect(shareCalls.length, '网页版 / 桌面绝不能走分享面板').toBe(0)
    expect(notices()).toBe(0)
    tree.unmount()
  })

  it('③ 装机版但 canShare 为假：回退 anchor 并给一条可见提示', async () => {
    env.standalone = true
    env.canShare = false
    const tree = await mountTree()
    await downloadViaRowMenu(tree.container, 'report.pdf')
    expect(shareCalls.length, 'canShare 为假时不该调 share').toBe(0)
    expect(anchorClicks.length).toBe(1)
    expect(notices(), '兜底必须看得见').toBe(1)
    const notice = document.querySelector(`[data-dsh-mark="${TRANSIENT_NOTICE_MARK}"]`)
    expect((notice?.textContent ?? '').length, '提示要有内容').toBeGreaterThan(0)
    // 活性：8 秒后自己从 DOM 里摘掉
    await act(async () => { vi.advanceTimersByTime(9000) })
    expect(notices(), '提示到点自己消失，不留残留').toBe(0)
    tree.unmount()
  })

  it('④ 分享抛非取消错误：回退 anchor ＋ 提示（而且只回退一次）', async () => {
    env.standalone = true
    env.shareError = new Error('share blew up')
    const tree = await mountTree()
    await downloadViaRowMenu(tree.container, 'report.pdf')
    expect(shareCalls.length, 'share 确实被调过一次').toBe(1)
    expect(anchorClicks.length, `回退只应点一次 anchor，实际 ${anchorClicks.length}`).toBe(1)
    expect(notices()).toBe(1)
    tree.unmount()
  })

  it('⑤ 用户在面板里取消（AbortError）：安静，不回退也不提示', async () => {
    env.standalone = true
    const abort = new Error('cancelled')
    abort.name = 'AbortError'
    env.shareError = abort
    const tree = await mountTree()
    await downloadViaRowMenu(tree.container, 'report.pdf')
    expect(shareCalls.length).toBe(1)
    expect(anchorClicks.length, '取消不是故障，不该补一次下载').toBe(0)
    expect(notices(), '取消不该弹提示').toBe(0)
    tree.unmount()
  })

  it('⑥ 超过 64 MiB：不在页面内存里缓冲，直接走 anchor（无提示，这是预期路径）', async () => {
    env.standalone = true
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: (k: string) => (k.toLowerCase() === 'content-length' ? String(65 * 1024 * 1024) : null) },
      blob: async () => { throw new Error('不该把这么大的文件读进内存') },
    })))
    const tree = await mountTree()
    await downloadViaRowMenu(tree.container, 'report.pdf')
    expect(shareCalls.length).toBe(0)
    expect(anchorClicks.length).toBe(1)
    expect(notices()).toBe(0)
    tree.unmount()
  })

  it('⑦ 查看器那条「下载」链接：装机版走分享、网页版让浏览器照旧处理（事件不被拦）', async () => {
    const scope = { sessionId: 'pwa-share', cwd: '/tmp' }
    const container = document.createElement('div')
    document.body.append(container)
    const root: Root = createRoot(container)
    let prevented: boolean | undefined
    const render = (): void => {
      // `DownloadLink` 把 children 声明成必填属性，所以 children 写进 props 里，
      // 不用 createElement 的第三参（那种写法在这里过不了 tsc）。
      root.render(createElement(DownloadLink, {
        href: '/sidebar/file/report.pdf',
        children: 'Download to view',
        onClick: (event: ReactMouseEvent<HTMLAnchorElement>) => {
          fileDownloadClick(scope, '/tmp/report.pdf')(event)
          // 处理完之后再读：装机版应当已经 defaultPrevented，网页版应当没有。
          prevented = event.defaultPrevented
        },
      }))
    }

    env.standalone = true
    await act(async () => { render() })
    await act(async () => {
      container.querySelector('a')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      for (let i = 0; i < 8; i++) await Promise.resolve()
    })
    expect(prevented, '装机版必须挡住那条会吃掉页面的 anchor 导航').toBe(true)
    expect(shareCalls.length).toBe(1)
    expect(shareCalls[0]?.files[0]?.name).toBe('report.pdf')
    expect(anchorClicks.length).toBe(0)

    // 网页版：同一个链接、同一个处理函数，我们的处理连事件都不碰，浏览器原生下载照旧。
    shareCalls = []
    prevented = undefined
    env.standalone = false
    await act(async () => {
      container.querySelector('a')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })
    expect(prevented, '非装机版不该 defaultPrevented').toBe(false)
    expect(shareCalls.length).toBe(0)
    await act(async () => { root.unmount() })
    container.remove()
  })
})

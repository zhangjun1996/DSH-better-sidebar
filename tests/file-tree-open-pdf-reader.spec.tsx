/**
 * 行菜单里的「在浏览器 PDF 阅读器中打开」（round14-open-pdf-browser-20261211）。
 *
 * 契约（用户 2026-12-11 定的口径，第十四轮）：
 *   1. **只有 `.pdf` 行**显示这一项；markdown / 音视频 / 图片行都不显示；
 *   2. **装机版（standalone 触屏）不显示**（开新标签很可能变成顶层导航，把 dsh 页面吃掉）；
 *   3. 点击里**同步**调 `window.open(内联 URL, '_blank', 'noopener')`，恰好一次：
 *      URL 必须是预览用的 `mediaUrl(...)`（内联），**不是**带 `Content-Disposition: attachment`
 *      的下载路由；不许建 iframe、不许用 `URL.createObjectURL`、不许改 `location`；
 *   4. 被弹窗拦截（`window.open` 返回 `null`）→ 出现**可见提示**，到点自己消失（活性）。
 *
 * 这是"挂真组件 + 真 DOM"的执行式断言（jsdom + createRoot），不是文本比对。
 */
// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react-dom/test-utils'
import { FileTree } from '../src/client/FileTree.tsx'
import type { BetterSidebarService } from '../src/client/service.ts'

import { setupReactAct } from './test-utils.ts'
setupReactAct()

beforeAll(() => {
  // vitest 跟着系统 locale 选词典；钉成 en-US，菜单文字才可断言。
  Object.defineProperty(window.navigator, 'language', { value: 'en-US', configurable: true })
})

const { fsTree, fsTrees, gitStatus, fileApps, directoryApps, archiveBuild, archiveStatus } = vi.hoisted(() => ({
  fsTree: vi.fn(),
  fsTrees: vi.fn(),
  gitStatus: vi.fn(),
  fileApps: vi.fn(),
  directoryApps: vi.fn(),
  archiveBuild: vi.fn(),
  archiveStatus: vi.fn(),
}))

/** 内联预览 URL 与下载 URL 必须明显不同（下载路由带 attach）。 */
const MEDIA_URL = (scope: unknown, path: string): string => `/sidebar/media/${encodeURIComponent(path)}`
const DOWNLOAD_URL = (scope: unknown, path: string): string => `/sidebar/file/${encodeURIComponent(path)}?attach=1`

vi.mock('../src/client/api.ts', () => ({
  api: { fsTree, fsTrees, gitStatus, fileApps, directoryApps, archiveBuild, archiveStatus },
  downloadUrl: (_scope: unknown, path: string) => DOWNLOAD_URL(null, path),
  mediaUrl: (_scope: unknown, path: string) => MEDIA_URL(null, path),
  archiveDownloadUrl: (id: string) => `/sidebar/archive/${id}`,
  isOutsideWorkspaceMessage: () => false,
}))

/** 装机版开关：本 spec 里由 `standalone` 变量控制（两个 describe 块各自 mock）。 */
const standaloneRef = vi.hoisted(() => ({ current: false }))
const shareHits = vi.hoisted(() => ({ current: 0 }))
vi.mock('../src/client/file-download.ts', () => ({
  isStandaloneTouch: () => standaloneRef.current,
  canShareFilesHere: () => false,
  downloadSingleFile: () => { shareHits.current++ },
}))

const service = {
  subscribe: () => () => {},
  fileIcon: () => null,
  folderIcon: () => null,
  getFileActions: () => [],
} as unknown as BetterSidebarService

const ENTRIES = [
  { name: 'report.pdf', path: '/tmp/report.pdf', isDir: false, hidden: false, isSymlink: false, broken: false },
  { name: 'notes.md', path: '/tmp/notes.md', isDir: false, hidden: false, isSymlink: false, broken: false },
  { name: 'clip.mp4', path: '/tmp/clip.mp4', isDir: false, hidden: false, isSymlink: false, broken: false },
  { name: 'shot.png', path: '/tmp/shot.png', isDir: false, hidden: false, isSymlink: false, broken: false },
]

async function mountTree(): Promise<{ container: HTMLDivElement, unmount: () => void }> {
  const container = document.createElement('div')
  document.body.append(container)
  const root: Root = createRoot(container)
  await act(async () => {
    root.render(createElement(FileTree, {
      sessionId: 'pdf-reader',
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
        directoryApps,
        fileApps,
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

/** 打开某一行的菜单，返回菜单项文字（按顺序）。 */
async function openMenu(container: HTMLElement, name: string): Promise<string[]> {
  await act(async () => {
    rowByName(container, name).dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 30 }),
    )
  })
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map(el => el.textContent ?? '')
}

const ITEM = 'Open in the browser PDF viewer'

beforeEach(() => {
  vi.useFakeTimers()
  standaloneRef.current = false
  shareHits.current = 0
  fsTree.mockReset()
  fsTree.mockImplementation(async (_scope: unknown, path: string) => ({
    path,
    entries: path === '/tmp' ? ENTRIES : [],
    truncated: false,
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
  document.body.innerHTML = ''
})

describe('菜单项的显示条件', () => {
  it('只有 .pdf 行显示「在浏览器 PDF 阅读器中打开」；markdown / 音视频 / 图片不显示', async () => {
    const tree = await mountTree()
    for (const [name, expectItem] of [['report.pdf', true], ['notes.md', false], ['clip.mp4', false], ['shot.png', false]] as const) {
      const labels = await openMenu(tree.container, name)
      const shown = labels.some(l => l.includes(ITEM))
      expect(shown, `${name} 的菜单：${labels.join(' | ')}`).toBe(expectItem)
      await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    }
    tree.unmount()
  })

  it('装机版（standalone 触屏）连 .pdf 也不显示这一项', async () => {
    standaloneRef.current = true
    const tree = await mountTree()
    const labels = await openMenu(tree.container, 'report.pdf')
    expect(labels.some(l => l.includes(ITEM)), labels.join(' | ')).toBe(false)
    tree.unmount()
    standaloneRef.current = false
  })
})

describe('点击这一项做了什么', () => {
  /** 装一个 window.open 替身，记录调用；`insideClick` 用来证明它是**同步**发生的。 */
  function installOpen(returnNull: boolean): { calls: Array<{ url: string, target: string, features: string, insideClick: boolean }>, setInside: (v: boolean) => void } {
    const calls: Array<{ url: string, target: string, features: string, insideClick: boolean }> = []
    let inside = false
    const original = window.open
    window.open = ((url?: string | URL, target?: string, features?: string) => {
      calls.push({ url: String(url ?? ''), target: target ?? '', features: features ?? '', insideClick: inside })
      return returnNull ? null : ({} as Window)
    }) as typeof window.open
    originalRefs.push(original)
    return { calls, setInside: (v: boolean) => { inside = v } }
  }
  const originalRefs: Array<typeof window.open> = []
  afterEach(() => {
    const prev = originalRefs.pop()
    if (prev !== undefined) window.open = prev
  })

  it('点击里同步调 window.open 恰好一次，URL 是内联 mediaUrl（不是带 attach 的下载路由）', async () => {
    const tree = await mountTree()
    const probe = installOpen(false)
    const locationBefore = window.location.href
    const iframesBefore = document.querySelectorAll('iframe').length
    const createObjectUrl = vi.spyOn(URL, 'createObjectURL')

    await openMenu(tree.container, 'report.pdf')
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(el => (el.textContent ?? '').includes(ITEM))
    expect(item, '没找到那一行菜单项').toBeDefined()

    probe.setInside(true)
    await act(async () => {
      item?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    probe.setInside(false)

    expect(probe.calls.length, `window.open 调用次数 = ${probe.calls.length}`).toBe(1)
    const call = probe.calls[0] as { url: string, target: string, features: string, insideClick: boolean }
    expect(call.url).toBe(MEDIA_URL(null, '/tmp/report.pdf'))
    expect(call.url).not.toContain('attach=')
    expect(call.target).toBe('_blank')
    expect(call.features).toBe('noopener')
    expect(call.insideClick, 'window.open 必须发生在点击回调的同一个同步栈里').toBe(true)

    // 不许顺手做别的事：不建 iframe、不用 createObjectURL、不改 location、不走下载
    expect(document.querySelectorAll('iframe').length).toBe(iframesBefore)
    expect(createObjectUrl).not.toHaveBeenCalled()
    expect(window.location.href).toBe(locationBefore)
    expect(shareHits.current, '这一项不该触发下载/分享').toBe(0)
    createObjectUrl.mockRestore()
    tree.unmount()
  })

  it('被弹窗拦截时出现可见提示，并会在 8 秒后自己消失（活性：不留残留）', async () => {
    const tree = await mountTree()
    const probe = installOpen(true)
    await openMenu(tree.container, 'report.pdf')
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(el => (el.textContent ?? '').includes(ITEM))
    await act(async () => {
      item?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    expect(probe.calls.length).toBe(1)
    const notice = document.querySelectorAll('[data-dsh-mark="transient-notice-20261211"]')
    expect(notice.length, '被拦后必须有可见提示（不静默）').toBe(1)
    expect((notice[0]?.textContent ?? '').length).toBeGreaterThan(0)
    // 活性：到点自己摘掉，DOM 里不留残留
    await act(async () => { vi.advanceTimersByTime(9000) })
    expect(document.querySelectorAll('[data-dsh-mark="transient-notice-20261211"]').length).toBe(0)
    tree.unmount()
  })

  it('菜单里点「下载」仍然走下载函数，不会顺手开新标签', async () => {
    const tree = await mountTree()
    const probe = installOpen(false)
    await openMenu(tree.container, 'report.pdf')
    const dl = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(el => (el.textContent ?? '') === 'Download')
    expect(dl, '菜单里应当仍有下载项').toBeDefined()
    await act(async () => {
      dl?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    expect(shareHits.current, '下载走的是共用的 downloadSingleFile（mock 计数）').toBe(1)
    expect(probe.calls.length, '点下载不该开新标签').toBe(0)
    tree.unmount()
  })
})

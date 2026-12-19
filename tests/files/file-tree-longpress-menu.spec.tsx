/**
 * longpress-touch-20261220: 触屏兜底——**按住文件行 480 毫秒弹出行菜单**。
 *
 * 为什么需要这条改动：手机浏览器没有右键，iOS Safari **从不派发 `contextmenu`**，
 * 所以行菜单（复制路径 / 引用 / 下载…）在触屏上根本打不开。
 *
 * 这个 spec 钉住五条契约（②③是反向断言，防止"什么都算长按"）：
 *   ① 按住超过 `LONG_PRESS_MS` → 行菜单打开，且菜单**指向被按住的那一行**；
 *   ② 快速轻点（按住不到阈值）→ 菜单不打开，点击行为照旧（文件照常打开）；
 *   ③ 按住过程中手指移动超过 `LONG_PRESS_SLOP_PX`（就是在滚动）→ 取消，不打开；
 *   ④ 桌面右键路径不回归：`contextmenu` 仍然照常打开同一个菜单；
 *   ⑤ 工作区**根行**（以前它连按压监听都没有）长按也能打开，且拿到的是目录菜单。
 *
 * 只挂真组件 + jsdom，不碰浏览器真机。真机验证（iPhone）另行登记在 PATCHES.md。
 */
// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react-dom/test-utils'
import { FileTree } from '../../src/client/explorer/FileTree.tsx'
import type { BetterSidebarService } from '../../src/client/service.ts'

import { setupReactAct } from '../test-utils.ts'
setupReactAct()

// vitest 跟着系统 locale 选词典；钉成 en-US，菜单文字才可断言。
beforeAll(() => {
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

vi.mock('../../src/client/shell/api.ts', () => ({
  api: { fsTree, fsTrees, gitStatus, fileApps, directoryApps, archiveBuild, archiveStatus },
  downloadUrl: () => '/sidebar/file',
  archiveDownloadUrl: (id: string) => `/sidebar/archive/${id}`,
  isOutsideWorkspaceMessage: () => false,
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
  { name: 'sub', path: '/tmp/sub', isDir: true, hidden: false, isSymlink: false, broken: false },
]

/** 与 FileTree.tsx 里的实现同一组数字；改了实现必须同时改这里（有意为之：两边都得在场）。 */
const LONG_PRESS_MS = 480
const SLOP_PX = 10

const opened: string[] = []

async function mountTree(): Promise<{ container: HTMLDivElement, unmount: () => void }> {
  const container = document.createElement('div')
  document.body.append(container)
  const root: Root = createRoot(container)
  await act(async () => {
    root.render(createElement(FileTree, {
      sessionId: 'longpress',
      cwd: '/tmp',
      expanded: [],
      revealed: [],
      onToggle: () => {},
      onOpenFile: (path: string) => { opened.push(path) },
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

/** 工作区根行：它没有 `role="button"`（点击不激活任何东西），按名字找它的行容器。 */
function rootRow(container: HTMLElement): HTMLElement {
  const label = [...container.querySelectorAll<HTMLElement>('[class*="explorerName"]')]
    .find(el => el.textContent === 'tmp')
  if (label?.parentElement === undefined || label.parentElement === null) throw new Error('root row not found')
  return label.parentElement
}

/**
 * jsdom 没有 TouchEvent；React 的 onTouchStart 读的是原生事件的 `touches`，
 * 所以造一个普通 Event 再挂上 touches 就是它看到的东西。
 */
function touchAt(element: HTMLElement, type: string, x: number, y: number): void {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'touches', { value: [{ clientX: x, clientY: y }] })
  Object.defineProperty(event, 'changedTouches', { value: [{ clientX: x, clientY: y }] })
  element.dispatchEvent(event)
}

function menuItems(): string[] {
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map(el => el.textContent ?? '')
}

function menuIsOpen(): boolean {
  return document.querySelector('[role="menu"]') !== null
}

async function press(element: HTMLElement, x = 20, y = 30): Promise<void> {
  await act(async () => { touchAt(element, 'touchstart', x, y) })
  await act(async () => { vi.advanceTimersByTime(LONG_PRESS_MS + 50) })
}

function clickMenuItem(label: string): void {
  const item = menuItems().length >= 0
    ? [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(el => (el.textContent ?? '').includes(label))
    : undefined
  if (item === undefined) throw new Error(`menu item not found: ${label}（现有：${menuItems().join(' | ')}）`)
  act(() => { item.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
}

beforeEach(() => {
  vi.useFakeTimers()
  opened.length = 0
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

describe('长按文件行弹出行菜单（触屏兜底）', () => {
  it('① 按住超过阈值 → 菜单打开，并且菜单指向被按住的那一行', async () => {
    const tree = await mountTree()
    expect(menuIsOpen(), '长按之前不该有菜单').toBe(false)
    await press(rowByName(tree.container, 'notes.md'))
    const labels = menuItems()
    expect(menuIsOpen(), `长按后必须打开菜单`).toBe(true)
    expect(labels.length, '菜单项为空').toBeGreaterThan(0)
    // 锚点核对（比读坐标更硬）：菜单里点「删除」弹出的确认框里写的必须是被按住那一行的名字，
    // 说明这次长按打开的菜单**目标就是这一行**，不是别的行、也不是上一次残留的菜单。
    clickMenuItem('Delete')
    await act(async () => { vi.advanceTimersByTime(10) })
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog, '点删除应弹出确认框').not.toBeNull()
    expect(dialog?.textContent ?? '', '确认框里必须写被按住那一行的名字').toContain('notes.md')
    expect(dialog?.textContent ?? '', '不该把别的行牵扯进来').not.toContain('report.pdf')
    tree.unmount()
  })

  it('② 反向：快速轻点不打开菜单，点击行为照旧（文件照常打开）', async () => {
    const tree = await mountTree()
    const row = rowByName(tree.container, 'report.pdf')
    await act(async () => { touchAt(row, 'touchstart', 20, 30) })
    await act(async () => { vi.advanceTimersByTime(LONG_PRESS_MS - 200) })
    expect(menuIsOpen(), '按住不到阈值就松手，不该打开菜单').toBe(false)
    await act(async () => { touchAt(row, 'touchend', 20, 30) })
    await act(async () => { row.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
    expect(opened, '轻点必须照旧打开文件').toEqual(['/tmp/report.pdf'])
    expect(menuIsOpen()).toBe(false)
    tree.unmount()
  })

  it('③ 反向：按住过程中移动超过阈值（就是在滚动）→ 取消，不打开菜单', async () => {
    const tree = await mountTree()
    const row = rowByName(tree.container, 'notes.md')
    await act(async () => { touchAt(row, 'touchstart', 20, 30) })
    await act(async () => { touchAt(row, 'touchmove', 20 + SLOP_PX + 20, 30) })
    await act(async () => { vi.advanceTimersByTime(LONG_PRESS_MS + 100) })
    expect(menuIsOpen(), '滚动不该被当成按压').toBe(false)
    tree.unmount()
  })

  it('④ 不回归：桌面右键仍然照常打开同一个菜单', async () => {
    const tree = await mountTree()
    await act(async () => {
      rowByName(tree.container, 'report.pdf').dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 60 }),
      )
    })
    expect(menuIsOpen(), '右键必须仍然打开菜单').toBe(true)
    expect(menuItems().some(l => l.includes('Download')), '文件菜单里应有下载项').toBe(true)
    tree.unmount()
  })

  it('⑤ 工作区根行长按也打开菜单，且拿到的是目录菜单（有新建、没有下载）', async () => {
    const tree = await mountTree()
    await press(rootRow(tree.container))
    const labels = menuItems()
    expect(menuIsOpen(), '根行长按必须打开菜单').toBe(true)
    expect(labels.some(l => l.includes('New folder')), `目录项应在菜单里：${labels.join(' | ')}`).toBe(true)
    expect(labels.some(l => l === 'Download'), '根行是目录，不该有下载项').toBe(false)
    tree.unmount()
  })

  it('活性：卸载后按压计时器不会留下悬挂触发（不报错、也不打开菜单）', async () => {
    const tree = await mountTree()
    await act(async () => { touchAt(rowByName(tree.container, 'notes.md'), 'touchstart', 20, 30) })
    tree.unmount()
    expect(() => { act(() => { vi.advanceTimersByTime(LONG_PRESS_MS + 200) }) }).not.toThrow()
    expect(menuIsOpen(), '卸载后计时器到点不得凭空造出菜单').toBe(false)
  })
})

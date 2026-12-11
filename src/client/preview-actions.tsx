/* preview-download-20261211 / preview-print-20261211: 预览窗右上角那一排里的「下载」「打印」。
 *
 * 两处工具条（EditorHost.tsx 的宿主工具条、TextEditor.tsx 自己的工具条）都渲染**同一个组件**、
 * 调**同一个 hook**，所以两处不会出现两份实现：
 *   下载 = file-download.ts 里的 downloadSingleFile（与侧栏行菜单的下载同一个函数、同一套门控）
 *   打印 = file-print.ts 里的 printFilePreview（可见性法 + 全文纯文本兜底 + 1.5 秒不静默兜底）
 * 本轮**不做设备门控**：所有入口都显示这两个按钮（iOS 装机版能不能打印要在真机上验）。
 */
import { useCallback } from 'react'
import { IconDownloadOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'

import type { SessionScope } from './api.ts'
import { downloadSingleFile } from './file-download.ts'
import { printFilePreview, showPrintNotice } from './file-print.ts'
import css from './sidebar.module.css'

/** 编辑态点打印时，先切预览、等渲染，再打印用的等待（有界）。 */
export const PRINT_SETTLE_MS = 250
/** 切回原模式的兜底检查：到点还停在预览就再切一次（失败不能停在预览）。 */
export const PRINT_RESTORE_MS = 1200

/** 宿主图标集里没有打印机字形（`@deepseek-ai/dsh-client-ui-primitives` 的图标表里查过），
 *  react-icons 5.7 里也没有（GiPrinter / SiCups 都不存在）。为了**不引入新依赖**，这里用一个
 *  14px 的内联 SVG，描边用 currentColor，与旁边 Fluent 轮廓图标的观感对齐。 */
export function IconPrintOutline({ size = 14 }: { size?: number }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
      <path d="M6 8V3h8v5" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M4 8h12a2 2 0 0 1 2 2v4h-4v3H6v-3H4v-4a2 2 0 0 1 2-2Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M15 12h1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

export interface PreviewFileActionArgs {
  scope: SessionScope
  path: string
  /** 当前是预览还是编辑（宿主工具条从 hoist 上来的工具栏状态读）。 */
  mode: 'preview' | 'edit'
  /** 该文件有没有预览模式（markdown 有；纯文本/代码没有）。 */
  previewable: boolean
  /** 强制走全文纯文本：html 预览是 iframe（sandbox / blob 帧在父页打印里通常空白），
   *  与其印出一张空白页，不如印源码 + 说明这次印的是纯文本源码。 */
  forcePlain: boolean
  /** 全文文本（纯文本兜底容器与「预览是否渲染完整」的文本量比对都要用）。拿不到返回 null。 */
  fullText: () => string | null
  /** 预览容器元素（可见性法打印的根节点）。没有返回 null。 */
  previewTarget: () => Element | null
  /** 切预览 / 切回编辑。 */
  setMode: (mode: 'preview' | 'edit') => void
  /** 只在渲染时更新，兜底定时器读它判断「有没有停在预览」。 */
  modeRef: { current: 'preview' | 'edit' }
  labels: { download: string; downloadHint: string; print: string; printHint: string; noResponse: string; plainTitle: string }
}

/** 两处工具条共用的下载 / 打印动作。 */
export function usePreviewFileActions(a: PreviewFileActionArgs): { onDownload: () => void; onPrint: () => void } {
  // 先拆出来：useCallback 的依赖表就能逐个列全（不依赖整个 props 对象的身份）
  const { scope, path, mode, previewable, forcePlain, fullText, previewTarget, setMode, modeRef, labels } = a
  const onDownload = useCallback((): void => {
    // 与侧栏行菜单**同一个函数**：桌面 / 普通浏览器走原来的 anchor 下载，
    // 装机版触屏且能分享 File 才走系统分享面板；失败只回退一次。
    downloadSingleFile({ sessionId: scope.sessionId, cwd: scope.cwd }, path)
  }, [scope.sessionId, scope.cwd, path])

  const onPrint = useCallback((): void => {
    const run = (): void => {
      const ok = printFilePreview({
        target: mode === 'preview' ? previewTarget() : null,
        plainText: fullText(),
        // 编辑态且没有预览模式 → 只能印全文纯文本；html 预览 → 按定义降级为纯文本源码。
        forcePlain: forcePlain || mode === 'edit',
        noResponseText: labels.noResponse,
        plainTitle: labels.plainTitle,
      })
      // 没能开始打印（比如全文拿不到）也要有可见反馈，绝不静默失败。
      if (!ok) showPrintNotice(labels.noResponse)
    }
    // 编辑态且该文件可预览：自动切到预览 → 等渲染 → 打印 → 切回原模式。
    if (mode === 'edit' && previewable) {
      setMode('preview')
      setTimeout(() => {
        run()
        setMode('edit')
      }, PRINT_SETTLE_MS)
      // 兜底：上面那次切回没生效（打印对话框把计时器卡住、或组件重渲染吃掉了一次状态更新）
      // 也不能停在预览 —— 到点还停在预览就再切一次。
      setTimeout(() => {
        if (modeRef.current === 'preview') setMode('edit')
      }, PRINT_RESTORE_MS)
      return
    }
    run()
  }, [mode, previewable, forcePlain, fullText, previewTarget, setMode, modeRef, labels])

  return { onDownload, onPrint }
}

export interface PreviewFileActionsProps extends PreviewFileActionArgs {
  /** 工具条状态为空（没有打开的文件）时不显示。 */
  disabled?: boolean
}

/** 两个按钮：下载 + 打印。样式沿用现成的 `css.iconButton` 与 aria-label / title 写法。 */
export function PreviewFileActions(props: PreviewFileActionsProps): JSX.Element | null {
  const { onDownload, onPrint } = usePreviewFileActions(props)
  if (props.disabled === true) return null
  return (
    <>
      <button
        type="button"
        className={css.iconButton}
        aria-label={props.labels.download}
        title={props.labels.downloadHint}
        data-dsh-mark="preview-download-20261211"
        onClick={onDownload}
      >
        {/* 下载图标用宿主现成的 Fluent 图标（与侧栏行菜单里那一项同一个组件）。 */}
        <IconDownloadOutlineRegular size={14} />
      </button>
      <button
        type="button"
        className={css.iconButton}
        aria-label={props.labels.print}
        title={props.labels.printHint}
        data-dsh-mark="preview-print-20261211"
        onClick={onPrint}
      >
        <IconPrintOutline size={14} />
      </button>
    </>
  )
}

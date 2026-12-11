/* preview-download-20261211: 预览窗右上角那一排里的「下载」。
 *
 * 两处工具条（EditorHost.tsx 的宿主工具条、TextEditor.tsx 自己的工具条）都渲染**同一个组件**、
 * 调**同一个 hook**，所以两处不会出现两份实现：
 *   下载 = file-download.ts 里的 downloadSingleFile（与侧栏行菜单的下载同一个函数、同一套门控）
 *
 * 第十四轮（2026-12-11，按用户决定）：**打印入口整体撤掉**。原因与实测记录写在
 * PATCHES.md 的「为什么移除打印」一节；旧实现（可见性法 / 纯文本兜底 / 1.5 秒兜底提示）
 * 已从源码删除，量具与证据存档在仓库外的 history/round12-print-scope/archived/。
 * 这里只留下载，不再有任何打印 props。
 */
import { useCallback } from 'react'
import { IconDownloadOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'

import type { SessionScope } from './api.ts'
import { downloadSingleFile } from './file-download.ts'
import css from './sidebar.module.css'

export interface PreviewFileActionArgs {
  scope: SessionScope
  path: string
  labels: { download: string; downloadHint: string }
}

/** 两处工具条共用的下载动作（标签由调用方传进按钮，不参与这个 hook）。 */
export function usePreviewFileActions(a: PreviewFileActionArgs): { onDownload: () => void } {
  const { scope, path } = a
  const onDownload = useCallback((): void => {
    // 与侧栏行菜单**同一个函数**：桌面 / 普通浏览器走原来的 anchor 下载，
    // 装机版触屏且能分享 File 才走系统分享面板；失败只回退一次。
    downloadSingleFile({ sessionId: scope.sessionId, cwd: scope.cwd }, path)
  }, [scope.sessionId, scope.cwd, path])

  return { onDownload }
}

export interface PreviewFileActionsProps extends PreviewFileActionArgs {
  /** 工具条状态为空（没有打开的文件）时不显示。 */
  disabled?: boolean
}

/** 一个按钮：下载。样式沿用现成的 `css.iconButton` 与 aria-label / title 写法。 */
export function PreviewFileActions(props: PreviewFileActionsProps): JSX.Element | null {
  const { onDownload } = usePreviewFileActions(props)
  if (props.disabled === true) return null
  return (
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
  )
}

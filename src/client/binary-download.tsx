/**
 * The "no preview — download instead" pane: shown by the editor host when no
 * viewer can render a file (binary without a registered renderer, or the
 * `binary-download` strategy) and registered as the `binary-download` viewer
 * component so the declarative route and the host fallback share one UI.
 *
 * round12-pdf-image-20261211: 这个面板就是**图片、PDF 和其它二进制**在编辑器里的落点
 * （没有查看器能渲染它们）。规矩按全插件统一，不在此处另写一份：
 *   - **下载**：与侧栏行菜单、预览窗工具条**同一个函数** `downloadSingleFile`
 *     （装机版走系统分享面板、64 MiB 体积闸门都在），不再自己写 anchor。
 *   - **图片**：真的把 `<img>` 显示出来（屏幕上看得到，不再限高裁切）。
 *   - 第十四轮（2026-12-11，按用户决定）：这里的**打印入口已撤掉**，只剩下载；
 *     PDF 现在由侧栏行菜单的「在浏览器 PDF 阅读器中打开」交给浏览器自带查看器。
 */
import type { ReactNode } from 'react'
import type { SessionScope } from './api.ts'
import { mediaUrl } from './api.ts'
import { t } from './locales.ts'
import css from './sidebar.module.css'
import { downloadSingleFile } from './file-download.ts'
import { isImagePreviewable } from './file-types.ts'

export function BinaryDownload(props: { scope: SessionScope; path: string }): ReactNode {
  const { scope, path } = props
  const isImage = isImagePreviewable(path)

  const onDownload = (): void => {
    // 同一个函数、同一套门控（装机版 → 系统分享面板；超限 → 原来的 anchor 流式存盘）。
    downloadSingleFile({ sessionId: scope.sessionId, cwd: scope.cwd }, path)
  }

  return (
    <div className={css.editorBinary}>
      <span className={css.editorBinaryNotice}>{t('binaryNoPreview')}</span>
      {/* 图片：真的显示出来（第十四轮起这里不再有「打印」，只做显示与下载）。 */}
      {isImage && (
        <div className={css.editorBinaryImage}>
          <img src={mediaUrl(scope, path)} alt={path} loading="lazy" />
        </div>
      )}
      <div className={css.editorBinaryActions}>
        <button
          type="button"
          className={css.editorDownloadLink}
          aria-label={t('download')}
          title={t('download')}
          data-dsh-mark="preview-download-20261211"
          onClick={onDownload}
        >
          {t('downloadToView')}
        </button>
      </div>
    </div>
  )
}

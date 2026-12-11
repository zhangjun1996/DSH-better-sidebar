/**
 * The "no preview — download instead" pane: shown by the editor host when no
 * viewer can render a file (binary without a registered renderer, or the
 * `binary-download` strategy) and registered as the `binary-download` viewer
 * component so the declarative route and the host fallback share one UI.
 *
 * round12-pdf-image-20261211: 这个面板就是**图片、PDF 和其它二进制**在编辑器里的落点
 * （没有查看器能渲染它们）。三件事按全插件统一的规矩来，不在此处另写一份：
 *   - **下载**：与侧栏行菜单、预览窗工具条**同一个函数** `downloadSingleFile`
 *     （装机版走系统分享面板、64 MiB 体积闸门都在），不再自己写 anchor。
 *   - **图片**：真的把 `<img>` 显示出来；打印走可见性法只印这张图（不新标签、不导航）。
 *   - **PDF**：打印 = 在点击回调里同步开一个**新标签页**，由浏览器自带 PDF 查看器打印
 *     （清晰文字；实测：把 PDF 塞进打印管道只能出位图且页数会变多，见 file-print.ts 的注释）。
 *     装机版不开新标签（判定集中在 `openPdfInNewTabAllowed()` 一处），走下载 + 可见提示。
 *   - 其它二进制没有能印的东西，就只给下载，不假装能印。
 */
import { useRef } from 'react'
import type { ReactNode } from 'react'
import type { SessionScope } from './api.ts'
import { mediaUrl } from './api.ts'
import { t } from './locales.ts'
import css from './sidebar.module.css'
import { downloadSingleFile } from './file-download.ts'
import { openPdfInNewTabAllowed, printImagePreview, printPdfViaNewTab, showPrintNotice } from './file-print.ts'
import { isImageExt } from './image-types.ts'
import { IconPrintOutline } from './preview-actions.tsx'

/** Lowercase extension without its dot; `''` for a path that carries none. */
function extOf(path: string): string {
  const match = /\.([A-Za-z0-9]+)$/u.exec(path)
  return match?.[1]?.toLowerCase() ?? ''
}

/** This path is a PDF (the new-tab print policy keys on this). */
export function isPdfPath(path: string): boolean {
  return extOf(path) === 'pdf'
}

/** This path is an image we can show and print with the visibility method. */
export function isImagePreviewable(path: string): boolean {
  const ext = extOf(path)
  return ext !== '' && isImageExt(`.${ext}`)
}

export function BinaryDownload(props: { scope: SessionScope; path: string }): ReactNode {
  const { scope, path } = props
  const imageRef = useRef<HTMLImageElement | null>(null)
  const isImage = isImagePreviewable(path)
  const isPdf = isPdfPath(path)

  const onDownload = (): void => {
    // 同一个函数、同一套门控（装机版 → 系统分享面板；超限 → 原来的 anchor 流式存盘）。
    downloadSingleFile({ sessionId: scope.sessionId, cwd: scope.cwd }, path)
  }

  const onPrint = (): void => {
    if (isPdf) {
      // 装机版：不导航、不开新标签，改成已验收的分享面板下载 + 一句可见提示。
      if (!openPdfInNewTabAllowed()) {
        onDownload()
        showPrintNotice(t('printPdfStandaloneHint'))
        return
      }
      // 桌面：同步开新标签（在点击回调里，绝不在 await 之后），浏览器自带查看器里打印。
      printPdfViaNewTab(mediaUrl(scope, path), t('printPdfBlockedHint'))
      return
    }
    if (isImage) printImagePreview(imageRef.current, t('printNoResponse'))
  }

  const printTitle = isPdf && openPdfInNewTabAllowed()
    ? t('printPdfNewTabHint')
    : isPdf
      ? t('printPdfStandaloneHint')
      : t('printBrowserHint')

  return (
    <div className={css.editorBinary}>
      <span className={css.editorBinaryNotice}>{t('binaryNoPreview')}</span>
      {/* 图片：真的显示出来，既是预览也是打印根节点（可见性法只印这张 <img>）。 */}
      {isImage && (
        <div className={css.editorBinaryImage} data-dsh-print-target-candidate="round12-print-scope-20261211">
          <img ref={imageRef} src={mediaUrl(scope, path)} alt={path} loading="lazy" />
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
        {(isImage || isPdf) && (
          <button
            type="button"
            className={css.editorDownloadLink}
            aria-label={t('print')}
            title={printTitle}
            data-dsh-mark="round12-print-scope-20261211"
            onClick={onPrint}
          >
            <IconPrintOutline size={14} />
            {t('print')}
          </button>
        )}
      </div>
    </div>
  )
}

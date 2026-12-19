/**
 * The "no preview — download instead" pane: shown by the editor host when no
 * viewer can render a file (binary without a registered renderer, or the
 * `binary-download` strategy) and registered as the `binary-download` viewer
 * component so the declarative route and the host fallback share one UI.
 *
 * The pane is the shared {@link FallbackPane}; only its sentence and its way
 * out belong to this file.
 */
import type { ReactNode } from 'react'
import type { SessionScope } from '../shell/api.ts'
import { downloadUrl } from '../shell/api.ts'
import { t } from '../locales/index.ts'
import { DownloadLink, FallbackPane } from '../ui/index.ts'
/* pwa-share-20261220: 装机版里这条下载改走系统分享面板（非装机版一字不改）。 */
import { fileDownloadClick } from '../shell/file-download.ts'

export function BinaryDownload(props: { scope: SessionScope; path: string }): ReactNode {
  const { scope, path } = props
  return (
    <FallbackPane
      title={t('binaryNoPreview')}
      actions={<DownloadLink href={downloadUrl(scope, path)} onClick={fileDownloadClick(scope, path)}>{t('downloadToView')}</DownloadLink>}
    />
  )
}

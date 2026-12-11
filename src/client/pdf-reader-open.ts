/**
 * round14-open-pdf-browser-20261211: 行菜单「在浏览器 PDF 阅读器中打开」的**唯一**实现。
 *
 * 用户口径（2026-12-11）：第十四轮把打印相关全部撤掉之后，只保留一个入口——在桌面端的
 * 文件行菜单里，把该 PDF 交给**浏览器自带的 PDF 阅读器**打开（在那里打印、缩放、搜索）。
 * 插件自己不再实现任何打印管道。
 *
 * 三条写死的规矩：
 *  1. **URL 必须是内联那一条**：用与预览 / iframe 同一个 `mediaUrl(...)`。
 *     **绝不能用下载路由**（下载路由带 `Content-Disposition: attachment`，开出来是
 *     "存文件"而不是阅读器）。这条有产物级断言守着：这里出现的 URL 生成只能是 mediaUrl。
 *  2. **同步调用**：`window.open` 必须发生在点击回调的同一个同步栈里。任何 `await` 之后再开
 *     都会被弹窗拦截规则吃掉，所以这里不许出现异步包装。
 *  3. **被拦不能静默**：`window.open` 返回 `null` → 用通用一次性可见提示
 *     （`transient-notice.ts`）说明"浏览器拦了新标签，允许弹窗后再点"。不做顶层导航。
 *
 * 装机版（`isStandaloneTouch()` 为真）**不显示**这个菜单项：iPhone 加到主屏的 standalone 里
 * `window.open` / `target=_blank` 很可能变成**顶层导航**——dsh 页面被换成 PDF 查看器而且没有
 * 返回控件，这正是第九轮实测过的形状（下载响应把页面吃掉、退不回 dsh）。
 * iPad / iPhone 的**网页版**（非 standalone）会显示：iOS Safari 里新标签是真标签页，不会吃掉
 * 页面——这条**未真机验证**（本机没有 iOS 环境），真机验完再确认。
 */
import { mediaUrl, type SessionScope } from './api.ts'
import { isPdfPath } from './file-types.ts'
import { showTransientNotice } from './transient-notice.ts'

/** 菜单项的显示条件（集中一处）：只有 PDF 显示；装机版不显示。 */
export function pdfReaderMenuVisible(path: string, standalone: boolean): boolean {
  return isPdfPath(path) && !standalone
}

/**
 * 打开浏览器自带查看器。返回 true = 真的开了新标签；false = 被拦（已给可见提示）。
 * 同步：调用点就在点击回调里，中间没有任何 await。
 */
export function openPdfInBrowserReader(scope: SessionScope, path: string, blockedText: string): boolean {
  const opened = globalThis.window.open(mediaUrl(scope, path), '_blank', 'noopener')
  if (opened === null) showTransientNotice(blockedText)
  return opened !== null
}

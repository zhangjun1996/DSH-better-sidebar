/**
 * transient-notice-20261211: 通用的一次性可见提示。
 *
 * 第十四轮（2026-12-11）从已删除的打印实现里改名而来（原来那个函数只给打印用，名字带 print）。
 * 打印入口整体撤掉后，这个机制**保留**：任何"点了但没能成，又不能静默"的场合都用它
 * （现在的使用者：行菜单「在浏览器 PDF 阅读器中打开」被弹窗拦截时的提示）。
 *
 * 约束（与第九轮起一贯的口径一致）：
 *   - 不做任何顶层导航、不创建 anchor、不依赖 `<dialog>`（装机版里导航会吃掉页面）；
 *   - 自己会在 {@link TRANSIENT_NOTICE_MS} 后消失，定时器与 DOM 节点都有清理路径；
 *   - 连续调用只显示一条（新的换掉旧的，旧定时器先清），不会堆一屏提示；
 *   - 类名走**全局类名**（不进 CSS 模块哈希），产物里可以直接 grep。
 */

/** 全局类名（不走 CSS 模块，见 sidebar.module.css 里 `:global(.dsh-transient-notice)`）。 */
export const TRANSIENT_NOTICE_CLASS = 'dsh-transient-notice'
/** 产物与自检里认这条标记串。 */
export const TRANSIENT_NOTICE_MARK = 'transient-notice-20261211'
/** 自消失时间（有界，必须清）。 */
export const TRANSIENT_NOTICE_MS = 8000

let noticeEl: Element | null = null
let noticeTimer: ReturnType<typeof setTimeout> | null = null

/** 清掉当前提示与它的定时器（幂等；自检与卸载路径都调它）。 */
export function dismissTransientNotice(): void {
  if (noticeTimer !== null) {
    clearTimeout(noticeTimer)
    noticeTimer = null
  }
  if (noticeEl !== null) {
    noticeEl.remove()
    noticeEl = null
  }
}

/** 显示一行可见提示；到点自己消失。重复调用会先撤掉上一条（页面上最多一条）。 */
export function showTransientNotice(text: string): void {
  dismissTransientNotice()
  const doc = globalThis.document
  const notice = doc.createElement('div')
  notice.className = TRANSIENT_NOTICE_CLASS
  notice.setAttribute('role', 'status')
  notice.setAttribute('data-dsh-mark', TRANSIENT_NOTICE_MARK)
  notice.textContent = text
  doc.body.appendChild(notice)
  noticeEl = notice
  noticeTimer = setTimeout(() => { dismissTransientNotice() }, TRANSIENT_NOTICE_MS)
}

/** 自检与调试用：页面上现在有没有这条提示（活性断言读它）。 */
export function isTransientNoticeVisible(): boolean {
  return noticeEl !== null
}

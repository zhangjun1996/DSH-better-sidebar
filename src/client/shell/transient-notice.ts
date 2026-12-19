/**
 * pwa-share-20261220: 一条**通用的一次性可见提示**。
 *
 * 只用于"事情没按预期发生，但用户必须看见"的场合（本轮的使用者：装机版分享下载
 * 退回原下载出口时的那句话）。要求有三条：屏幕上看得见、只留一条、到点自己从 DOM
 * 里摘掉（不留残留、不留悬挂定时器）。
 *
 * 第十四轮（v0.33 补丁线）里它叫别的名字、给打印用；这条链上打印不存在，所以这里
 * 只保留通用形态。**没有第二套提示机制**：需要提示就调这里。
 */
/** 全局类名（不进 CSS 模块哈希，产物里可以直接 grep；样式在 `shell.module.css` 里）。 */
export const TRANSIENT_NOTICE_CLASS = 'dsh-transient-notice'
/** 产物与自检里认这条标记串。 */
export const TRANSIENT_NOTICE_MARK = 'transient-notice-20261220'
/** 自消失时间（有界，必须清）。 */
export const TRANSIENT_NOTICE_MS = 8000

let noticeEl: HTMLElement | undefined
let noticeTimer: ReturnType<typeof setTimeout> | undefined

/** 清掉当前提示与它的定时器（幂等；自检与卸载路径都调它）。 */
export function dismissTransientNotice(): void {
  if (noticeTimer !== undefined) {
    clearTimeout(noticeTimer)
    noticeTimer = undefined
  }
  if (noticeEl !== undefined) {
    noticeEl.remove()
    noticeEl = undefined
  }
}

/**
 * 显示一句话，`TRANSIENT_NOTICE_MS` 后自己消失。重复调用只留最新一条
 * （先把上一条摘掉，不会堆一屏）。约束：不改导航、不建锚点、类名走全局
 * （样式在 `shell.module.css` 的 `:global(.dsh-transient-notice)` 里）。
 */
export function showTransientNotice(text: string): void {
  dismissTransientNotice()
  const el = document.createElement('div')
  el.className = TRANSIENT_NOTICE_CLASS
  el.setAttribute('data-dsh-mark', TRANSIENT_NOTICE_MARK)
  el.setAttribute('role', 'status')
  el.textContent = text
  document.body.append(el)
  noticeEl = el
  noticeTimer = setTimeout(() => {
    dismissTransientNotice()
  }, TRANSIENT_NOTICE_MS)
}

/** 现在有没有提示挂着（自检用）。 */
export function isTransientNoticeVisible(): boolean {
  return noticeEl !== undefined
}

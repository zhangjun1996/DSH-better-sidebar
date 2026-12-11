/* preview-print-20261211: 预览窗工具条的「打印」。
 *
 * 打印口径（写死在这里，两处工具条共用这一个实现）：
 *   1) **可见性法**，不是克隆法。点打印时只给 <body> 加一个标记类，`@media print` 里
 *      先把一切 visibility:hidden，再把打印容器及其子元素 visibility:visible，并把容器
 *      与其到 body 之间的每一层放开 overflow/height（**自然排版**：position:static）。
 *      第十三轮起不再用 position:absolute 搬容器（会把页面当时的滚动偏移带进纸面、裁掉正文左边），
 *      并且这些选择器一律写在 :global() 里（CSS 模块会改名，见 sidebar.module.css 的注释）。
 *      容器内部的工具条一类子树另外用 .dsh-print-hide 直接 display:none。
 *      不克隆 DOM：克隆会把 CSS 模块类名对应的样式与交互态样式丢掉。
 *   2) **绝不打印 CodeMirror 的可见 DOM**。编辑器是虚拟滚动，只渲染可见行，直接印编辑器
 *      只会印出十几行。所以编辑态（纯文本/代码/jsonl，没有预览模式）走**全文纯文本兜底
 *      容器**（一个 <pre>，用 textContent 写入完整文本，保留换行、等宽）。
 *   3) **markdown 预览态印渲染后的效果**（用户定的口径）。判定依据：markdown 预览是整篇
 *      一次性渲染进那个 div（见 TextEditor.tsx 里 className={css.editorMd} 的那个容器），
 *      渲染路径里没有窗口化/懒渲染（IntersectionObserver 只用于「重新可见时重新量一次」，
 *      不参与渲染）。保险起见打印前做一次文本量比对：预览容器里的文本明显少于全文
 *      （阈值 60%）就认定有虚拟化迹象，**自动退回纯文本兜底**，绝不印出缺页。
 *   4) **html 预览降级为纯文本源码** + 一句提示。原因：html 预览是 iframe（正常网页走
 *      route-src 同源帧，桌面壳 + sandbox 走自包含 blob 帧，见 HtmlPreviewFrame.tsx），
 *      父页打印里 sandbox/blob 帧通常是空白。与其给用户一张空白页，不如印源码。
 *   5) **编辑态点打印**：该文件可预览（markdown）→ 自动切到预览、打印、再切回原模式；
 *      切回失败不能停在预览（调用方负责兜底，见 EditorHost/TextEditor 里的 restoreEdit）。
 *      该文件没有预览模式 → 直接走第 2 条的纯文本兜底。
 *   6) **不静默失败**：调用 window.print() 前挂 beforeprint/afterprint 监听记录「打印确实
 *      开始了」；调用后启一个 1.5 秒一次性定时器，到点没有任何打印信号就显示一行**可见**
 *      提示（这个入口没有响应打印 → 改用「下载」存到 iPhone 的「文件」里再打印），并自动
 *      放开让用户可以再点。所有监听与定时器都有清理路径；提示不做任何顶层导航、不创建
 *      anchor（与第九轮同款约束）。
 *   7) 本轮**不做设备门控**：所有入口都显示按钮（iOS 装机版能不能打印要在真机上验，
 *      结论出来再单独一轮处理）。
 */

import { isStandaloneTouch } from './file-download.ts'

/** 标记类与兜底容器都用**全局类名**（不走 CSS 模块哈希），这样 `@media print` 里能用
 *  `:global(...)` 命中，产物里也能直接 grep 到本轮标记串。 */
export const PRINT_MARK = 'preview-print-20261211'
export const PRINT_BODY_CLASS = 'dsh-print-file'
export const PRINT_PLAIN_CLASS = 'dsh-print-plain'
export const PRINT_NOTICE_CLASS = 'dsh-print-notice'
/* round12-print-scope-20261211：打印时「放开层」与「藏 chrome」用的全局类名。
 * 必须是全局类名（不走 CSS 模块），否则 CSS 模块改名后样式命不中——第十轮 c 的
 * `body.dsh-print-file` 就是这么失效的（整页印出来 + 正文左边被裁）。
 * 自检里有一条专门核对：JS 里这两个串与产物 CSS 里出现的类名必须一字不差对上。 */
export const PRINT_OPEN_CLASS = 'dsh-print-open'
export const PRINT_HIDE_CLASS = 'dsh-print-hide'

/** 没观察到打印信号就提示的等待时间（有界，必须清）。 */
export const PRINT_WATCHDOG_MS = 1500
/** afterprint 不触发时的兜底清理时间（有界，必须清）。iOS 上不保证触发 afterprint。 */
export const PRINT_CLEANUP_MS = 4000
/** 预览文本量 / 全文量 低于这个比例就怀疑虚拟化，退回纯文本。 */
export const PRINT_TEXT_RATIO_FLOOR = 0.6

export interface PrintPreviewInput {
  /** 预览态的打印容器（markdown 预览等）。没有预览可印时传 null。 */
  target: Element | null
  /** 全文文本：纯文本兜底容器与「文本量比对」都要用它。拿不到就传 null。 */
  plainText: string | null
  /** 强制走纯文本兜底（html 预览、编辑态且没有预览模式）。 */
  forcePlain: boolean
  /** 1.5 秒没有打印信号时显示的那句话。 */
  noResponseText: string
  /** 走纯文本兜底时在容器 title 里说明「这次印的是纯文本源码」。 */
  plainTitle: string
}

/** 正在打印的守卫：一次打印没收尾之前不再叠加第二份标记类/监听。 */
let printing = false

/* ── round12-print-scope-20261211：打印范围收紧 ─────────────────────────────
 * 用户真机（桌面 Edge + EPSON，截图见我们仓库外的 evidence-round12-print-chrome.png）暴露两处：
 *   ① 标签栏 / 预览-编辑切换 / 工具条 / 状态文字全印到纸上；② 正文左边被裁（标题少几个字、代码行开头被切）。
 * 根因：CSS 模块把 `body.dsh-print-file` 改名成 `body.<哈希>_dsh-print-file`，而 JS 加到 <body> 上的是
 * 全局类名 → 第十轮 c 那组打印规则**一条都没命中**，等于直接印整页；整页进纸面时还带着页面当时的
 * 横向滚动偏移，于是正文左边被切。修法四件：
 *   1) 选择器一律 :global()（见 sidebar.module.css）；
 *   2) 打印根节点自然排版（static，不再 absolute 搬运）；
 *   3) 根节点到 body 之间每层放开 overflow/height（.dsh-print-open）并把滚动偏移归零；
 *   4) 根节点**内部**的 chrome 子树直接 display:none（.dsh-print-hide）——可见性法只隐藏不腾位置，
 *      chrome 留在正文里会印出一大块空白。类名判断不写死哈希：先剥掉 CSS 模块的 `<6位>_` 前缀再比名字。 */

/** CSS 模块的类名前缀是构建期哈希（改源码就可能变），比名字前先剥掉它。 */
function bareClassName(token: string): string {
  return /^[A-Za-z0-9]{6}_(.+)$/.exec(token)?.[1] ?? token
}

/** 哪些子树算「界面外壳」（不该出现在纸面上）。只按剥掉哈希前缀后的**名字**做子串匹配
 *  （类名常是 editorToolbar / fileTabList 这种组合词），换构建、改前缀都不影响。
 *  markdown 渲染出来的正文元素是 h1/p/code 这类标记，不带 CSS 模块类名，不会被误伤。 */
const CHROME_NAME = /toolbar|toolrow|\btabs?\b|tablist|tablabel|header|modeswitch|modetoggle|previewtoggle|toggle|switch|status|hint|note|unsaved|dirty|dot|actions|iconbutton|menubutton|breadcrumb|closebutton/i

function isChromeElement(el: Element): boolean {
  for (const token of (el.className ?? '').toString().split(/\s+/)) {
    if (!token || token === PRINT_HIDE_CLASS || token === PRINT_OPEN_CLASS) continue
    if (CHROME_NAME.test(bareClassName(token))) return true
  }
  return false
}

/** 文本量比对用的归一化：去掉所有空白再比长度（markdown 会加粗体星号、表格竖线之类）。 */
function compactLength(text: string): number {
  return text.replace(/\s+/g, '').length
}

/** 预览容器是不是把整篇都渲染出来了（虚拟化嫌疑检查）。拿不到全文文本时不判（返回 true）。 */
function previewLooksComplete(target: Element, plainText: string | null): boolean {
  if (plainText === null) return true
  const want = compactLength(plainText)
  if (want === 0) return true
  const got = compactLength(target.textContent ?? '')
  return got >= want * PRINT_TEXT_RATIO_FLOOR
}

/**
 * 打一次印。返回 true = 确实调用了 window.print()；false = 本次没打（上一次还在打印中）。
 * 清理（标记类、兜底容器、监听、定时器）无论成功、取消、还是没响应都会发生。
 */
export function printFilePreview(input: PrintPreviewInput): boolean {
  if (printing) return false
  const doc = globalThis.document
  const win = globalThis.window

  // 决定打印根节点：预览容器（且文本量对得上）→ 印渲染效果；否则 → 全文纯文本兜底。
  let root: Element | null = null
  let plainNode: Element | null = null
  const canUsePreview = !input.forcePlain && input.target !== null && previewLooksComplete(input.target, input.plainText)
  if (canUsePreview && input.target !== null) {
    root = input.target
  } else if (input.plainText !== null) {
    plainNode = doc.createElement('pre')
    plainNode.className = PRINT_PLAIN_CLASS
    plainNode.setAttribute('data-dsh-mark', PRINT_MARK)
    plainNode.setAttribute('title', input.plainTitle)
    // textContent（不是 innerHTML）：文件里的 < > & 不会被当标记解析。
    plainNode.textContent = input.plainText
    doc.body.appendChild(plainNode)
    root = plainNode
  }
  if (root === null) return false

  printing = true
  doc.body.classList.add(PRINT_BODY_CLASS)
  root.setAttribute('data-dsh-print-target', PRINT_MARK)

  // 根节点到 <body> 之间每一层都放开，并把当时的滚动偏移归零：不归零就会印在「滚动过的位置」上，
  // 正文左边/上边被切。打印结束后复原。
  const opened: Element[] = []
  const scrolled: Array<{ el: Element; x: number; y: number }> = []
  for (let el: Element | null = root; el !== null; el = el.parentElement) {
    el.classList.add(PRINT_OPEN_CLASS)
    opened.push(el)
    scrolled.push({ el, x: el.scrollLeft, y: el.scrollTop })
    el.scrollLeft = 0
    el.scrollTop = 0
  }
  // 双保险：根节点内部的工具条 / 标签栏 / 模式切换 / 状态区一类子树直接 display:none。
  const hidden: Element[] = []
  for (const el of Array.from(root.querySelectorAll('*'))) {
    if (isChromeElement(el)) {
      el.classList.add(PRINT_HIDE_CLASS)
      hidden.push(el)
    }
  }

  let started = false

  const finish = (): void => {
    if (!printing) return
    printing = false
    doc.body.classList.remove(PRINT_BODY_CLASS)
    root?.removeAttribute('data-dsh-print-target')
    for (const el of opened) el.classList.remove(PRINT_OPEN_CLASS)
    for (const { el, x, y } of scrolled) { el.scrollLeft = x; el.scrollTop = y }
    for (const el of hidden) el.classList.remove(PRINT_HIDE_CLASS)
    plainNode?.remove()
    clearTimeout(watchdog)
    clearTimeout(cleaner)
    win.removeEventListener('beforeprint', onBeforePrint)
    win.removeEventListener('afterprint', onAfterPrint)
  }
  const onBeforePrint = (): void => { started = true }
  const onAfterPrint = (): void => { finish() }

  // 不静默失败：1.5 秒内没有任何打印信号 → 显示可见提示并放开（用户可再点）。
  const watchdog = setTimeout(() => {
    if (started) return
    showPrintNotice(input.noResponseText)
    finish()
  }, PRINT_WATCHDOG_MS)
  // afterprint 不触发（iOS 上不保证）时的兜底清理。
  const cleaner = setTimeout(() => { finish() }, PRINT_CLEANUP_MS)

  win.addEventListener('beforeprint', onBeforePrint)
  win.addEventListener('afterprint', onAfterPrint)

  win.print()
  return true
}

/** 显示那行「这个入口没有响应打印」的可见提示（有界消失，不导航、不建 anchor）。
 *  打印没能开始时（比如全文拿不到）调用方也用它，保证不静默失败。 */
export function showPrintNotice(text: string): void {
  const doc = globalThis.document
  const notice = doc.createElement('div')
  notice.className = PRINT_NOTICE_CLASS
  notice.setAttribute('role', 'status')
  notice.setAttribute('data-dsh-mark', PRINT_MARK)
  notice.textContent = text
  doc.body.appendChild(notice)
  setTimeout(() => { notice.remove() }, 8000)
}

/** 自检与调试用：当前是不是在一次打印里（守卫状态）。 */
export function isPrintingHere(): boolean {
  return printing
}

/* ── round12-pdf-image-20261211：PDF 与图片的打印口径（集中在这一处）───────────
 * 用户口径（真机验收后定）：PDF 的「打印」= 打开让用户打印，不能静默下载，也不能把当前页面换掉。
 * 实测记录（Edge 142，无头 + kiosk 打印，本机环回同源）：
 *   - 「隐藏同源 iframe 指向 pdf → iframe.contentWindow.print()」产物里只有宿主页面（PDF 没进去）；
 *   - 「打印专用容器里放可见 iframe + 顶层 window.print()」能把 PDF 画面送进去，但那是**位图**
 *     （没有文字层）而且 1 页会变 3 页；浏览器自带查看器里打印才是清晰文字。
 * 所以 PDF 走新标签页（浏览器自带查看器），图片走可见性法只印 <img>。 */

/** 装机版为什么不许开新标签（**唯一判定处**，别散落）：iPhone 加到主屏的 standalone 里
 *  `window.open` / `target=_blank` 极可能变成**顶层导航**——dsh 页面被换成 PDF 查看器且没有返回控件，
 *  这正是第 9 轮实测过的形状（下载响应把页面吃掉、退不回 dsh）。装机版改走已验收的分享面板下载 +
 *  可见提示。iOS 上 `window.open` 到底是「跳到 Safari」还是「吃掉当前页」**未验证**（本机无 iOS 环境），
 *  真机验完再决定是否放开这里。 */
export function openPdfInNewTabAllowed(): boolean {
  return !isStandaloneTouch()
}

/** PDF 的「打印」：在点击回调里**同步**调 window.open（先 await 任何东西都会被弹窗拦截），
 *  由用户在浏览器自带 PDF 查看器里打印。被拦 → 可见提示（绝不静默）；**绝不**顶层导航。 */
export function printPdfViaNewTab(url: string, blockedText: string): boolean {
  const opened = globalThis.window.open(url, '_blank', 'noopener')
  if (opened === null) showPrintNotice(blockedText)
  return opened !== null
}

/** 图片的「打印」：可见性法只印那张 <img>（不新标签、不导航、按页宽缩放不裁切）。
 *  没有图片元素时也不静默：给同一句可见提示。 */
export function printImagePreview(container: Element | null, noResponseText: string): boolean {
  if (container === null) {
    showPrintNotice(noResponseText)
    return false
  }
  return printFilePreview({
    target: container,
    // 图片没有「全文文本」可兜底：拿不到图片就走上面的可见提示。
    plainText: null,
    forcePlain: false,
    noResponseText,
    plainTitle: '',
  })
}

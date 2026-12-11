# 我们相对官方 v0.33.0 的全部改动

（这份是 dsh-better-sidebar-patches/CHANGES.md 的副本，随源码补丁序列一起放在仓库里，方便 GitHub 上直接看。）

> 读者：插件的维护者本人（用户）。目的：一页看清"改了什么、为什么改、怎么回滚、什么会把改动抹掉"。
> 记录时间：2026-12-09 02:10（Asia/Shanghai）

## 0. 一句话结论

一共 **九轮改动**，全部落在客户端（其中第七轮已回滚，由第九轮替代）。当前线上：
`lib/client.js` = **`f05cae7e13fb`**，源码 `FileTree.tsx` = `a2a678998e05`、`locales.ts` = `8e46b761d8b8`、`sidebar.module.css` = `e40a007f5b0c`。
服务端代码、插件配置项、dsh 本体**一行未改**。全套自检 **25 项 0 失败**，iPhone 真机验收通过。

## 1. 为什么改起来麻烦（三条前提，不懂这三条就会踩坑）

| 事实 | 影响 |
| --- | --- |
| 浏览器只加载**构建产物** `lib/client.js`；CSS 与中英文案都内联在这一个文件里（类名前缀 `nArs4W_`） | 必须**源码与产物两边同步改**，否则下次有人从源码构建就会把改动改掉 |
| 本机离线构建跑不通（依赖不齐） | 产物只能**手工/脚本级文本替换**；每轮都用"文本锚点"生成器（不依赖行号）以便在新基线上重放 |
| profile 里登记的是**注册表版本号** `dsh-better-sidebar: 0.33.0`（不是本地目录） | **任何 install / 升级 / 甚至插件开关联动出的依赖对齐，都会把产物换回官方原版，九轮一次抹光** |

生效方式（重要）：改完**只刷新浏览器**；iPhone 装机版还要**彻底退出 App 再重开**。**不要**为了生效去关/开插件（会触发 pnpm 对齐 → 覆盖补丁），**绝不重启** `dsh-web.service`。

## 2. 改动一览（按轮次）

| 轮次 | 改了什么 | 为什么 | 涉及文件 | 状态 |
| --- | --- | --- | --- | --- |
| 1 | **按住文件名约 0.5 秒弹出行菜单** | iOS Safari **从不触发** `contextmenu`，行菜单（含"下载"）在触屏上根本打不开 | 产物（当年手工改，**无生成器**） | 在线 |
| 2 | 行尾常驻「**⋯**」按钮（点它弹同一菜单） | 长按不好发现，给一个看得见、所有设备都有的入口 | 产物 + `FileTree.tsx` + `sidebar.module.css` | 在线 |
| 3 | 「**@文件**」圆片常驻显示 | 让它不依赖悬停/选中 | 产物 + CSS | 已被第 5 轮取代 |
| 4 | **装机版里单个文件下载改走系统分享面板**（"存储到'文件'"） | 装机版没有下载管理器，直接下载会被换成**退不回去的全屏文件预览页** | 产物 + `FileTree.tsx` + `locales.ts` | 在线，真机可用 |
| 5 | 「⋯」「@文件」**默认隐藏**；鼠标悬停 / 键盘焦点 / **最近点按的行** / 选中行 四种状态成对显示 | 两个按钮常驻太占地方；又发现普通单击会**清空选中**，"选中才显示"在触屏上等于永不显示 → 改成新增 React 状态 `touchedPath` | 产物 + `FileTree.tsx` + CSS | 在线 |
| 6 | 工作区**根行**也接进"点一下出现" | 根行原本**没有任何点击监听**（只有拖放和右键），点它什么都不发生 | 产物 + `FileTree.tsx`（CSS 只加注释） | 在线 |
| 7 | 打包 zip 走分享面板 + `.zip` 类型标签按扩展名纠正 | 同第 4 轮，但打包是"下载一次即销毁" | 产物 + `FileTree.tsx` + `locales.ts` | **已回滚**（见第 5 节事故） |
| 8 | 「@文件」圆片**自己吞掉按住事件** | 按住圆片 ≥480ms 会"弹菜单 + 同时引用"两件事都发生，误引用 | 产物 + `FileTree.tsx` | 在线 |
| 10 | 文件列表**按名称排序改成自然序**（`file-2` 排在 `file-10` 前） | 字典序把 10 排到 2 前面，跟用户在文件管理器里的直觉不符 | 源码 `file-tree-sort.ts` + `FileTree.tsx` + CSS 注释 | 在线（真机待验） |
| 10b | 「**变更**」视图的排序也改成同一套自然序 | 两个地方排序不能排成两种样子 | 源码 `changes/change-tree.ts` | 只在提交序列里，**未装机** |
| 10c | 预览窗右上角那一排加「**下载**」「**打印**」（插在刷新之后、文件树开关之前；两处工具条共用同一实现） | 手机上打开一个文件后想存下来或打印，原来只能从侧栏行菜单绕；打印走浏览器打印 | 源码 `file-download.ts`、`file-print.ts`、`preview-actions.tsx`、`EditorHost.tsx`、`TextEditor.tsx`、`locales.ts`、`sidebar.module.css` | 只在提交序列里，**未装机**；iOS 能否打印待真机验（所以配了 1.5 秒可见提示兜底） |

| 12① | **打印只印正文**：打印规则的选择器全部改成 `:global()`；打印根节点改自然排版（不再 `position:absolute` 搬运）；根节点到 body 每层放开 overflow/height 并把滚动偏移归零；根节点内部的工具条一类子树直接 `display:none` | 真机（桌面 Edge + EPSON）实测：标签栏 / 预览-编辑切换 / 工具条 / 状态区全印到纸上，正文左边还被裁。根因是 CSS 模块把 `body.dsh-print-file` 改名，那组打印规则一条都没命中 | 源码 `sidebar.module.css`、`file-print.ts` | 源码已改，**待真机复验** |
| 12② | 图片 / PDF / 音视频 / 超限大文件的**下载全部改走同一个函数**（`file-download.ts`）；图片显示出来并能打印（可见性法只印 `<img>`）；PDF 的「打印」= **同步开新标签页**，在浏览器自带 PDF 查看器里打印；被弹窗拦截 / 装机版都有可见提示 | 手机上打开 pdf、图片原本只能"下载来查看"，没有打印入口；把 PDF 塞进父页打印管道实测只能出位图且页数会变多 | 源码 `binary-download.tsx`、`PdfView.tsx`、`builtins/media-preview.tsx`、`LargeFileView.tsx`、`file-print.ts`、`locales.ts` + 19 份词典、`sidebar.module.css`、`tests/editor-large-file.spec.tsx` | 源码已改，**待真机复验**（iOS standalone 行为未验证） |

| 14① | **打印相关全部撤掉**（预览窗「打印」按钮、`file-print.ts` 整个实现、CSS 里那组 `:global` 打印规则、词典 7 个打印键、`data-dsh-print-target-candidate` 标记）；`showPrintNotice` 改名成通用一次性提示 `showTransientNotice`；PDF/图片的类型判定挪进 `file-types.ts` | 用户决定：不要再加下载+打印相关改动。另外第十二轮实测发现**主预览路径上根本加不了打印按钮**（见下面「为什么移除打印」） | 源码 `file-print.ts`（删）、`preview-actions.tsx`、`EditorHost.tsx`、`TextEditor.tsx`、`PdfView.tsx`、`binary-download.tsx`、`sidebar.module.css`、`locales.ts` + 19 份词典；新增 `transient-notice.ts`、`file-types.ts` | 源码已改 |
| 14② | 侧栏**行菜单**加「**在浏览器 PDF 阅读器中打开**」：只对 `.pdf` 显示；装机版不显示；点击里同步 `window.open(内联 mediaUrl, '_blank', 'noopener')`；被拦给可见提示 | 用户只要这一个入口：把 PDF 交给浏览器自带查看器（那里能打印、缩放、搜索），插件不再自己实现打印管道 | 源码 `pdf-reader-open.ts`（新）、`FileTree.tsx`、`locales.ts` + 19 份词典；测试 `tests/file-tree-open-pdf-reader.spec.tsx` | 源码已改；iPad/iPhone 网页版**未真机验证** |

## 3. 每轮的关键约束与代价（当时的判断依据）

- **第 4 轮（单文件分享）**：只在"独立窗口 + 粗指针 + 系统愿意收文件"三条同时成立时才走分享；**64 MiB 体积闸门在读文件体之前**判断（不把整包塞进手机内存）；任何失败**只回退一次**老下载；用户在面板里取消（`AbortError`）**静默不报错**。
- **第 5 轮（默认隐藏）**：显示规则写成**一条** CSS 规则覆盖两个按钮的四种状态，避免两边不同步；用 React 状态而不是直接改 DOM 类名，因为文件树每 2.5 秒轮询 git 状态会重渲染、把 DOM 上的手工标记抹掉。附带好处：按钮收起后**文件名可用宽度多约 80.8 像素**（≈6 个中文字）。
- **第 6 轮（根行）**：只加一个**纯写状态**的点击监听（不打开、不选中、不展开、不 `stopPropagation`、不加 `role`/`tabIndex`/`aria`）；副作用是键盘仍然走不到根行。**根行仍没有「⋯」、长按也打不开菜单**——用户明确决定不补。
- **第 9 轮（打包）**：三条硬约束决定了形状——① 打包产物 **GET 一次即销毁**（服务端 release + 删临时文件，TTL 5 分钟），所以**分享失败不能回退下载链接**（第二次必 404，还会把错误 JSON 当文件存下来）；② `navigator.share` **必须在用户点按手势里**，而"打包完成"是在 250ms 轮询里发现的 → **必然多点一次**；③ 装机版里**任何把页面导航走的动作**（含 `blob:` 临时地址）都可能换成没有返回控件的系统文件页 → 所以超时/失败出口一律**不导航**。
- 全部改动都**不影响桌面与普通 Safari 标签页**（第 9 轮用"逐字节相等"断言锁死，不是只比计数）。

## 4. 已验收 / 未验收

- **真机验收通过**（2026-12-09，iPhone 装机版）：① 打包完不点、等 45 秒 → 只出现"没有保存"提示且页面不动，之后可重新打包；② 点「保存到文件」→ 系统面板只弹一次，能存进"文件"，取消则无事发生；③ 打包完再点「压缩并下载」→ 重新发请求。
- 由真机结果得两条结论：**45 秒这个值可用**（不必调 60 秒）；**`.zip` 能被分享面板接受** ⇒ **不必**在服务端类型表里补 `.zip`。
- 机器侧：全套自检 **25 项 0 失败**；每轮都有**负向对照**（同一脚本跑未打补丁的产物必须挂，防止断言空转）。
- **未验证**：可访问性（根行键盘可达）、其它语言的文案（只补了中英两份，其余语言回落英文）。

## 5. 一次线上事故与教训（第七轮）

**症状**：iPhone 装机版点"压缩并下载"完全无反应，连打包转圈都没有。
**根因**（已复现，不是猜）：为了防止重复消费一次性下载，代码把"防重复"开关**无限期按住**，等用户去点新加的「保存到文件」；而那个按钮长在**只在选中非空时出现的工具条**里、解释文字在列表顶部（手机上滚一下就看不见）→ 用户**再点一次**，被开关**静默吞掉**（不发请求、不转圈、不报错）。
**为什么 144 条自检没抓住**：测的是片段而非连续执行序列；全部是"不会重复下载"这类**安全性**断言，**没有一条活性断言**（用户换动作后功能最终还能用），也没验按钮是否常驻可见。
**由此定下的规矩**（已固化为门禁）：执行式自检（连续原文 + 按真实语义工作的迷你框架，跑完整点击序列）、**活性断言**（任何置守卫的路径必须有有界出口并跑到出口真的发生）、**可见性断言**（新控件的渲染条件从产物里抽出求值，必须常驻可见且与解释文字同处）、**不导航断言**（出口附近不得出现下载链接动作，并配一个"故意塞下载链接"的合成篡改对照证明它有牙齿）。

## 6. 会把改动抹掉的操作（务必记住）

1. **官方安装 / 升级 / pnpm 对齐** → 产物换回官方原版（`54edf6321cda`），九轮一次没。
2. **插件开/关（`set_bundle`）** → 也会触发 profile 依赖对齐，同样覆盖（2026-12-09 00:40:36 实测发生，当时连长按补丁都没了）。
3. 因此：**上线后固定跑一条自检**；**生效只靠刷新**；万一开关过，**立刻**用安装脚本补回来。

## 7. 指纹链与回滚阶梯

```
官方原版 54edf6321cda
 → 40c79172a987（1 长按） → e0e930851f7e（2 ⋯） → 7c173638f607（3 @文件常驻）
 → 180ff01d1c6a（4 单文件分享） → d28f8ef2d82c（5 默认隐藏 + 点按出现）
 → bd040d99e26b（6 根行） → 9085746d15e8（7 打包分享） → 991ad1b555c5（8 圆片吞事件）
 → 回滚第 7 轮：ec205506a909（= 1,2,3,4,5,6,8）
 → f05cae7e13fb（9 打包安全版，当前线上）
```

插件目录里的备份（`lib/client.js.bak-*`，每轮一份，按后缀区分）就是回滚阶梯；`.bak-longpress-20261208` = 最初官方原版。

## 8. 常用命令

```bash
cd dsh-better-sidebar-patches            # 本目录

bash run-all-selfchecks.sh               # 全套自检（应：总计 25 项，失败 0 项）
bash apply-sidebar-touch-patch.sh --check   # 线上补丁齐不齐
bash apply-round9-archive-safe.sh --check   # 只看第九轮（OK-R9 / NEED-R9 / MISSING-ROUND）
bash apply-round9-archive-safe.sh --rollback # 退回第九轮之前
bash build-all.sh                        # 从官方原版按轮重放，逐轮断言指纹（第 1 轮无生成器，断链处已标注）
```

## 9. 明确没做的事（避免以后被当成"漏做"）

- 服务端代码一行未改（打包路由、`MEDIA_TYPES` 缺 `.zip` 都保持原样——真机证明不需要补）。
- 插件配置项未改。
- 根行不加长按菜单 / 「⋯」（用户决定）；根行不加键盘可达性。
- 单文件分享失败时的兜底仍是老下载链接（装机版会进预览页）——已知遗留，列名公示。
- 超过 64 MiB 的打包仍走老自动下载（会进预览页），提示文案已写明原因。
- 文案：中文与英文是我们写的原文；其余 19 份词典**键已补齐**（19 × 12 个键，值直接用英文原文），
  所以可见行为与"缺键回落英文"完全一致，但那些语言里没有本地化译文（要译的话是后续的事）。

## 怎么从我们仓库安装（第 11 轮起的正式路线）

我们不改官方发版流程，只是把**打了补丁的 v0.33.0** 打成自己的构建标记，从 GitHub Release 装。

1. 版本号形式：`0.33.0-patched.1`（SemVer 的 build metadata，dsh 按精确版本接受）。
   这是**我们的构建标记，不是官方版本**；官方 `0.33.0` 与它内容不同（多了十轮补丁）。
2. 构建与打包（在打了补丁的分支上）：
   ```
   git clone --branch dsh-patched/v0.33.0 git@github.com:zhangjun1996/DSH-better-sidebar.git
   cd DSH-better-sidebar && pnpm install --frozen-lockfile && pnpm run build && npm pack
   ```
   `pnpm run build` 含 `tsc -p tsconfig.build.json` 类型检查，必须过。
3. 把 `dsh-better-sidebar-0.33.0-patched.1.tgz` 传到 GitHub Release 当资产，然后：
   ```
   dsh plugin --profile web add "https://github.com/zhangjun1996/DSH-better-sidebar/releases/download/v0.33.0-patched.1/dsh-better-sidebar-0.33.0-patched.1.tgz"
   ```
4. **不要**用 git 来源直接装（`github:zhangjun1996/DSH-better-sidebar`）：pnpm 11 默认拒绝让 git 来源的包跑构建脚本
   （报「needs to execute build scripts but is not in the "allowBuilds" allowlist」，白名单键含 commit 哈希），
   那样装进去的是没有 `lib/` 产物的源码包。
5. 装机必须**整套产物**一起换（`lib/client.js`、`lib/client-registry.js`、`lib/client-editor.js`、
   `lib/client-mermaid.js`、`lib/client-terminal.js`、`lib/client-locale.js`、`lib/index.js`）：
   `dsh.plugin.json` 里 `"main": "./lib/client-registry.js"` 说明侧栏代码有**两份编译副本**，只贴 `client.js`
   会让注册通道跑官方版；而且构建版把 CSS 模块类名前缀改写了（官方 `nArs4W_` → 构建版 `Ypxwna_`），
   混装会出现类名对不上。同一轮构建产物里所有包的前缀互相一致，这条已进自检断言。
6. 版本号约定见下一节；`tests/service.spec.ts` 的三处锁步测试已改成认我们的构建标记（见该节）。
7. 未验证项（如实写，不算通过）：仓库自带的**挂载冒烟** `pnpm test:mount`（真实宿主 + Chromium）
   本机没有浏览器环境，**没有跑过**。它的用途是钉住"插件挂载无页面报错、文件树能打开并加载编辑器块"，
   我们在浏览器外的环境只能靠产物级自检 + 真机验收补这块。

## 重放注意事项（抬基线时照这份做，别再踩）

- 官方标签是**附注标签**：`v0.33.0` 的标签对象是 `e04a946b`，它指向的**提交是 `0f4b87c4`**。
  `git rev-parse v0.33.0` 给的是标签对象，建分支/比对提交要用 `v0.33.0^{commit}`。
- **词典补键别按「正好两个空格缩进」匹配键名**：上游个别词典行是 3 空格缩进
  （例：`locales-ja.ts` 里 `previewLongLineNotice` 在 180 行、缩进 3 空格）。按两空格匹配会把它
  当成缺失、再插一遍英文，结果是**盖掉日文译文 + 对象里出现重复键**。补键脚本要用缩进无关的匹配，
  补完逐份查一遍重复键，再跑 `pnpm vitest run tests/locales.spec.ts`。
- **上游删过的辅助函数要当场核对**：0.33.0 删了 `useSubmenuFlip(rowMenu)`，行菜单落点改成
  `anchorPoint={{ x, y }}`；我们的长按/⋯ 菜单本来就是数值坐标，所以只要删掉那个调用即可。
  `builtinFolderIcon` 也从 `(expanded, 14)` 变成 `(14)`（三处调用点）。
- **`pnpm test` 里有一条上游自带的失败**：`tests/git.spec.ts > never lets a branch operand reach
  git as an option (checkout)`，官方 v0.33.0 干净工作树上同样失败（本机 git 2.43.0）→ 不是我们引入的。

## 为什么移除打印（第十四轮，2026-12-11）

**用户决定**：不要再加下载 / 打印相关的改动；只保留一个"切到浏览器默认 PDF 阅读器"的右键菜单项。
打印实现（`file-print.ts` 那整套：可见性法、纯文本兜底容器、1.5 秒不静默提示）因此**整体删除**，
预览窗 / PDF 面板 / 二进制面板里的打印按钮也删掉，词典里的 7 个打印键一并删。
**下载全部保留**（`file-download.ts` 与它在六处查看器 / 行菜单的接入）。

### 一条重要事实：预览窗那一排属于宿主，我们加不上按钮（防止以后又往错处加）

- 插件从 **DSH 0.1.7 起主动让出 `image / pdf / binary-download` 三类只读预览**
  （见 `src/client/builtins/viewers.tsx` 开头注释：宿主自带的 code / spreadsheet / office / pdf / image
  预览有缩放与自动刷新）。所以用户平时打开 PDF / 图片，看到的是**宿主的预览窗**；
  那一排（含刷新）是**宿主的公共工具条**，宿主前端不在本机磁盘，**我们加不上按钮**。
- 我们在 `PdfView.tsx` 里加的按钮**只出现在变更视图的 diff 面板**（`changes/DiffPane.tsx` 走插件的 PdfView），
  平时打开 PDF 永远看不到；`builtins/media-preview.tsx` 只服务音视频。
- 插件自己剩下的预览只有 **markdown / html / jsonl / code**（`code` 是 `exts: []` 的兜底可编辑查看器）。
- 结论：第十二轮②里"PDF / 图片已支持下载打印"这条**在主预览路径上不成立**——那句话只对
  插件自己的面板（图片二进制面板、变更视图 PDF、音视频、超限大文件）成立。

### 上游建议（不在本次改动里）

宿主的预览窗应该自带「下载 / 打印」：文件已经在用户屏幕上，却要绕到侧栏行菜单去存，
或者靠新标签页换到浏览器查看器才能打印。将来可以给 dsh 宿主提 issue / 需求。

## 已知限制（下载与 PDF 打开，第十四轮更新）

- **插件不再实现任何打印**：没有打印按钮、没有打印 CSS、没有打印词典键。产物级断言守着这点
  （`printFilePreview` / `data-dsh-print-target` / `dsh-print-file` / `@media print` 打印块 = 0 命中）。
- **PDF 交给浏览器**：行菜单「在浏览器 PDF 阅读器中打开」= 同步 `window.open(内联 URL, '_blank', 'noopener')`。
  URL 必须用与预览 / iframe 同一个 `mediaUrl(...)`；**不能用下载路由**（带 `Content-Disposition: attachment`，
  开出来是存文件而不是阅读器）。判定与开新标签都集中在 `pdf-reader-open.ts` 一处。
- **装机版（standalone 触屏）不显示这一项**：那里开新标签很可能变成**顶层导航**，把 dsh 页面换成
  PDF 查看器且没有返回控件（第 9 轮实测过的形状）。**iOS 上 `window.open` 究竟跳 Safari 还是吃掉当前页
  → 未验证**（本机无 iOS 环境）。iPad / iPhone 的**网页版**会显示这一项，同样**未真机验证**。
- **被弹窗拦截不能静默**：`window.open` 返回 `null` → 通用一次性可见提示（`transient-notice.ts`，
  8 秒自消失、重复调用只留一条、DOM 与定时器都清理）。
- **`pnpm test:mount` 从未跑过**（本机没有浏览器 / Chromium 挂载环境），「未验证项」照此登记。

- **PDF 的「打印」不是直接出纸**：点它 = **新标签页**打开该文件的 URL，由浏览器自带 PDF 查看器打印（文字清晰）。
  原因（本机 Edge 142 无头 + kiosk 打印实测）：把 PDF 塞进父页打印管道——隐藏同源 iframe +
  `iframe.contentWindow.print()` 产物里**只有宿主页面**（PDF 根本没进去）；改成"打印媒体里可见的 iframe"
  能把画面送进去，但那是**位图（没有文字层）**而且**1 页会变 3 页**。
- **装机版（`navigator.standalone`）不调 `window.open`**：走已验收的分享面板下载 + 可见提示
  「存到『文件』后再打开打印」。判定集中在 `file-print.ts` 的 `openPdfInNewTabAllowed()` 一处。
  原因：standalone 里新标签极可能变成**顶层导航**，把 dsh 页面换成 PDF 查看器且没有返回控件（第 9 轮实测过的形状）。
  **iOS 上 `window.open` 到底是跳 Safari 还是吃掉当前页 → 未验证**，真机验完再决定要不要放开。
- **图片打印按页宽缩放、不裁切**（`@media print` 里对 `[data-dsh-print-target] img` 统一放开）。
- **深色主题打印**：兜底容器颜色只能取主题令牌（`--dsw-alias-label-primary`，插件没有硬编码颜色的豁免面），
  深色主题下印出来会偏浅 —— 待真机验完单独处理。
- **`pnpm test:mount` 从未跑过**（本机没有浏览器/Chromium 挂载环境），PATCHES.md「未验证项」照此登记。

## 版本号约定

- `package.json` 与 `dsh.plugin.json` = `0.33.0-patched.1`：官方基线 `0.33.0` + 我们的构建标记 `-patched.N`
  （semver 的**预发布**形式）。dsh 接受这个精确版本，插件列表里一眼认出是我们的包；抬基线时改的是 `0.33.0` 那一段。
- **为什么不是 `+patched.N`（build metadata）**：实测 `pnpm pack` 打出来的文件名会**丢掉 `+` 之后的部分**
  （`dsh-better-sidebar-0.33.0.tgz`，与官方版同名），仓库里按版本号拼 tarball 名的测试
  （`tests/market-manifest.spec.ts`、`tests/plugin-meta.spec.ts`）因此找不到文件；
  而且 `tests/market-manifest.spec.ts` 的"精确 semver"不接受 build metadata。预发布形式两头都过，
  tarball 名保留标记（`dsh-better-sidebar-0.33.0-patched.1.tgz`），安装 URL 与之一致。
- `src/client/service.ts` 的 `SIDEBAR_SERVICE_VERSION` 保持官方基线 `0.33.0`
  （它描述的是"我们实现的是哪一版宿主契约"，不是"这是第几次构建"）。
- 因此仓库的锁步测试改成：去掉标记后的基线必须等于 `SIDEBAR_SERVICE_VERSION`，且 `package.json` 上必须
  写着 `-patched.N`。一条断言没删，只是把"相等"拆成"基线相等 + 标记在位"。
- 每次发布同时改 `package.json` / `dsh.plugin.json` 的 `-patched.N`，标签用 `v0.33.0-patched.N`。

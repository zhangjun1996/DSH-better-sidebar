# 我们相对官方 v0.35.1 的全部改动

> 这份文件只描述**我们私有补丁线**（分支 `dsh-patched/v0.35.1`）相对官方 tag `v0.35.1` 多出来的东西。
> 官方仓库的规范见 [AGENTS.md](AGENTS.md) 与 [docs/](docs/)；这里不重复那些规则。

## 0. 一句话结论

分支上现在带**两条**改动：

1. **在手机上按住文件行约 0.5 秒会弹出行菜单**（含工作区根行）——已随
   `v0.35.1-patched.1` 发布，见下面第 1–3 节。
2. **装机版（加到主屏的 PWA）里点「下载」改走系统分享面板**——第十六轮做的，
   标记串 `pwa-share-20261220`，见下面第 6 节；**尚未发布**（发布顺序由 lead 定）。

我们以前做过的其它改动（自然序排序、行尾「⋯」按钮、@文件常驻、
打包下载安全退出、预览窗下载/打印、PDF 阅读器菜单）**这条线上不带**。

## 1. 这条改动解决什么

iOS Safari **从不为"按住"派发 `contextmenu` 事件**（手机浏览器也没有右键）。
文件行菜单（复制路径 / 引用 / 下载 / 新建…）此前只有两个入口：右键、或行尾那个
只在悬停时出现的按钮。于是手机上打开插件侧栏后，**行菜单根本打不开**。
修法：按住一行不动超过 `LONG_PRESS_MS`（480 毫秒）就用**同一个 setter** 打开**同一个菜单**。

## 2. 落在哪里

| 文件 | 改了什么 |
| --- | --- |
| `src/client/explorer/FileTree.tsx` | 三个常量（`LONG_PRESS_MS=480` / `LONG_PRESS_SLOP_PX=10` / `LONG_PRESS_CLICK_MS=800`）；`RowActions` 多四个成员（`touchStart` / `touchMove` / `touchEnd` / `takeLongPressClick`）；`FileRow`、`DirRow`、`RootRow` 三行各挂 `onTouchStart/onTouchMove/onTouchEnd/onTouchCancel`；`handleContextMenu` 拆出**唯一的开窗入口** `openRowMenuAt(path, isDir, x, y)`（右键与长按都走它，两者不可能走偏）；长按计时器 + 卸载清理；`rowMenuRef` 镜像（计时器到点时若已有菜单开着就不抢） |
| `src/client/explorer/explorer.module.css` | `.explorerName`（文件名那一段）加 `-webkit-touch-callout: none` 与 `user-select: none` |

标记串：`longpress-touch-20261220`（源码与 CSS 注释里都写着，将来抬基线按它找）。

### 四条行为约束（都在代码注释里写死）

1. **不 `preventDefault`**：否则列表不能用手指滚动。
2. **移动超过 10 像素 = 滚动**，取消这次按压（不然每滑一下都弹菜单）。
3. **按压成功后吃掉随后那一次 click**：iOS 在长按之后还会补一个 click，
   不吃掉就会"弹了菜单又打开文件"。这个标记只活 800 毫秒、用过即复位，
   所以后面真正的点击不会被误吞；`RootRow` 本身没有点击激活，所以不接这个开关。
4. **只挂触摸事件**：鼠标、键盘、拖放的代码**一行没动**，语义保持原样。

CSS 那条为什么必须：iOS 按住文字会触发系统的"选择/拷贝"气泡，
它会在我们的计时器到点之前**取消按压**，长按就白按了。只作用于文件名那一段，
行内重命名输入框、标签页、编辑器、聊天的原生选择都不受影响。

## 3. 怎么验

### 仓库内测试（这一轮特意补上，方便以后再抬基线）

`tests/files/file-tree-longpress-menu.spec.tsx`，挂真组件 + jsdom，6 条：

| # | 断言 | 性质 |
| --- | --- | --- |
| ① | 按住超过阈值 → 菜单打开；点菜单里的「删除」弹出的确认框写的名字就是**被按住那一行** | 锚点核对 |
| ② | 快速轻点（不到阈值）→ 菜单**不**打开，且点击行为照旧（文件照常打开） | 反向 |
| ③ | 按住过程中移动超过阈值（就是在滚动）→ 取消，菜单**不**打开 | 反向 |
| ④ | 桌面右键仍然照常打开同一个菜单（不回归） | 回归 |
| ⑤ | 工作区**根行**长按也打开菜单，且拿到的是目录菜单（有「新建文件夹」、没有「下载」） | 完整性 |
| ⑥ | 组件卸载后按压计时器不留下悬挂触发（不报错、也不凭空造出菜单） | 活性 |

**这两条反向控制确认过测试有牙齿**：把 `LONG_PRESS_MS` 改成 90000 → ①⑤ 挂；
把 `LONG_PRESS_SLOP_PX` 改成 100000 → 只有 ③ 挂。都改回原值后才继续。

### 真机（必须做，本机没有 iOS 环境）

iPhone Safari：打开会话侧栏 → 手指按住某个文件名不动约半秒 → 行菜单应当弹出；
再快速点同一个文件 → 应当是打开文件、不弹菜单；按住并上下滑动列表 → 不应弹菜单。
若长按无反应，先确认 CSS 里 `-webkit-touch-callout` 那条还在（被系统气泡取消是最常见原因）。

## 4. 抬基线注意事项（第十五、十六轮实测发现，下次照这份做）

- **目录重构**：文件树从 `src/client/FileTree.tsx` 搬到 **`src/client/explorer/FileTree.tsx`**；
  API 在 `src/client/shell/api.ts`；CSS 从 `sidebar.module.css` 改名成
  **`src/client/explorer/explorer.module.css`**。测试也跟着分区：`tests/files/`、`tests/core/`、
  `tests/contracts/`、`tests/editor/`、`tests/sidechat/`。**别做 cherry-pick，照新结构重写。**
- **`dsh.plugin.json` 已经不存在**：版本串只在 **`package.json`**。`SIDEBAR_SERVICE_VERSION` 仍在
  `src/client/service.ts`，官方值是 `'0.35.1'`，不动它。
  - **产物入口只剩七个，`client-registry.js` 没有了**（本轮实测：`lib/` 下只有
    `client.js`、`client-editor.js`、`client-locale.js`、`client-mermaid.js`、`client-terminal.js`、
    `clues.js`、`index.js`；源码与 `package.json` 里 `client-registry` 0 命中）。
    也就是说**侧栏代码只有一份拷贝**：0.33 线当年"同一个改动要在 `client.js` 和
    `client-registry.js` 两处都要有、少一处就假绿"的坑在新版**不存在**了
    （本轮的长按改动在产物里只出现在 `client.js`，5 处）。
    反过来也要注意：**别照旧习惯去 registry 里找代码**，自检脚本里那道
    "两条通道一致"的断言在新版没有对象可断，留着会永远空转。
- **版本锁步测试的写法变了**：现行那条在 `tests/core/service.spec.ts`，断言
  `SIDEBAR_SERVICE_VERSION === package.json.version`（**完全相等**）。我们把版本写成
  `0.35.1-patched.1`（预发布形式；不能用 `+patched`，`npm pack` 会把 build metadata 从
  tarball 文件名里去掉，`tests/contracts/market-manifest.spec.ts` 按文件名拼路径会挂），
  所以锁步测试改成"去掉 `-patched.N` 标记后必须等于 `SIDEBAR_SERVICE_VERSION`，且版本里必须写着这个标记"。
  这条适配放在**版本提交**里，跟版本串一起走。
- **官方 `v0.35.1` 自己的构建是红的**（与我们的改动无关）：`pnpm run build` 里的 `tsc` 阶段
  报 `src/client/sidechat/conversation-draft.ts(407,72): error TS2345`（把 `string` 的 `sessionId`
  传给 `sessionIds.includes(...)`，那里要的是带品牌的 `SessionId`）。同一报错在
  `git worktree add /tmp/official-0351 v0.35.1` 的干净工作树里**一字不差地复现**，
  所以归属官方 tag（TypeScript 5.6.2，照 lockfile 装）。我们这条改动**没有新增任何 tsc 报错**。
  想证明我们的改动能打包，用 `pnpm run bundle`（asset + tsdown，不含 tsc）→ 通过。
- **`pnpm install` 会跑 `prepare`**（= asset 生成 + tsdown），所以 `lib/` 会被重建；
  `lib/` 不在 git 里，不算验收产物。市场受管安装要求发布清单里不含 install/prepare 那类脚本
  （见 `AGENTS.md`），打包时由发布流程处理，我们不动。
- **`tests/git.spec.ts` 那条 `--end-of-options` 用例在 git 2.43 上会挂**（官方线同样挂，不是我们的问题）。
- **`pnpm test:mount`（真实宿主挂载冒烟）本机没跑过**：没有浏览器/Chromium 挂载环境。
  这一轮改的是文件树的承载面，按 AGENTS.md 属于"必跑 `test:mount`"的范围 → **登记为未验证**。

- **`pnpm test` 不给 spec 做类型检查**：spec 里类型写错，全量测试照样全绿；只有
  `pnpm run typecheck` / `build` 会揭。第十六轮就被揭过两处（事件参数用了 DOM 的 `MouseEvent`
  而不是 React 的；`DownloadLink` 的 `children` 是必填属性，不能用 `createElement` 第三参）。
  ⇒ 每条改动都要单独看 typecheck 的报错清单，并跟"官方自带那一条"逐字对比，别只看 test。
- **皮肤有契约门禁**：`tests/contracts/ui-consistency.spec.ts` 卡 CSS 里的 `box-shadow`
  （只许 `none` / `inset…` / `var(--dsw-shadow-lv2|lv3)` / `var(--ds-sidebar-shadow-floating|popover)`），
  还卡自定义属性前缀（只许 `--dsw-`/`--ds-`/`--dsh-`）。手写阴影会被挡下（本轮就被挡过一次）。
- **词典键集相等有守卫**：`tests/contracts/locales.spec.ts` 要求 zh/en 与六份懒加载词典
  （`src/client/locales/{de,es,fr,ja,pt,ru}.ts`）键集**完全相等**。加一个键＝改八处。
- **下载出口是单点**：`ui/kit.tsx` 的 `DownloadLink` 是全站唯一的下载锚点（注释里写着"四个界面
  以前各自切过这份配方"），行菜单那条走 `explorer/FileTree.tsx` 的 `downloadFile`。
  要改下载行为就改 `shell/file-download.ts` 一处，别在查看器里复制锚点。

## 5. 已验收 / 未验收

| 项 | 状态 |
| --- | --- |
| `pnpm install --frozen-lockfile` | ✅ 通过，lockfile 未变更 |
| `pnpm run lint`（`eslint .`） | ✅ 0 error |
| `pnpm run bundle`（打包） | ✅ 通过，产物里能看到 `touchStart: handleRowTouchStart` / `LONG_PRESS_MS` / `onTouchStart` |
| `pnpm run build` | ❌ 挂在 `tsc` 阶段，**官方 v0.35.1 同样挂**（见上面第 4 节） |
| `pnpm run typecheck` | ❌ 同上，唯一报错来自官方文件 |
| `pnpm test` 全量 | 见分支上的验收读数（唯一失败项归属官方线时会在提交说明里写清） |
| 新 spec 6 条 | ✅ 全过，并经两次反向控制确认有牙齿 |
| iPhone 真机长按 | **未验证**（本机无 iOS 环境） |
| `pnpm test:mount` | **未验证**（本机无挂载环境） |

## 6. 第二条改动：装机版里单文件下载改走系统分享面板（`pwa-share-20261220`）

### 6.1 解决什么
iOS 装机版**没有下载管理器**。原来那条下载出口（`downloadUrl(...)` + `<a download>`，
靠把顶层文档导航到带 `Content-Disposition: attachment` 的响应）在装机版里会换成一个
**关不掉的系统文件页**（WebKit Bug 290847），dsh 页面就地没了 —— 用户点「下载」等于把当前页面丢掉。
改法：把字节取进内存 → 造 `File` → `navigator.share({files})` 交给系统分享面板，
用户从中选「存储到 "文件"」/AirDrop/其它 app，**dsh 页面原地不动**。

### 6.2 落在哪里（改动面就这些，别处一律没碰）
| 文件 | 落点 |
| --- | --- |
| `src/client/shell/file-download.ts`（新） | 判定 + 分享链 + 回退 + 出口，**只此一处**：`isStandaloneHere`、`canShareFilesHere`、`downloadThroughAnchor`、`shareSavedFile`、`downloadSingleFile`、`fileDownloadClick`、常量 `SHARE_MAX_BYTES = 64 MiB` |
| `src/client/shell/transient-notice.ts`（新） | 通用一次性可见提示（看得见 / 只一条 / 8 秒自摘）。本轮唯一使用者是这里的兜底 |
| `src/client/shell/shell.module.css` | `:global(.dsh-transient-notice)` 一段，配色与阴影全用主题令牌（`--ds-sidebar-shadow-popover`，被 `tests/contracts/ui-consistency.spec.ts` 逼出来的写法） |
| `src/client/explorer/FileTree.tsx` | 行菜单「下载」的出口换成 `downloadSingleFile({sessionId, cwd}, path)`（原来那段 anchor 代码搬进 `downloadThroughAnchor`，语义一字未改） |
| `src/client/ui/kit.tsx` | `DownloadLink` 多一个**可选** `onClick`（纯管道、不带策略；不传时组件行为一字不差） |
| 四处查看器：`builtins/media-preview.tsx`、`editor/LargeFileView.tsx`、`editor/PdfView.tsx`、`editor/BinaryDownload.tsx` | 各自那条 `<DownloadLink>` 上挂 `onClick={fileDownloadClick(scope, path)}` |
| `src/client/locales/index.ts` + `locales/{de,es,fr,ja,pt,ru}.ts` | 两个新键 `downloadShareUnavailable` / `downloadShareFailed`（八份词典同步，`tests/contracts/locales.spec.ts` 有键集相等守卫） |

### 6.3 四条行为约束
1. **面板必须紧跟点击手势**：点击回调里同步发起，路上只允许 `fetch` 与读 body 两次 await；
   任何多余 await 会把 iOS 的 transient activation 吃掉，面板就弹不出来（旧线踩过）。
2. **能力判定不嗅探 UA**：装机版用 `matchMedia('(display-mode: standalone)') || navigator.standalone`；
   能力用空 `File` 探针现场问 `navigator.canShare`。UA 里既没有"装机版"这个状态，也拦不住
   iPadOS 桌面模式/套壳浏览器，猜错还会把本来正常的下载换成一次可能被挡的分享。
3. **兜底必须看得见**：`canShare` 为假、`share` 抛非取消错误、响应非 2xx → 回退原 anchor 出口
   （`fallbackOnce` 保证**只回退一次**）＋一句一次性提示。
   超过 64 MiB 是个例外：**静默**回退（这是为内存刻意选的路径，不是故障）。
4. **取消静默**：用户在面板里取消（`AbortError`）→ 不回退、不提示、不报错。
   另外：**非装机版（手机浏览器网页版、桌面）一字未改**，连点击事件都不拦。

### 6.4 怎么验
仓库内 spec：`tests/files/file-download-share.spec.tsx`（挂真 `FileTree` / 真 `DownloadLink`，7 条）
① 装机版走 `share`，且收到的 `File` 名字=被点那个文件、字节数对，anchor 0 次；
② 反向：非装机版走 anchor、`share` 0 次；③ `canShare` 假 → anchor＋可见提示（并验 8 秒自摘）；
④ `share` 抛错 → anchor＋提示且**只回退一次**；⑤ `AbortError` → 安静（anchor 0、提示 0）；
⑥ 超过 64 MiB → 直接 anchor、不读 body、无提示；⑦ 查看器那条链接装机版 `defaultPrevented`、网页版不拦。
**三条反向控制实测有牙齿**：把 `isStandaloneHere()` 写死 `return false` → ①③④⑤⑦ 挂（5 挂 2 过）；
删掉 `AbortError` 那行 → 只有 ⑤ 挂；把提示调用去掉 → 只有 ③④ 挂；三处都改回原样才提交。

真机（本机无 iOS 环境，必须补）：装机版里点某个文件的「下载」→ 应弹出系统分享面板
（可选「存储到 "文件"」），**dsh 页面不能被换走**；选「存储到文件」后文件真的落到"文件" app；
网页版 Safari 与桌面 Chrome 点下载行为与改动前一致（直接进下载管理器/下载目录）；
iOS 15 以下（`canShare` 为假）应看到兜底下载＋一句提示。

### 6.5 本轮这条的已验收 / 未验收
| 项 | 状态 |
| --- | --- |
| 新 spec 7 条 | ✅ 全过，三条反向控制确认有牙齿 |
| `pnpm run typecheck` | 只剩官方自带的那一处报错，**没有新增** |
| `tests/contracts/locales.spec.ts`（词典键集相等） | ✅ 19 过 |
| `tests/contracts/ui-consistency.spec.ts` + `theme.spec.ts`（皮肤令牌） | ✅ 过（第一版手写 `box-shadow` 被契约挡下，已换成令牌） |
| iPhone 装机版真机 | **未验证**（本机无 iOS 环境） |
| `pnpm test:mount` | **未验证**（本机无挂载环境） |
| 大文件真实 >64 MiB 的下载 | **未验证**（只在 spec 里用声明的 `content-length` 模拟） |

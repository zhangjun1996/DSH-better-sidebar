# 我们相对官方 v0.35.1 的全部改动

> 这份文件只描述**我们私有补丁线**（分支 `dsh-patched/v0.35.1`）相对官方 tag `v0.35.1` 多出来的东西。
> 官方仓库的规范见 [AGENTS.md](AGENTS.md) 与 [docs/](docs/)；这里不重复那些规则。

## 0. 一句话结论

本轮只带**一条**改动：**在手机上按住文件行约 0.5 秒会弹出行菜单**（含工作区根行）。
我们以前做过的其它改动（自然序排序、行尾「⋯」按钮、@文件常驻、装机版分享下载、
打包下载安全退出、预览窗下载/打印、PDF 阅读器菜单）**这一轮一律不带**。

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

## 4. 抬基线注意事项（本轮实测发现，下次照这份做）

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

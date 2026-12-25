# AGENTS.md

本文件为 AI 协作代理(以及新贡献者)提供本项目的上下文与约定。修改本项目前请先阅读。

## 项目概述

夜莺自制的北京公共交通线路图展示站点。纯静态站点(HTML/CSS/原生 ES6 模块,无前端框架、无构建步骤),通过 GitHub Pages 与 Gitee Pages 托管。目前包含三张线路图:北京市轨道交通线路图、夜班车线路图、快速公交线路图。

## 目录结构

- `index.html` — 主页,三张地图入口卡片
- `pages/map_page.html` — 通用地图查看页(所有地图共用,通过 `?name=` 选择)
- `pages/style.css` — 全站样式(使用 CSS 自定义属性 + `clamp()` 响应式)
- `pages/scripts/`
  - `config.js` — 地图目录、显示名、最新成图像素尺寸(`mapSizes`)的映射,以及 `rootUrl`
  - `map_page.js` — 地图页入口控制器;缩放按钮与键盘操作
  - `get_latest_map.js` — 拉取 `latest.json`、预留占位、加载图片、初始化 Panzoom,以及出错提示 `showMapError`
  - `get_json.js` — 通用 JSON 获取(基于 `fetch`)
  - `set_info.js` — 渲染版本号/日期/更新内容
  - `get_params.js` — URL 参数解析
  - `contact.js` — 公众号二维码的点击开合(主页与地图页共用)
  - `home.js` — 主页脚本:访问量的显示、入口卡片悬停底图的预加载
  - `vendor/panzoom.min.js` — 本地化的 Panzoom 库(timmywil/panzoom,图片缩放;全局名是 `Panzoom`)
- `build/get_map_info.py` — 构建脚本:扫描版本目录、JPG→WebP 转换、生成 `info.json` 与 `latest.json`
- `maps/<MapName>/<YYYYMMDD>/` — 各版本地图数据(`.jpg` 原图、`.webp` 展示图、`info.json` 版本信息)

## 数据流

1. 主页链接到 `map_page.html?name=rail_beijing`(或 `night_beijing` / `brt_beijing`)
2. `map_page.js` 读取 `name` 参数,从 `config.js` 查到地图目录与显示名
3. `get_latest_map.js` 拉取 `maps/<MapName>/latest.json`(仅含最新版本一项),得到最新版本目录;按 `config.js` 里登记的成图尺寸先预留出同样大小的占位,再加载对应 `.webp`,图片 `onload` 后初始化 Panzoom
4. 再拉取该版本的 `info.json` 渲染版本号、日期、更新内容(拿不到时只影响这一块,地图照常可用)

## 构建与数据约定(重要)

- 添加新版本:在 `maps/<MapName>/` 下新建 `<YYYYMMDD>/` 目录,放入 `.jpg`,手写该目录的 `info.json`(`version` / `time{year,month,day}` / `latest` / `comment[]`),然后**必须**在仓库根目录运行 `python build/get_map_info.py`。脚本会:把 `.jpg` 转 `.webp`、重新生成顶层 `info.json`(全部版本数组)与 `latest.json`(最新版本单项)。
- 版本目录名必须是 `YYYYMMDD`(脚本解析前 8 位字符为日期)。
- 顶层 `info.json` 与 `latest.json` 由脚本生成,**不要手改**;每版本的 `info.json` 由人工维护。
- 所有 `info.json` 日期字段统一用 `time` 键(非 `date`),值为 `{year, month, day}`。
- 版本 `info.json` 的 `time` 必须与目录名日期一致。
- 推送到 GitHub 后 `.github/workflows/update_map_info.yml` 会运行同一脚本，并把缺失的 `.webp` 与顶层 JSON 自动提交回来；本地已按上述步骤构建过时 CI 不会有改动。Pillow 版本以 `requirements.txt` 为准，本地与 CI 用同一版本才能保证 webp 输出一致。

## 前端约定

- 原生 ES 模块,无框架、无打包。Panzoom 已本地化到 `pages/scripts/vendor/`,用 `<script defer>` 加载,勿改回 CDN。
- 不要为单张地图新建独立 HTML 页;统一走 `map_page.html?name=` + `config.js` 注册(legacy 独立页已删除)。
- 数据获取用 `fetch`(见 `get_json.js`),不要回退到 XMLHttpRequest。
- 任何来自 JSON 等外部数据的内容,必须用 `textContent` / DOM API 写入节点,**禁止**用 `innerHTML` 拼接(防 XSS),见 `set_info.js`。
- 加载指示器(loading 动画/文案)只能在资源真正 `onload` 后隐藏,不要在设置 `src` 时就隐藏。
- 地图容器高度由图片自然宽高比撑开,不要写死 `height` 或用 JS 计算高度。
- 样式优先复用 `:root` 中的 CSS 自定义属性;响应式字号用 `clamp()`,小屏适配在 `@media (max-width:600px)` 内调整。新增颜色、间距、字号先在 `:root` 加变量,不要在规则里散落新的色值。
- `index.html` 与 `map_page.html` 中的"联系作者"区块内容相同,修改时需同步两处(已加注释提示)。

## 地图缩放(Panzoom)

- 这个库导出的全局名是 `Panzoom`(`window.Panzoom`)。写成小写的 `window.panzoom` 会得到 `undefined`,缩放整个失效且不报错(2026-06-30 换成这个库之后就是这样,一直到 2026-12 修正)。
- 库自带拖拽与双指缩放,但**不绑定滚轮**;滚轮、缩放按钮、键盘(`+` / `-`、方向键、`0`)都在 `map_page.js` 里绑定。
- Panzoom 只在下一帧里把变换写到页面,并且每次缩放、平移前会**实测图片此刻渲染出来的尺寸**来计算比例和平移范围。由此有两条硬性要求:
  - 地图容器不能有内边距。它的 `contain: "outside"` 只扣边框、不扣内边距,容器留白会被当成"需要放大的部分"(20px 内边距就会让图片一加载变成 102%)。留白放在容器的外边距里。
  - 新增任何缩放、平移的入口都要经过 `map_page.js` 里的 `act()`,不要直接调用 `pz.zoomIn()` 之类。`act()` 会先停掉上一次缩放的过渡,否则紧接着的操作会按"过渡走到一半的尺寸"计算,例如放大后马上点缩小没有反应。
- 图片加载前按 `config.js` 的 `mapSizes` 预留占位,尺寸登记对了页面才不会在图片出现时跳动。某张图的画板尺寸变了要同步改 `mapSizes`;`build/get_map_info.py` 发现最新成图与登记不一致时会打印 `WARNING`。
- 出错提示统一走 `get_latest_map.js` 的 `showMapError(message, links)`(地址无效、信息或图片加载失败都用它),由它负责收起操作提示和缩放控件,不要在别处直接改这些元素。

## 可访问性(2026-12 按无障碍规范整理,改版时保持)

- 所有操作都能用键盘完成,焦点可见(`:focus-visible` 是全局样式,不要用 `outline: none` 去掉)。
- 文字颜色用 `:root` 里的变量,正文对比度不低于 4.5:1。
- 装饰性图片 `alt=""`;地图图片的 `alt` 由脚本写成"图名 + 版本 + 日期"。
- 不能有只能靠悬停完成的操作:公众号二维码有按钮可点、可按 Esc 收起;入口卡片本身就是链接。
- 触屏(`pointer: coarse`)下可点区域至少 44px;动效遵守 `prefers-reduced-motion`。

## 运行与验证

- 本地预览:在仓库根目录运行 `python -m http.server 8765`,访问 `http://localhost:8765/index.html`;`pages/map_page.html?name=foo` 可以查看出错提示页。
- 构建依赖:Python 3 + Pillow(`requirements.txt`)。

## 提交规范

- 提交信息使用中文,参考现有提交(如 `feat(地图数据): 添加...`、`auto update map info`)。
- 添加地图数据后,顶层 `info.json`、`latest.json`、新生成的 `.webp` 一并提交。

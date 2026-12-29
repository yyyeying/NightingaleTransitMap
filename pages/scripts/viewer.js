// 线路图查看器：决定“什么时候能动、用什么方式动”，图怎么动交给 Panzoom。
//
// 内嵌在页面里：
// - 桌面（精确指针）可以拖拽；缩放走 Ctrl / 触控板双指、双击、按钮和键盘；普通滚轮留给页面滚动，不把人困在图里。
// - 触屏设备不拦截手势，页面照常滚动；点按图片进入全屏。
// 全屏：图按宽度铺满屏幕——宽屏上整张图缩进去会在两侧留一大片空白，所以宽度占满、上下超出视口，拖拽或方向键移动；
// 竖屏上图本来就比屏幕“胖”，铺满宽度就是整张可见。拖拽、双指、滚轮都能缩放。优先用全屏 API，不支持时（如 iPhone Safari）
// 用固定定位的覆盖层兜底；两种情况都按模态处理——焦点留在查看器里，Esc 退出，退出后焦点还给触发它的按钮。
//
// 图分两层（都在 viewer-surface 里，由 Panzoom 一起变换）：平时显示缩小过的“屏幕展示图”；电脑上放大到它不够清楚时，
// 才把原始分辨率的大图叠上来。手机永远不加载大图：它解码后要占近 1 GB 内存，画不出来就是整页白屏。
//
// 关于 Panzoom 的三条硬性约束（都是踩过的坑）：
// 1. 它只在下一帧里把变换写到页面上，而且每次缩放、平移前都会实测图片此刻渲染出来的尺寸。
//    所以任何程序化操作之前都要先调用 settle()：停掉上一次的过渡，并把内部状态立刻写进样式。
//    否则会按“过渡走到一半”或“上一步还没写进去”的尺寸计算。
// 2. 它的父元素（viewer-frame）不能有内边距：contain 计算只扣边框、不扣内边距。
// 3. 尺寸变化（进入 / 退出全屏、窗口缩放）之后，要按“视口中心对准图上的哪一点”重新套用视角，不能沿用旧的位移值。
import { debounce } from "./format.js";
import { canPaint } from "./map_image.js";

const MAX_SCALE = 8;
const DOUBLE_TAP_FACTOR = 1.6;
const ZOOM_STEP = Math.exp(0.3);    // 每按一次放大 / 缩小按钮（或键盘 + / −）的倍数，和 Panzoom 自带的 zoomIn 一致（约 1.35）
const WHEEL_SENSITIVITY = 0.0025; // 滚轮每像素的缩放量：鼠标滚轮一格（约 120 像素）≈ 放大 1.35 倍
const KEY_PAN_DISTANCE = 80;      // 方向键每次移动 80 屏幕像素
const FOCUSABLE = "a[href], button:not([disabled]), [tabindex]:not([tabindex='-1'])";

const createViewer = ({ viewer, frame, surface, coarsePointer, anyCoarse, reduceMotion, onViewChange, onAnnounce, getUpgrade }) => {
    const $ = (id) => document.getElementById(id);
    const zoomInBtn = $("zoom-in");
    const zoomOutBtn = $("zoom-out");
    const zoomResetBtn = $("zoom-reset");
    const zoomLevel = $("zoom-level");
    const expandBtn = $("viewer-expand");
    const collapseBtn = $("viewer-collapse");

    let pz = null;               // Panzoom 实例，图片加载后才创建
    let interactive = false;     // 当前是否响应拖拽 / 滚轮 / 键盘
    let expanded = false;        // 是否处于全屏（包括覆盖层兜底）
    let currentView = { x: 0.5, y: 0.5, width: 0, zoomed: false };
    let opener = null;           // 进入全屏时拥有焦点的元素，退出后还给它
    let lastTap = 0;
    let lastTouchZoom = 0;
    const tapStarts = new Map();

    // 系统开了“减少动态效果”时，按钮和键盘触发的缩放不做过渡
    const animate = () => !reduceMotion.matches;

    // 每次操作之前调用：Panzoom 把变换留到下一帧才写进样式，但每次操作前实测的是“此刻渲染出来的尺寸”。
    // 所以这里先停掉上一次缩放的过渡，并把它内部的最新状态立刻写进样式，它量到的尺寸才是对的。
    // （不做这一步的话：带过渡的缩放之后紧接着的操作会按“走到一半”的尺寸计算；同一步里先缩放再平移，平移会被错误收敛。）
    const settle = () => {
        const options = pz.getOptions();
        pz.setStyle("transition", "none");
        options.setTransform(surface, { x: pz.getPan().x, y: pz.getPan().y, scale: pz.getScale() }, options);
    };
    const act = (operation) => (...args) => {
        settle();
        operation(...args);
    };

    // 视角 = 视口（viewer-frame）中心对准图上的哪一点（0–1，相对未缩放的图）以及图在屏幕上的宽度（像素）。
    // 用宽度而不是“相对倍数”来记缩放：内嵌和全屏下图的基准宽度不同，倍数相同不代表看得一样大；
    // 宽度与屏幕无关，写进分享链接后，在别的设备上也是同样的放大程度。
    //
    // Panzoom 的变换是 scale(s) translate(x, y)：位移先按图的局部坐标算、再随缩放一起放大，所以“视口中心对着图上的哪一点”
    // 是 0.5 − 位移 / 图的宽度。全屏时图（#viewer-surface）比视口高，两者的中心错开 (视口 − 图) / 2，要一并扣掉。
    const getView = () => {
        if (!pz) {
            return { ...currentView };
        }
        const pan = pz.getPan();
        const scale = pz.getScale();
        const width = surface.offsetWidth || 1;
        const height = surface.offsetHeight || 1;
        return {
            x: (frame.clientWidth - width) / (2 * scale * width) + 0.5 - pan.x / width,
            y: (frame.clientHeight - height) / (2 * scale * height) + 0.5 - pan.y / height,
            width: scale * width,
            zoomed: scale > 1.005
        };
    };

    const setView = (view) => {
        // 还没有真实尺寸时算出来的倍数和位移都没有意义，直接不动
        if (!pz || frame.clientWidth <= 1 || frame.clientHeight <= 1) {
            return;
        }
        const width = surface.offsetWidth || 1;
        const height = surface.offsetHeight || 1;
        const scale = Math.min(Math.max(view.width / width, 1), MAX_SCALE);
        act(() => {
            if (scale <= 1.001) {
                // 铺满宽度（最小倍数）。全屏时图比视口高，铺满之后仍要平移到视角指定的那一带
                pz.reset({ animate: false });
            } else {
                pz.zoom(scale, { animate: false });
                // 缩放之后要先把它写进样式再平移，否则平移那一步量到的是缩放前的尺寸（见 settle）
                settle();
            }
            // 让视口中心对准图上的 (view.x, view.y)（getView 的逆运算）；位移会被 Panzoom 的 contain 收敛，不会把图拖出可视范围
            pz.pan((frame.clientWidth - width) / (2 * scale) + width * (0.5 - view.x),
                   (frame.clientHeight - height) / (2 * scale) + height * (0.5 - view.y),
                   { animate: false });
        })();
    };

    // ---------- 原始大图（只给电脑） ----------
    // 页面平时显示的是缩小过的展示图。电脑上放大到展示图不够清楚时，再把原始分辨率的图补进来，叠在展示图上面、
    // 跟着一起变换。只给没有触摸屏、内存够用的电脑加载：手机上解码这张图要占近 1 GB 内存，失败时页面会整片白屏。
    // 第一次够到阈值时加载一次，之后缩回去也不卸载。
    let upgradeRequested = false;
    const maybeUpgrade = () => {
        const upgrade = getUpgrade();
        if (!upgrade || upgradeRequested || !pz) {
            return;
        }
        if (coarsePointer.matches || anyCoarse.matches) {
            return;
        }
        if (typeof navigator.deviceMemory === "number" && navigator.deviceMemory < 4) {
            return;
        }
        if (navigator.connection && navigator.connection.saveData) {
            return;
        }
        // 图在屏幕上的宽度（设备像素）超过展示图自身的宽度之后，再放大就是在拉伸它的像素、会发虚
        const shown = pz.getScale() * (frame.clientWidth || 1) * (window.devicePixelRatio || 1);
        if (shown <= upgrade.nativeWidth) {
            return;
        }
        upgradeRequested = true;
        const full = upgrade.image;
        full.onload = async () => {
            // 画不出来就什么都不做：展示图还在底下，不影响使用。这张图解码慢，多等一会儿，别退化成在主线程里同步解码
            if (await canPaint(full, 15000)) {
                full.hidden = false;
            }
        };
        full.onerror = () => {};
        full.src = upgrade.src;
    };

    const syncControls = () => {
        const scale = pz ? pz.getScale() : 1;
        const atMin = !pz || scale <= 1.01;
        zoomLevel.textContent = `${Math.round(scale * 100)}%`;
        zoomInBtn.disabled = !pz || scale >= MAX_SCALE - 0.01;
        zoomOutBtn.disabled = atMin;
        zoomResetBtn.disabled = atMin;
        frame.classList.toggle("is-zoomed", !atMin);
        maybeUpgrade();
    };

    const announce = debounce((scale) => onAnnounce(`缩放 ${Math.round(scale * 100)}%`), 600);

    // 分享链接里的视角套用完成之后，才允许把视角写回网址；否则会先把“还没放大”的状态写回去，把链接毁掉
    let ready = false;
    // 分享链接里要求套用的视角。套用之后页面的可用宽度还可能变（滚动条出现或消失等），在用户动手之前一直以它为准重新套用；
    // 用户一开始操作就作废，之后尺寸变化只保持“当前看到的地方”
    let pendingView = null;
    // 用户动手（指针、滚轮、键盘、按钮）：分享链接里的视角不再有优先权
    const takeOver = () => {
        pendingView = null;
    };
    frame.addEventListener("pointerdown", takeOver);
    frame.addEventListener("wheel", takeOver, { capture: true, passive: true });

    const handleChange = () => {
        // 图片来自缓存时，加载完成的回调可能早于页面第一次排版，这时查看器的宽高还是 0：
        // 算出来的视角没有意义，不能拿去更新读数或写回网址
        if (frame.clientWidth <= 1 || frame.clientHeight <= 1) {
            return;
        }
        currentView = getView();
        syncControls();
        announce(pz.getScale());
        if (ready) {
            onViewChange(currentView);
        }
    };

    const setInteractive = (on) => {
        if (!pz || on === interactive) {
            return;
        }
        if (on) {
            pz.bind();
        } else {
            pz.destroy();
        }
        interactive = on;
        frame.classList.toggle("is-interactive", on);
    };

    // 图片真正加载完成之后调用一次。initialView 是分享链接里带的视角，没有就停在“适应宽度”
    const mount = (initialView) => {
        if (typeof window.Panzoom !== "function") {
            console.error("Panzoom is not loaded; zoom and pan are unavailable.");
            viewer.classList.add("no-zoom");
            syncControls();
            return;
        }
        // Panzoom 作用在 surface 上：里面叠着的两张图跟着一起变换。noBind：先不绑定指针事件，由 setInteractive 决定什么时候开始响应
        pz = window.Panzoom(surface, {
            maxScale: MAX_SCALE,
            minScale: 1,
            startScale: 1,
            contain: "outside",
            cursor: "",
            noBind: true
        });
        surface.addEventListener("panzoomchange", handleChange);
        // 触屏设备内嵌时不拦截手势，页面照常滚动；进入全屏后再打开
        setInteractive(!coarsePointer.matches);
        ready = !initialView;
        if (initialView) {
            pendingView = initialView;
            // 两件事都可能打乱套用，所以用帧回调分两步做，不依赖定时器（后台标签页里定时器可能很久才触发，
            // 帧回调则在标签页可见后的第一帧就会执行）：
            // 1. 页面在第一次排版之前查看器还没有真实尺寸，要等；
            // 2. Panzoom 初始化后会异步把位移归零一次，可能发生在套用之后，所以下一帧要核对。
            requestAnimationFrame(function applyInitialView() {
                if (frame.clientWidth <= 1 || frame.clientHeight <= 1) {
                    requestAnimationFrame(applyInitialView);
                    return;
                }
                setView(pendingView);
                requestAnimationFrame(() => confirmInitialView(getView(), 0));
            });
        }
    };

    // 核对刚套用的视角有没有被 Panzoom 的初始化收尾、或者套用之后页面尺寸的变化改掉；改掉了就再套用一次。
    // 判断时和“实际套用后的状态”比较（而不是和请求值比较），因为位移本来就会被 contain 收敛，否则会陷入死循环；
    // 重新套用时按请求值重算，宽度才是按此刻的框子算的。
    const confirmInitialView = (applied, attempts) => {
        const now = getView();
        const changed = Math.abs(now.x - applied.x) > 0.002 || Math.abs(now.y - applied.y) > 0.002 || Math.abs(now.width - applied.width) > 2;
        if (changed && attempts < 5) {
            setView(pendingView);
            requestAnimationFrame(() => confirmInitialView(getView(), attempts + 1));
            return;
        }
        currentView = now;
        syncControls();
        ready = true;
    };

    // ---------- 缩放与平移的入口 ----------

    // 滚轮：内嵌时只认 Ctrl / 触控板双指，普通滚轮留给页面滚动；全屏时普通滚轮也缩放
    frame.addEventListener("wheel", (event) => {
        const pinch = event.ctrlKey || event.metaKey;
        if (!interactive || !pz || (!pinch && !expanded)) {
            return;
        }
        // 同时拦掉浏览器自己的 Ctrl + 滚轮页面缩放
        event.preventDefault();
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? frame.clientHeight : 1;
        const factor = Math.exp(-(event.deltaY || event.deltaX) * unit * WHEEL_SENSITIVITY);
        act(() => pz.zoomToPoint(pz.getScale() * factor, event))();
    }, { passive: false });

    const zoomAtPoint = act((point) => pz.zoomToPoint(pz.getScale() * DOUBLE_TAP_FACTOR, point));

    frame.addEventListener("dblclick", (event) => {
        if (!interactive || performance.now() - lastTouchZoom < 500) {
            return;
        }
        event.preventDefault();
        zoomAtPoint(event);
    });

    // 触屏双击：记下每次按下时的位置，抬起时几乎没有移动才算“点按”，避免把双指缩放结束时的抬手当成双击
    frame.addEventListener("pointerdown", (event) => {
        tapStarts.set(event.pointerId, { x: event.clientX, y: event.clientY, at: event.timeStamp });
    });
    frame.addEventListener("pointerup", (event) => {
        const start = tapStarts.get(event.pointerId);
        tapStarts.delete(event.pointerId);
        if (!start || !interactive || event.pointerType !== "touch") {
            return;
        }
        if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) {
            lastTap = 0;
            return;
        }
        if (start.at - lastTap > 300) {
            lastTap = start.at;
            return;
        }
        lastTap = 0;
        lastTouchZoom = performance.now();
        zoomAtPoint(event);
    });

    // 按钮 / 键盘缩放：绕视口中心缩放，视口中心对着的那一点不动。算法和 Panzoom 的 zoomToPoint 相同（焦点按它内部的口径给），
    // 这样可以保留过渡动画。不用它自带的 zoomIn：那会绕图布局盒的中心缩放，内嵌时两者重合；全屏时图比视口高，
    // 布局盒中心落在可见范围之外，每放大一级视野就往下滑一截
    const zoomBy = (factor) => act(() => {
        const scale = pz.getScale() * factor;
        // 焦点按 Panzoom 内部的口径给（见它的 zoomToPoint）：视口中心相对“图布局盒中心”的位置，乘以目标倍数
        const focal = {
            x: (frame.clientWidth - surface.offsetWidth) / 2 * scale,
            y: (frame.clientHeight - surface.offsetHeight) / 2 * scale
        };
        pz.zoom(scale, { animate: animate(), focal });
    })();

    const panBy = act((dx, dy) => {
        // 平移量按图片自身的坐标计算，换算成屏幕上的 KEY_PAN_DISTANCE 像素
        const step = KEY_PAN_DISTANCE / pz.getScale();
        pz.pan(dx * step, dy * step, { animate: animate(), relative: true });
    });
    // 键盘：方向键按“移动视野”的方向平移（上 = 看到更上方），+ / - 缩放，0 复位，F 全屏
    const keyActions = {
        "+": () => zoomBy(ZOOM_STEP),
        "=": () => zoomBy(ZOOM_STEP),
        "-": () => zoomBy(1 / ZOOM_STEP),
        "_": () => zoomBy(1 / ZOOM_STEP),
        "0": act(() => pz.reset({ animate: animate() })),
        "f": () => toggleFullscreen(),
        "F": () => toggleFullscreen(),
        ArrowUp: () => panBy(0, 1),
        ArrowDown: () => panBy(0, -1),
        ArrowLeft: () => panBy(1, 0),
        ArrowRight: () => panBy(-1, 0)
    };
    frame.addEventListener("keydown", (event) => {
        const action = keyActions[event.key];
        if (!action || !pz || !interactive || event.altKey || event.ctrlKey || event.metaKey) {
            return;
        }
        event.preventDefault();
        takeOver();
        action();
    });

    // 按钮和键盘都是用户的主动操作：从这一刻起以“当前看到的地方”为准
    for (const button of [zoomInBtn, zoomOutBtn, zoomResetBtn]) {
        button.addEventListener("click", takeOver);
    }
    zoomInBtn.addEventListener("click", keyActions["+"]);
    zoomOutBtn.addEventListener("click", keyActions["-"]);
    zoomResetBtn.addEventListener("click", keyActions["0"]);

    // ---------- 全屏 ----------

    const applyExpandedState = () => {
        viewer.classList.toggle("is-expanded", expanded);
        // 覆盖层兜底时锁住页面滚动；全屏 API 自己会处理
        document.documentElement.classList.toggle("has-overlay", expanded && document.fullscreenElement !== viewer);
        frame.setAttribute("role", expanded ? "dialog" : "region");
        if (expanded) {
            frame.setAttribute("aria-modal", "true");
        } else {
            frame.removeAttribute("aria-modal");
        }
        expandBtn.hidden = expanded;
        collapseBtn.hidden = !expanded;
        // 全屏时任何设备都响应手势；回到内嵌后，触屏设备重新把滚动手势还给页面
        setInteractive(expanded || !coarsePointer.matches);
        syncControls();
    };

    const restoreFocus = () => {
        if (opener && typeof opener.focus === "function" && document.contains(opener)) {
            opener.focus();
        }
        opener = null;
    };

    const enterFullscreen = async () => {
        if (expanded || !pz) {
            return;
        }
        opener = document.activeElement;
        if (document.fullscreenEnabled && viewer.requestFullscreen) {
            try {
                await viewer.requestFullscreen();
            } catch (error) {
                // 被拒绝时不报错给用户，改走下面的覆盖层
                console.warn("Fullscreen request was rejected; using the overlay instead.", error);
            }
        }
        if (document.fullscreenElement !== viewer) {
            // 没有元素级全屏能力：用固定定位的覆盖层兜底
            expanded = true;
            const view = currentView;
            applyExpandedState();
            setView(view);
        }
        // 走全屏 API 时，后面的收尾由 fullscreenchange 处理器完成
        collapseBtn.focus();
    };

    // 退出全屏后：桌面内嵌还能继续拖拽，放大过的话保留视角（同样的放大程度）；触屏设备内嵌不响应手势，停在放大的局部会动不了，
    // 所以回到“适应宽度”。全屏时没有放大过的话也回到“适应宽度”：全屏的框子比内嵌略宽（两侧不留白），
    // 照搬像素宽度会让内嵌的图停在 101% 这种不上不下的倍数
    const viewAfterExit = (view) => (interactive && view.zoomed ? view : { x: 0.5, y: 0.5, width: 0 });

    const exitFullscreen = async () => {
        if (!expanded) {
            return;
        }
        const view = currentView;
        if (document.fullscreenElement === viewer) {
            try {
                await document.exitFullscreen();
            } catch (error) {
                console.warn("Exiting fullscreen failed.", error);
            }
            return;
        }
        expanded = false;
        applyExpandedState();
        setView(viewAfterExit(view));
        restoreFocus();
    };

    // 进 / 退全屏也是用户的主动操作
    const toggleFullscreen = () => {
        takeOver();
        return expanded ? exitFullscreen() : enterFullscreen();
    };

    // 覆盖层兜底时 Esc 由这里处理（全屏 API 时浏览器自己退出）；Tab 始终在查看器里循环
    viewer.addEventListener("keydown", (event) => {
        if (!expanded) {
            return;
        }
        if (event.key === "Escape" && document.fullscreenElement !== viewer) {
            event.preventDefault();
            exitFullscreen();
            return;
        }
        if (event.key !== "Tab") {
            return;
        }
        const items = [...viewer.querySelectorAll(FOCUSABLE)].filter((node) => node.getClientRects().length > 0);
        if (!items.length) {
            return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        const outside = !viewer.contains(active);
        if (event.shiftKey && (active === first || outside)) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && (active === last || outside)) {
            event.preventDefault();
            first.focus();
        }
    });

    document.addEventListener("fullscreenchange", () => {
        const nowExpanded = document.fullscreenElement === viewer;
        if (nowExpanded === expanded) {
            return;
        }
        expanded = nowExpanded;
        const view = currentView;
        applyExpandedState();
        setView(expanded ? view : viewAfterExit(view));
        if (!expanded) {
            restoreFocus();
        }
    });

    expandBtn.addEventListener("click", () => {
        takeOver();
        enterFullscreen();
    });
    collapseBtn.addEventListener("click", () => {
        takeOver();
        exitFullscreen();
    });

    // 内嵌时的触屏点按：进入全屏。这时 Panzoom 没有绑定，拖动手指是滚动页面，不会误触发
    frame.addEventListener("click", () => {
        if (coarsePointer.matches && !expanded && pz) {
            enterFullscreen();
        }
    });
    coarsePointer.addEventListener("change", () => setInteractive(expanded || !coarsePointer.matches));

    // 框子尺寸变化后（窗口缩放、进 / 退全屏、滚动条出现或消失），视口中心对准的内容点不变（分享链接里的视角套用完之后才启用）。
    // 监听框子而不是窗口：滚动条占不占位会改变可用宽度，但不会触发窗口的 resize
    const refit = debounce(() => {
        if (ready) {
            // 分享链接里的视角还没被用户接管时，仍按它重算（宽度按此刻的框子算）
            setView(pendingView || currentView);
        }
    }, 150);
    if (typeof ResizeObserver === "function") {
        new ResizeObserver(refit).observe(frame);
    } else {
        window.addEventListener("resize", refit);
    }

    return {
        mount,
        getView,
        isExpanded: () => expanded
    };
};

export { createViewer };

import { getMapInfo, showMapError } from "./get_latest_map.js"
import { getParams } from "./get_params.js"
import { rootUrl, mapDirs, mapNames } from "./config.js"
import "./contact.js"

const key = getParams().name;
const mapNameElement = document.getElementById("map-name");
const container = document.getElementById("map-container");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

// 地址里的 name 没有登记：说明情况并列出可用的线路图，而不是停在加载动画上
const showUnknownMap = () => {
    mapNameElement.textContent = "没有找到这张线路图";
    document.title = "没有找到这张线路图 - 夜莺自制的线路图";

    // 没有版本和操作提示可说，整块收起（缩放控件和工具栏由 showMapError 处理）
    for (const id of ["map-meta", "map-hint", "comment-title"]) {
        document.getElementById(id).hidden = true;
    }

    const links = Object.entries(mapNames).map(([mapKey, label]) => [`./map_page.html?name=${mapKey}`, label]);
    showMapError("这个地址没有指定有效的线路图，可以从下面选择一张：", links);
}

// 地图的缩放与平移：鼠标拖拽和双指由 Panzoom 负责，这里补上按钮和键盘两种操作方式
const initZoom = (mapImg) => {
    // 仓库内置的是 @panzoom/panzoom（timmywil），它导出的全局名是 Panzoom，不是小写的 panzoom
    if (typeof window.Panzoom !== "function") {
        console.error("Panzoom is not loaded; zoom and pan are unavailable.");
        return;
    }

    // 系统开了“减少动态效果”时缩放不做过渡；每次操作时才读取，中途切换系统设置也能生效
    const motion = { get animate() { return !reduceMotion.matches; } };
    const pz = window.Panzoom(mapImg, {
        maxScale: 5,
        minScale: 1,
        startScale: 1,
        contain: "outside",
        cursor: "grab"
    });

    // Panzoom 每次缩放、平移前都会实测图片当前渲染出来的尺寸，据此限制比例和平移范围。
    // 按钮缩放带 200ms 过渡，过渡没走完时实测到的是半路的尺寸，紧接着的下一次操作就会被算错
    // （比如放大后马上点缩小会没反应）。所以每次操作前先把过渡停掉：过渡被取消时元素会直接落到终点，
    // 实测到的就是上一次操作后的真实尺寸。
    const settle = () => pz.setStyle("transition", "none");
    const act = (operation) => (...args) => {
        settle();
        operation(...args);
    }

    // 这个库只自带指针拖动，滚轮缩放需要绑定到容器上
    container.addEventListener("wheel", act((event) => pz.zoomWithWheel(event)), { passive: false });
    container.addEventListener("pointerdown", settle);

    const zoomInBtn = document.getElementById("zoom-in");
    const zoomOutBtn = document.getElementById("zoom-out");
    const zoomResetBtn = document.getElementById("zoom-reset");
    const zoomLevel = document.getElementById("zoom-level");
    const maxScale = pz.getOptions().maxScale;
    const minScale = pz.getOptions().minScale;

    // 把当前比例同步到读数和按钮的可用状态
    const syncControls = () => {
        const scale = pz.getScale();
        zoomLevel.textContent = `${Math.round(scale * 100)}%`;
        zoomInBtn.disabled = scale >= maxScale - 0.01;
        zoomOutBtn.disabled = scale <= minScale + 0.01;
        zoomResetBtn.disabled = scale <= 1.01;
    }
    mapImg.addEventListener("panzoomchange", syncControls);
    syncControls();

    const zoomIn = act(() => pz.zoomIn(undefined, motion));
    const zoomOut = act(() => pz.zoomOut(undefined, motion));
    const zoomReset = act(() => pz.reset(motion));
    zoomInBtn.addEventListener("click", zoomIn);
    zoomOutBtn.addEventListener("click", zoomOut);
    zoomResetBtn.addEventListener("click", zoomReset);

    // 键盘：方向键按“移动视野”的方向平移（上 = 看到更上方），+ / - 缩放，0 复位
    const PAN_DISTANCE = 80;
    const panBy = act((dx, dy) => {
        // 平移量按图片自身的坐标系计算，换算成屏幕上的 80px
        const step = PAN_DISTANCE / pz.getScale();
        pz.pan(dx * step, dy * step, { ...motion, relative: true });
    })
    const keyActions = {
        "+": zoomIn,
        "=": zoomIn,
        "-": zoomOut,
        "_": zoomOut,
        "0": zoomReset,
        ArrowUp: () => panBy(0, 1),
        ArrowDown: () => panBy(0, -1),
        ArrowLeft: () => panBy(1, 0),
        ArrowRight: () => panBy(-1, 0)
    }
    container.addEventListener("keydown", (event) => {
        const action = keyActions[event.key];
        if (!action || event.altKey || event.ctrlKey || event.metaKey) {
            return;
        }
        event.preventDefault();
        action();
    });
}

if (mapDirs[key] && mapNames[key]) {
    mapNameElement.textContent = mapNames[key];
    document.title = `${mapNames[key]} - 夜莺自制的线路图`;
    getMapInfo(rootUrl, key, initZoom);
} else {
    console.error(`Map '${key}' is not registered in config.js.`);
    showUnknownMap();
}

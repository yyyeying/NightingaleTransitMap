// 线路图页的主控脚本。
// 网址：map_page.html?name=<key>            查看某张图的最新版本
//       map_page.html?name=<key>&ver=YYYYMMDD  查看某个历史版本（以目录日期为键：不同日期的版本号可能相同）
//       #view=x,y,width                       视口中心对准图上的哪一点、图在屏幕上的宽度，用来分享当前视角
import { getJson } from "./get_json.js"
import { getParams } from "./get_params.js"
import { rootUrl, mapDirs, mapNames, mapLabels } from "./config.js"
import { el, formatDate, formatShortDate, formatBytes, normalizeVersion, debounce } from "./format.js"
import { setInfo } from "./set_info.js"
import { loadMapImage, showMapError } from "./map_image.js"
import { createViewer } from "./viewer.js"
import "./site.js"

const $ = (id) => document.getElementById(id);
const params = getParams();
const key = params.name;

// 读网址里的 #view=x,y,width：视口中心对准图上的哪一点（0–1），以及图在屏幕上的宽度（像素）。格式不对就当作没有
const parseView = (hash) => {
    const match = /^#view=([\d.]+),([\d.]+),([\d.]+)$/.exec(hash);
    if (!match) {
        return null;
    }
    const view = { x: Number(match[1]), y: Number(match[2]), width: Number(match[3]) };
    return Number.isFinite(view.x) && Number.isFinite(view.y) && view.width > 0 ? view : null;
};

// ---------- 轻提示：只用于“链接已复制”这类非关键的确认，几秒后自动消失；错误一律常驻显示 ----------

let toastTimer = 0;
const toast = (message) => {
    const node = $("toast");
    node.textContent = message;
    node.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove("is-visible"), 3500);
};

const copyText = async (text) => {
    if (navigator.clipboard && window.isSecureContext) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (error) {
            // 权限被拒等情况走下面的兜底
        }
    }
    const field = el("input", { type: "text", class: "sr-only", value: text, readonly: true, "aria-hidden": "true" });
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    return copied;
};

// ---------- 页面 ----------

const renderTimeline = (versions, currentDir) => {
    const list = $("timeline");
    const latestDir = versions[versions.length - 1].dir;
    list.replaceChildren(...versions.map((entry) => {
        const isCurrent = entry.dir === currentDir;
        const label = [formatDate(entry.time), entry.version && `版本 ${entry.version}`, entry.comment[0]]
            .filter(Boolean).join("，").replace(/。$/, "");
        return el("li", {}, [el("a", {
            class: "station",
            href: `./map_page.html?name=${key}${entry.dir === latestDir ? "" : `&ver=${entry.dir}`}`,
            "aria-current": isCurrent ? "true" : null
        },
        [
            el("span", { class: "station-dot", "aria-hidden": "true" }),
            el("span", { class: "station-date", text: formatShortDate(entry.time) }),
            entry.version ? el("span", { class: "station-version", text: entry.version }) : null,
            entry.dir === latestDir ? el("span", { class: "station-tag", text: "最新" }) : null,
            el("span", { class: "sr-only", text: `${label}。${isCurrent ? "当前查看的版本。" : ""}` })
        ])]);
    }));
    // 把当前查看的那一站滚到视野中间
    const current = list.querySelector('[aria-current="true"]');
    const scroller = $("timeline-scroller");
    if (current) {
        scroller.scrollLeft = current.offsetLeft - (scroller.clientWidth - current.offsetWidth) / 2;
    }
};

const start = async () => {
    const mapDir = mapDirs[key];
    const mapName = mapNames[key];
    $("map-name").textContent = mapName;
    $("map-badge").textContent = mapLabels[key];
    document.title = `${mapName} - 夜莺自制的线路图`;
    for (const tab of document.querySelectorAll(".map-tabs a")) {
        if (tab.dataset.map === key) {
            tab.setAttribute("aria-current", "page");
        }
    }

    // 全部版本一次取回：最新版本、当前查看的版本、版本时间线都从这份列表里来
    let versions = [];
    try {
        versions = (await getJson(`${rootUrl}/${mapDir}/info.json`)).map(normalizeVersion);
    } catch (error) {
        // 整份列表拿不到时，至少试试只拿最新版本，保证线路图本身还能看
        try {
            versions = [normalizeVersion(await getJson(`${rootUrl}/${mapDir}/latest.json`))];
        } catch (secondError) {
            versions = [];
        }
    }
    const latest = versions[versions.length - 1];
    if (!latest) {
        // 没有版本信息：收起依赖它的区块，只留说明和重新加载的去处
        for (const id of ["map-meta", "version-history", "comment-title", "download-button"]) {
            $(id).hidden = true;
        }
        showMapError("线路图信息加载失败。请稍后重试。", [{ href: location.href, label: "重新加载" }]);
        return;
    }

    // 地址里指定了版本就显示那一版，找不到时退回最新版本并说明
    const requested = params.ver;
    const selected = versions.find((entry) => entry.dir === requested) || latest;
    const isLatest = selected === latest;
    setInfo(selected);

    const status = $("map-status");
    status.textContent = isLatest ? "最新版本" : "历史版本";
    status.dataset.kind = isLatest ? "latest" : "history";
    status.hidden = false;
    if (requested && selected.dir !== requested) {
        $("version-notice").textContent = `找不到 ${requested} 这个版本，已显示最新版本。`;
        $("version-notice").hidden = false;
    }
    if (!isLatest) {
        $("history-banner-text").textContent = `您正在查看 ${formatDate(selected.time)}的历史版本。`;
        $("back-to-latest").href = `./map_page.html?name=${key}`;
        $("history-banner").hidden = false;
    }

    const download = $("download-button");
    download.href = `${rootUrl}/${mapDir}/${selected.dir}/${mapDir}.jpg`;
    download.setAttribute("download", `${mapName}${selected.version ? `-${selected.version}` : ""}.jpg`);
    $("download-size").textContent = selected.jpgBytes ? `JPG · ${formatBytes(selected.jpgBytes)}` : "JPG";

    renderTimeline(versions, selected.dir);

    const image = $("map-img");
    image.alt = [mapName, selected.version && `版本 ${selected.version}`, `更新至 ${formatDate(selected.time)}`]
        .filter(Boolean).join("，") + "。可缩放查看细节";
    $("viewer-title").textContent = `${mapName} · ${selected.version || selected.dir}`;

    // 展示图是缩小过的：电脑上放大后可以补加载原始分辨率的图（见 viewer.js）。展示图就是原图本身时没什么可补的
    const folder = `${rootUrl}/${mapDir}/${selected.dir}`;
    upgrade = selected.display && selected.width > selected.display.width
        ? { image: $("map-img-full"), src: `${folder}/${mapDir}.webp`, nativeWidth: selected.display.width }
        : null;

    loadMapImage({ mapDir, entry: selected }, ({ reduced, reason }) => {
        $("viewer").classList.add("is-ready");
        $("viewer-controls").hidden = false;
        $("viewer-hint").hidden = false;
        // 退而显示缩略图时说明原因:是设备内存不够(HTML 里写好的默认文案),还是清晰的那张没下载下来
        const notice = $("viewer-reduced");
        if (reduced && reason === "load") {
            notice.textContent = "清晰的线路图没能加载下来，先显示缩小版，放大后会比较模糊。刷新页面可以再试一次。";
        }
        notice.hidden = !reduced;
        viewer.mount(parseView(location.hash));
    });
};

const showUnknownMap = () => {
    $("map-name").textContent = "没有找到这张线路图";
    document.title = "没有找到这张线路图 - 夜莺自制的线路图";
    for (const id of ["map-meta", "version-history", "viewer-hint", "comment-title", "comment", "download-button"]) {
        $(id).hidden = true;
    }
    showMapError("这个地址没有指定有效的线路图，可以从下面选择一张：",
        Object.entries(mapNames).map(([mapKey, label]) => ({ href: `./map_page.html?name=${mapKey}`, label })));
};

// 视角变化后写回网址（只替换当前这条历史记录，不会让“后退”一步一格）。回到“适应宽度”时把视角从网址里去掉。
const writeHash = debounce((view) => {
    const hash = view.zoomed ? `#view=${view.x.toFixed(4)},${view.y.toFixed(4)},${Math.round(view.width)}` : "";
    if (location.hash !== hash) {
        history.replaceState(null, "", `${location.pathname}${location.search}${hash}`);
    }
}, 300);

// 当前版本可以补加载的原始大图（见 viewer.js 的 maybeUpgrade）。start() 在选定版本之后才设置，查看器在需要时来取
let upgrade = null;

const viewer = createViewer({
    viewer: $("viewer"),
    frame: $("viewer-frame"),
    surface: $("viewer-surface"),
    coarsePointer: window.matchMedia("(pointer: coarse)"),
    // 只要有触摸屏（哪怕同时接着鼠标）就按移动设备对待，不加载原始大图
    anyCoarse: window.matchMedia("(any-pointer: coarse)"),
    reduceMotion: window.matchMedia("(prefers-reduced-motion: reduce)"),
    onViewChange: writeHash,
    onAnnounce: (text) => {
        $("viewer-status").textContent = text;
    },
    getUpgrade: () => upgrade
});

$("copy-link").addEventListener("click", async () => {
    // 地址栏里的网址已经带着当前版本和视角
    const copied = await copyText(location.href);
    toast(copied ? "链接已复制" : "复制失败，请从地址栏复制链接");
});

if (Object.prototype.hasOwnProperty.call(mapDirs, key)) {
    start();
} else {
    console.error(`Map '${key}' is not registered in config.js.`);
    showUnknownMap();
}

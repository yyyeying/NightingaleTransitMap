import { getJson } from "./get_json.js"
import { setInfo } from "./set_info.js"
import { mapDirs, mapNames, mapSizes } from "./config.js"

const loadingText = ["正在铺平画纸...",
    "正在准备画笔...",
    "正在调颜料...",
    "正在奋笔疾书...",
    "正在绘制线路图...",
    "正在装裱线路图...",
    "正在悬挂线路图..."]

// 在地图区域显示错误说明和可去的去处，替代一直转圈的加载指示。
// links 是 [href, 文字] 的数组，可以为空。
const showMapError = (message, links) => {
    const container = document.getElementById("map-container");
    const errorBox = document.getElementById("map-error");

    container.classList.remove("is-loading");
    container.classList.add("has-error");
    container.removeAttribute("aria-busy");
    container.setAttribute("aria-label", "线路图未能显示");
    container.removeAttribute("aria-describedby");
    document.getElementById("loading-anim").hidden = true;
    document.getElementById("map-img").hidden = true;

    // 地图没有显示出来，拖拽缩放的提示和控件就没有意义。工具栏里如果还有“打开原图”可去就保留它，否则整行收起
    document.getElementById("map-hint").hidden = true;
    document.getElementById("map-controls").hidden = true;
    for (const id of ["zoom-in", "zoom-out", "zoom-reset"]) {
        document.getElementById(id).disabled = true;
    }
    document.getElementById("map-toolbar").hidden = document.getElementById("download-button").hidden;

    const paragraph = document.createElement("p");
    paragraph.className = "text";
    paragraph.textContent = message;
    errorBox.replaceChildren(paragraph);

    if (links.length) {
        const ul = document.createElement("ul");
        ul.className = "info-list";
        ul.setAttribute("role", "list");
        for (const [href, label] of links) {
            const li = document.createElement("li");
            const a = document.createElement("a");
            a.href = href;
            a.className = "link";
            a.textContent = label;
            li.appendChild(a);
            ul.appendChild(li);
        }
        errorBox.appendChild(ul);
    }
    errorBox.hidden = false;
}

const getMapInfo = (url, key, callback) => {
    const name = mapDirs[key];
    const size = mapSizes[key];
    const container = document.getElementById("map-container");
    const mapImg = document.getElementById("map-img");
    const downloadBtn = document.getElementById("download-button");

    document.getElementById("loading-text").textContent = loadingText[Math.floor(Math.random() * loadingText.length)];

    // 图片显示之前，按成图的自然比例预留同样大小的空间，图片出现时下方内容不会被顶开。
    // onload 后由 .map 自身的宽高比接管（见 AGENTS.md：不要写死 height）。
    container.style.setProperty("--map-ratio", `${size[0]} / ${size[1]}`);
    container.classList.add("is-loading");
    container.setAttribute("aria-busy", "true");

    let info = null;

    // 读屏软件用的图片描述：图名 + 版本 + 日期
    const describeImage = () => {
        const parts = [mapNames[key]];
        if (info) {
            parts.push(`版本 ${info.version}`, `更新至 ${info.time.year} 年 ${info.time.month} 月 ${info.time.day} 日`);
        }
        mapImg.alt = `${parts.join("，")}。可缩放查看细节`;
    }

    // 加载指示只在图片真正 onload 之后才收起
    mapImg.onload = () => {
        container.classList.remove("is-loading");
        container.removeAttribute("aria-busy");
        document.getElementById("loading-anim").hidden = true;
        mapImg.hidden = false;
        describeImage();

        if (callback) {
            callback(mapImg);
        }
    }
    mapImg.onerror = () => showMapError("线路图加载失败。请检查网络后重试，或者打开原图查看。", [[location.href, "重新加载"]]);

    getJson(`${url}/${name}/latest.json`)
        .then((latest) => {
            const mapUrl = `${url}/${name}/${latest.dir}`;
            mapImg.src = `${mapUrl}/${name}.webp`;
            downloadBtn.href = `${mapUrl}/${name}.jpg`;
            downloadBtn.hidden = false;

            return getJson(`${mapUrl}/info.json`)
                .then((data) => {
                    info = data;
                    setInfo(info);
                    describeImage();
                })
                .catch((error) => {
                    // 版本信息拿不到时地图本身仍然可用，只在“本次更新内容”里说明
                    const paragraph = document.createElement("p");
                    paragraph.className = "text";
                    paragraph.textContent = "版本信息暂时无法加载。";
                    document.getElementById("comment").replaceChildren(paragraph);
                });
        })
        .catch((error) => showMapError("线路图信息加载失败。请稍后重试。", [[location.href, "重新加载"]]));
}

export { getMapInfo, showMapError }

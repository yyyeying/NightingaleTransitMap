// 加载某一个版本的线路图图片：加载前按成图尺寸预留位置，确认图片真的能画出来之后才收起加载指示；
// 出错时在查看器里给出说明和去处。
import { rootUrl } from "./config.js";
import { el } from "./format.js";

const loadingText = ["正在铺平画纸...",
    "正在准备画笔...",
    "正在调颜料...",
    "正在奋笔疾书...",
    "正在绘制线路图...",
    "正在装裱线路图...",
    "正在悬挂线路图..."];

const $ = (id) => document.getElementById(id);

// 在查看器里显示错误说明和可去的去处，替代一直转圈的加载指示。links 是 [{ href, label }]，可以为空。
// 查看器的提示和控件一并收起：图没有显示出来，它们就没有意义。
const showMapError = (message, links = []) => {
    const frame = $("viewer-frame");
    frame.classList.remove("is-loading");
    frame.classList.add("has-error");
    frame.removeAttribute("aria-busy");
    $("viewer-loading").hidden = true;
    $("map-img").hidden = true;
    $("map-img-full").hidden = true;
    $("viewer-controls").hidden = true;
    $("viewer-hint").hidden = true;

    const box = $("viewer-error");
    const items = [el("p", { class: "text", text: message })];
    if (links.length) {
        items.push(el("ul", { class: "info-list", role: "list" },
            links.map(({ href, label }) => el("li", {}, [el("a", { class: "link", href, text: label })]))));
    }
    box.replaceChildren(...items);
    box.hidden = false;
};

// 判断一张已经加载完的图在这个浏览器里能不能真的画出来。
//
// load 事件只说明数据到齐；解码发生在绘制之前，图太大、内存不够时会静默失败——不报错，页面上只剩一片空白
// （原始分辨率的线路图解码后要占近 1 GB 内存，手机上就是这样：打开是一块白，一放大整页白屏）。
// 分两步：
// 1. 等 decode()：它在后台线程里把图解码好，显示出来不用再等、也不卡页面。但它有自己更严的内存预算，
//    被它拒绝不代表画不出来，所以它的拒绝不算数，继续往下实测；
// 2. 实测：把图画进一个很小的画布再读回来，有内容才算能画（画不出来时画布是全透明的）。
//    图还没解码的话，这一步会当场解码，所以结论不依赖第 1 步有没有等到。
//
// wait 是最多等 decode() 多少毫秒。要设上限：后台标签页里浏览器会把这个任务挂起到出帧为止，
// 不设上限的话加载指示会一直转。展示图几秒内够用；原始大图解码慢，给它留足时间，免得退化成在主线程里同步解码。
const canPaint = async (image, wait = 4000) => {
    if (typeof image.decode === "function") {
        await new Promise((resolve) => {
            let timer = 0;
            let finished = false;
            const done = () => {
                if (!finished) {
                    finished = true;
                    clearTimeout(timer);
                    resolve();
                }
            };
            timer = setTimeout(done, wait);
            image.decode().then(done, done);
        });
    }
    try {
        const canvas = document.createElement("canvas");
        canvas.width = 16;
        canvas.height = 16;
        const context = canvas.getContext("2d");
        if (!context) {
            return true;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 3; i < pixels.length; i += 4) {
            if (pixels[i] !== 0) {
                return true;
            }
        }
        return false;
    } catch (error) {
        // 读不回像素时（比如浏览器限制了画布）不拦着，按能画处理
        return true;
    }
};

// entry 是 normalizeVersion 整理过的版本。onLoad({ reduced }) 只在图片真正能显示之后调用一次：
// reduced 为 true 表示展示图在这个设备上画不出来，退而显示了缩略图。加载指示在此之前一直保留。
const loadMapImage = ({ mapDir, entry }, onLoad) => {
    const frame = $("viewer-frame");
    const image = $("map-img");

    $("viewer-loading-text").textContent = loadingText[Math.floor(Math.random() * loadingText.length)];

    // 依次尝试的图片，清晰度从高到低：展示图（没有就退回原始分辨率的 .webp，兼容还没更新的旧数据）→ 缩略图。
    // 原始分辨率的大图不在这里加载：手机上画不出来，它只在电脑上放大后由 viewer.js 补进来。
    const folder = `${rootUrl}/${mapDir}/${entry.dir}`;
    const sources = [];
    if (entry.display) {
        sources.push({ url: `${folder}/${entry.display.file}`, width: entry.display.width, height: entry.display.height });
    } else {
        sources.push({ url: `${folder}/${mapDir}.webp`, width: entry.width, height: entry.height });
    }
    if (entry.preview) {
        sources.push({ url: `${folder}/${entry.preview.file}`, width: entry.preview.width, height: entry.preview.height, reduced: true });
    }

    // 成图尺寸已知时，按它的宽高比预留同样大小的空间，图片出现时下方内容不会被顶开
    const ratio = sources[0].width && sources[0].height ? sources[0].width / sources[0].height : 0;
    frame.style.setProperty("--map-ratio", ratio ? `${sources[0].width} / ${sources[0].height}` : "auto");
    frame.style.setProperty("--map-ratio-num", ratio ? String(Math.round(ratio * 100000) / 100000) : "1.13");
    frame.classList.add("is-loading");
    frame.classList.remove("has-error");
    frame.setAttribute("aria-busy", "true");
    $("viewer-error").hidden = true;

    // 上一档为什么没成功，要带到下一档去：换成缩略图之后，说明里要讲清楚是哪种原因。
    // load：没下载下来（断网、地址失效）；decode：下载到了但画不出来（通常是内存不够）
    let reason = "decode";
    const attempt = (index) => {
        const source = sources[index];
        const fail = () => {
            console.warn(`Map image could not be shown (${reason}): ${source.url}`);
            if (index + 1 < sources.length) {
                attempt(index + 1);
                return;
            }
            showMapError(reason === "load"
                ? "线路图加载失败。请检查网络后重试。"
                : "线路图无法显示：这个浏览器画不出这张图片，通常是设备内存不够。可以换个浏览器再试，或在电脑上查看。",
            [{ href: location.href, label: "重新加载" }]);
        };
        image.onload = async () => {
            if (!(await canPaint(image))) {
                fail();
                return;
            }
            frame.classList.remove("is-loading");
            frame.removeAttribute("aria-busy");
            $("viewer-loading").hidden = true;
            image.hidden = false;
            onLoad({ reduced: Boolean(source.reduced), reason });
        };
        image.onerror = () => {
            reason = "load";
            fail();
        };
        image.src = source.url;
    };
    attempt(0);
};

export { loadMapImage, showMapError, canPaint };

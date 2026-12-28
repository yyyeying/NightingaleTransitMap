// 主页和线路图页共用的小工具：建节点、格式化、整理版本数据。
// 来自 JSON 等外部数据的内容一律通过 DOM API 写入（仓库约定：禁止用 innerHTML 拼接）。

// el("a", { class: "link", href: url, text: label }, [子节点…])
// 值为 null / undefined / false 的属性会被跳过；children 里的空值也会被跳过，方便按条件拼装。
const el = (tag, props = {}, children = []) => {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) {
        if (value === undefined || value === null || value === false) {
            continue;
        }
        if (name === "class") {
            node.className = value;
        } else if (name === "text") {
            node.textContent = value;
        } else {
            node.setAttribute(name, value === true ? "" : String(value));
        }
    }
    for (const child of children) {
        if (child !== undefined && child !== null && child !== false) {
            node.append(child);
        }
    }
    return node;
};

const pad = (value) => String(value).padStart(2, "0");
const formatDate = (time) => `${time.year} 年 ${time.month} 月 ${time.day} 日`;
const formatShortDate = (time) => `${time.year}.${pad(time.month)}.${pad(time.day)}`;
const formatBytes = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`);

// 展示图 / 缩略图的条目（构建脚本生成的 display、preview）：{ file, width, height }。
// 文件名会被拼进网址，只接受字母、数字和 @ . _ - ，形状不对的一律当作没有这一档。
const screenImage = (raw) => {
    if (!raw || typeof raw.file !== "string" || !/^[A-Za-z0-9@._-]+$/.test(raw.file)) {
        return null;
    }
    const width = Number(raw.width);
    const height = Number(raw.height);
    return width > 0 && height > 0 ? { file: raw.file, width, height } : null;
};

// 整理构建脚本生成的版本条目（见 build/get_map_info.py）。浏览器或 CDN 里可能还缓存着只有 dir / time 的旧文件，
// 所以这里统一成确定的形状：comment 一定是字符串数组，拿不到的字段是空值，页面按“没有这项信息”处理。
// width / height 是原始分辨率成图的尺寸；display（页面显示的缩小版）和 preview（低内存设备兜底的缩略图）不一定有。
const normalizeVersion = (raw) => ({
    dir: typeof raw.dir === "string" ? raw.dir : "",
    time: raw.time && typeof raw.time === "object" ? raw.time : { year: 0, month: 0, day: 0 },
    version: typeof raw.version === "string" ? raw.version : "",
    comment: Array.isArray(raw.comment) ? raw.comment.filter((text) => typeof text === "string" && text.trim()) : [],
    width: Number(raw.webp && raw.webp.width) || 0,
    height: Number(raw.webp && raw.webp.height) || 0,
    jpgBytes: Number(raw.jpg && raw.jpg.bytes) || 0,
    display: screenImage(raw.display),
    preview: screenImage(raw.preview)
});

// 返回一个包装函数：连续调用时只在最后一次调用之后等 wait 毫秒才真正执行
const debounce = (fn, wait = 200) => {
    let timer = 0;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), wait);
    };
};

export { el, formatDate, formatShortDate, formatBytes, normalizeVersion, debounce };

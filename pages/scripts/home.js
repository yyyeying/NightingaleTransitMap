// 主页脚本：给三张入口卡片补上“最新版本、更新日期、更新摘要”，并把三张图的更新合成“最近更新”列表。
// 这些信息拿不到时卡片照常可用（只有预览图和名称），不会留下空壳。
import { getJson } from "./get_json.js"
import { rootUrl, mapDirs, mapLabels } from "./config.js"
import { el, formatShortDate, normalizeVersion } from "./format.js"
import "./site.js"

const $ = (id) => document.getElementById(id);
const RECENT_LIMIT = 8;

const describeVersion = (entry) => [entry.version && `版本 ${entry.version}`, `更新于 ${formatShortDate(entry.time)}`]
    .filter(Boolean).join(" · ");

const loadMap = (mapKey) => getJson(`${rootUrl}/${mapDirs[mapKey]}/info.json`)
    .then((list) => ({ key: mapKey, versions: list.map(normalizeVersion) }))
    .catch((error) => ({ key: mapKey, versions: [] }));

const init = async () => {
    // 三张图的信息并行取，互相不等待
    const results = await Promise.all(Object.keys(mapDirs).map(loadMap));

    for (const { key, versions } of results) {
        const card = document.querySelector(`.map-card[data-map="${key}"]`);
        const latest = versions[versions.length - 1];
        if (!card || !latest) {
            continue;
        }
        const meta = card.querySelector(".map-card-meta");
        meta.textContent = describeVersion(latest);
        meta.hidden = false;
        const teaser = card.querySelector(".map-card-teaser");
        if (latest.comment.length) {
            teaser.textContent = latest.comment[0];
            teaser.hidden = false;
        }
    }

    // 三张图里带更新说明的版本，按日期从新到旧排
    const entries = results
        .flatMap(({ key, versions }) => versions.filter((entry) => entry.comment.length).map((entry) => ({ key, entry })))
        .sort((a, b) => b.entry.dir.localeCompare(a.entry.dir))
        .slice(0, RECENT_LIMIT);

    if (!entries.length) {
        return;
    }
    $("recent-list").replaceChildren(...entries.map(({ key, entry }) => el("li", {}, [el("a", {
        class: "feed-item",
        href: `./pages/map_page.html?name=${key}&ver=${entry.dir}`
    }, [
        el("time", {
            class: "feed-date",
            datetime: `${entry.dir.slice(0, 4)}-${entry.dir.slice(4, 6)}-${entry.dir.slice(6, 8)}`,
            text: formatShortDate(entry.time)
        }),
        el("span", { class: "line-badge", "data-map": key, text: mapLabels[key] }),
        el("span", { class: "feed-text", text: entry.comment[0] }),
        el("span", { class: "feed-more", text: entry.comment.length > 1 ? `共 ${entry.comment.length} 条更新` : entry.version })
    ])])));
    $("recent").hidden = false;
    // 页内导航里对应入口（见 index.html）: 没有更新记录时不留一个点不动的链接
    const recentLink = $("recent-link");
    if (recentLink) {
        recentLink.hidden = false;
    }
};

init();

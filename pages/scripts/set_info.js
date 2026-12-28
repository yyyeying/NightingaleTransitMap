// 把一个版本的信息写进线路图页：版本号、日期、更新说明。
import { el, formatDate } from "./format.js";

// entry 是 normalizeVersion 整理过的版本条目
const setInfo = (entry) => {
    document.getElementById("version").textContent = entry.version || "—";
    document.getElementById("map-date").textContent = formatDate(entry.time);

    const hasComment = entry.comment.length > 0;
    const commentBox = document.getElementById("comment");
    document.getElementById("comment-title").hidden = !hasComment;
    commentBox.hidden = !hasComment;
    commentBox.replaceChildren();
    if (hasComment) {
        commentBox.append(el("ul", { class: "info-list", role: "list" },
            entry.comment.map((text) => el("li", {}, [el("span", { class: "text", text })]))));
    }
};

export { setInfo };

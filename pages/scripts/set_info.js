var setInfo = (info) => {
    const versionElement = document.getElementById("version");
    const yearElement = document.getElementById("year");
    const monthElement = document.getElementById("month");
    const dayElement = document.getElementById("day");
    const commentElement = document.getElementById("comment");
    const commentTitleElement = document.getElementById("comment-title");

    versionElement.textContent = info.version;
    yearElement.textContent = info.time.year;
    monthElement.textContent = info.time.month;
    dayElement.textContent = info.time.day;

    if (info.comment && info.comment.length) {
        // 外部数据一律用 textContent / DOM API 写入，不要改成 innerHTML
        const ul = document.createElement("ul");
        ul.className = "info-list";
        ul.setAttribute("role", "list");
        for (const comment of info.comment) {
            const li = document.createElement("li");
            const span = document.createElement("span");
            span.className = "text";
            span.textContent = comment;
            li.appendChild(span);
            ul.appendChild(li);
        }
        commentElement.replaceChildren(ul);
        commentElement.hidden = false;
        commentTitleElement.hidden = false;
    } else {
        commentElement.hidden = true;
        commentTitleElement.hidden = true;
    }
}

export { setInfo }

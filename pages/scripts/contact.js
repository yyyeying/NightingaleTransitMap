// 公众号二维码：鼠标悬停由 CSS 处理；这里让按钮可以被点击、回车或空格开合，
// 按 Esc 或点击页面其他位置时收起，触屏和键盘用户也能看到二维码。
for (const toggle of document.querySelectorAll(".wechat-toggle")) {
    const item = toggle.closest(".wechat");
    const setOpen = (open) => {
        item.classList.toggle("is-open", open);
        toggle.setAttribute("aria-expanded", String(open));
    }

    toggle.addEventListener("click", () => setOpen(!item.classList.contains("is-open")));
    toggle.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            setOpen(false);
        }
    });
    document.addEventListener("pointerdown", (event) => {
        if (!item.contains(event.target)) {
            setOpen(false);
        }
    });
}

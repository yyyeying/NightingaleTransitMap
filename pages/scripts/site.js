// 主页和线路图页共用的小功能：公众号二维码的开合、访问量的显示。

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

// 访问量：只有拿到数字后才显示这一行；计数服务不可用时保持隐藏，不会出现“访问量 次”的空壳。
const visitorCount = document.getElementById("visitor-count");
const visitorValue = document.getElementById("busuanzi_value_site_pv");
if (visitorCount && visitorValue) {
    const syncVisitorCount = () => {
        visitorCount.hidden = visitorValue.textContent.trim() === "";
    }
    new MutationObserver(syncVisitorCount).observe(visitorValue, { childList: true, subtree: true, characterData: true });
    document.addEventListener("busuanzi:init", syncVisitorCount);
    syncVisitorCount();
}

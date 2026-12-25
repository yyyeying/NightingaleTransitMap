import "./contact.js"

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

// 入口卡片悬停时才换上的底图比较大：等页面加载完再预先取回，第一次悬停时就不会闪一下。
// 触屏设备用不上悬停图，开了省流量模式时也跳过。
window.addEventListener("load", () => {
    const canHover = window.matchMedia("(hover: hover)").matches;
    const saveData = navigator.connection && navigator.connection.saveData;
    if (!canHover || saveData) {
        return;
    }
    for (const card of document.querySelectorAll(".map-entrance")) {
        if (card.dataset.hoverImage) {
            const image = new Image();
            image.src = card.dataset.hoverImage;
        }
    }
});

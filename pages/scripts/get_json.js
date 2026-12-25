// 通用 JSON 获取。出错时记录日志并把异常继续抛出，由调用方决定如何向用户说明。
const getJson = async (url, furtherWork) => {
    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status} for ${url}`);
        }
        const jsonObj = await response.json();
        if (typeof furtherWork === 'function') {
            furtherWork(jsonObj);
        }
        return jsonObj;
    } catch (error) {
        console.error(`Failed to fetch ${url}:`, error);
        throw error;
    }
}

export { getJson };

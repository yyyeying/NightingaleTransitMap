// 读取网址里的查询参数，返回 { 参数名: 值 }。
// 用 URLSearchParams：它会按标准解码，遇到写坏的 % 转义不会抛异常（原来的手写解析会）。
const getParams = () => Object.fromEntries(new URLSearchParams(location.search));

export { getParams };

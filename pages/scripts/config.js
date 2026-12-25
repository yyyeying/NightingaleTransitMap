const rootUrl = "../maps";
const mapDirRail = "BeijingRailTransitMap";
const mapDirNight = "BeijingNightBusMap";
const mapDirBRT = "BeijingBRTMap";
const mapNameRail = "北京市轨道交通线路图";
const mapNameNight = "北京市夜班车线路图";
const mapNameBRT = "北京市快速公交线路图";
const mapDirs = { "rail_beijing": mapDirRail, "night_beijing": mapDirNight, "brt_beijing": mapDirBRT };
const mapNames = { "rail_beijing": mapNameRail, "night_beijing": mapNameNight, "brt_beijing": mapNameBRT };
// 各地图最新成图的像素尺寸 [宽, 高]。地图页在图片加载前按这个比例预留空间；
// 如果某张图的画板尺寸变了，这里要跟着改，否则图片出现时页面会跳一下（不影响显示）。
const mapSizes = { "rail_beijing": [16300, 14400], "night_beijing": [16320, 16354], "brt_beijing": [10881, 8854] };

export { rootUrl, mapDirs, mapNames, mapSizes }
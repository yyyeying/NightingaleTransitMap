const rootUrl = "../maps";
const mapDirRail = "BeijingRailTransitMap";
const mapDirNight = "BeijingNightBusMap";
const mapDirBRT = "BeijingBRTMap";
const mapNameRail = "北京市轨道交通线路图";
const mapNameNight = "北京市夜班车线路图";
const mapNameBRT = "北京市快速公交线路图";
const mapDirs = { "rail_beijing": mapDirRail, "night_beijing": mapDirNight, "brt_beijing": mapDirBRT };
const mapNames = { "rail_beijing": mapNameRail, "night_beijing": mapNameNight, "brt_beijing": mapNameBRT };
// 各处用的短名：线路图页顶部的切换标签、徽标、主页“最近更新”列表
const mapLabels = { "rail_beijing": "轨道交通", "night_beijing": "夜班车", "brt_beijing": "快速公交" };

export { rootUrl, mapDirs, mapNames, mapLabels };

import filecmp
import os
import json
import shutil
from typing import List, Optional, Tuple
from PIL import Image, ImageFile

MAP_DIR = os.path.join(os.getcwd(), "maps")
CARD_DIR = os.path.join(os.getcwd(), "pages", "resources", "images")

ImageFile.LOAD_TRUNCATED_IMAGES = True
Image.MAX_IMAGE_PIXELS = None

# 页面显示用的缩小版（从 .jpg 原图生成，和 .webp 一样“不存在才生成”）。
# 原始分辨率的图有上亿像素，解码后要占近 1 GB 内存：手机浏览器解不出来时不会报错，只会留下一片空白，
# 放大时还可能整页白屏。所以页面平时只显示“展示图”，原始大图留给内存充裕的电脑在放大后加载；
# 连展示图都画不出来的低内存设备，退而显示“缩略图”。
# 两档都同时限制宽度和总像素：接近正方形的图（夜班车图）只限宽度的话，像素数会多出一大截。
DISPLAY_MAX_WIDTH = 6000
DISPLAY_MAX_PIXELS = 24_000_000     # 解码后约占 96 MB 内存
PREVIEW_MAX_WIDTH = 2048
PREVIEW_MAX_PIXELS = 4_000_000      # 解码后约占 16 MB 内存
SCREEN_IMAGE_QUALITY = 90

# 主页入口卡片的缩略图（pages/resources/images/map_card_<键>.webp，1600×900）：从每张图“最新版本”的成图里截一块，
# 宽高比 16 : 9。截取范围用成图的相对尺寸指定：(主页用的键, 中心 x, 中心 y, 截取宽度)——x、y 是截取框中心占成图宽 / 高的比例，
# 宽度是截取框占成图宽度的比例，高度按 16 : 9 由宽度算出。各图优先截线路最密、最有代表性的那一块。
# 出了新版本：下次构建会从新一版的成图里重截，并覆盖主页用的那一张。
# 同一版本重新导出了成图、或者想换截取位置：删掉该版本目录里的 <名称>@card.webp 再构建。
CARD_WIDTH = 1600
CARD_HEIGHT = 900
CARD_QUALITY = 80
CARD_CROPS = {
    "BeijingRailTransitMap": ("rail", 0.50, 0.47, 0.32),
    "BeijingNightBusMap": ("night", 0.50, 0.55, 0.40),
    "BeijingBRTMap": ("brt", 0.61, 0.495, 0.28),
}


def read_version_info(path: str) -> dict:
    """读取版本目录里手写的 info.json，它是版本号和更新说明的来源。

    这里只取 version 和 comment；日期一律以目录名为准（手写文件里的 time 写错时，页面不会跟着错）。
    文件缺失或格式不对时返回空字典，构建继续。
    """
    try:
        with open(path, "r", encoding="utf-8-sig") as info_file:
            data = json.load(info_file)
    except (OSError, ValueError) as error:
        print("WARNING: cannot read {}: {}".format(path, error))
        return {}
    if not isinstance(data, dict):
        return {}
    info = {}
    version = data.get("version")
    if isinstance(version, str) and version.strip():
        info["version"] = version.strip()
    comment = data.get("comment")
    if isinstance(comment, list):
        items = [text.strip() for text in comment if isinstance(text, str) and text.strip()]
        if items:
            info["comment"] = items
    return info


def describe_file(path: str, with_size: bool = False) -> dict:
    """文件的字节数，以及成图的像素尺寸。页面用尺寸在图片加载前预留占位，用字节数提示下载大小。"""
    if not os.path.exists(path):
        return {}
    info = {"bytes": os.path.getsize(path)}
    if with_size:
        info["width"], info["height"] = Image.open(path).size
    return info


def fit_within(width: int, height: int, max_width: int, max_pixels: int) -> Optional[Tuple[int, int]]:
    """把 width×height 等比缩小到“宽度不超过 max_width、总像素不超过 max_pixels”。本来就不超时返回 None。"""
    scale = min(max_width / width, (max_pixels / (width * height)) ** 0.5)
    if scale >= 1:
        return None
    return (int(width * scale), int(height * scale))


def build_card_image(im: Image.Image, path: str, crop: tuple) -> None:
    """从成图 im 里按 crop（见 CARD_CROPS）截一块，缩到卡片尺寸后存成 webp。"""
    _, center_x, center_y, width_ratio = crop
    width, height = im.size
    box_width = int(width * width_ratio)
    box_height = int(box_width * CARD_HEIGHT / CARD_WIDTH)
    # 截取框整体落在成图内：中心给得偏时贴边截，不出界
    left = max(0, min(width - box_width, int(center_x * width - box_width / 2)))
    top = max(0, min(height - box_height, int(center_y * height - box_height / 2)))
    print("build card image: {} (crop {} {} {} {})".format(
        os.path.basename(path), left, top, box_width, box_height))
    im.crop((left, top, left + box_width, top + box_height)) \
        .resize((CARD_WIDTH, CARD_HEIGHT), Image.Resampling.LANCZOS) \
        .save(path, "WEBP", lossless=False, quality=CARD_QUALITY, method=6)


def publish_card(version_dir: str, name: str, key: str) -> None:
    """把最新版本的卡片截取图复制到主页用的固定位置 pages/resources/images/map_card_<键>.webp。
    内容相同就不写：本地构建过再推送时，CI 重跑脚本不会产生改动。"""
    source = os.path.join(version_dir, "{}@card.webp".format(name))
    if not os.path.exists(source):
        return
    target = os.path.join(CARD_DIR, "map_card_{}.webp".format(key))
    if os.path.exists(target) and filecmp.cmp(source, target, shallow=False):
        return
    shutil.copyfile(source, target)
    print("card image: {}".format(target))


def build_screen_images(jpg_path: str, name: str, card: Optional[tuple] = None) -> dict:
    """按需生成展示图（display）、缩略图（preview）和主页卡片用的截取图，已存在的不重做。

    文件名带上实际宽度（<名称>@<宽度>x.webp），和作者导出预览图时的 @2048x、@8000x 是同一种命名。
    card 是这一版的截取范围（见 CARD_CROPS），只有最新版本才传，其他版本传 None。
    返回 {"display": {file, width, height, bytes}, "preview": {...}}，原图本来就够小、不需要缩的档位不出现。
    卡片截取图不写进返回值：主页按固定文件名用它，见 publish_card。
    """
    try:
        width, height = Image.open(jpg_path).size
    except (OSError, ValueError) as error:
        print("WARNING: cannot read {}: {}".format(jpg_path, error))
        return {}
    version_dir = os.path.dirname(jpg_path)
    specs = []
    for key, max_width, max_pixels in (("display", DISPLAY_MAX_WIDTH, DISPLAY_MAX_PIXELS),
                                       ("preview", PREVIEW_MAX_WIDTH, PREVIEW_MAX_PIXELS)):
        size = fit_within(width, height, max_width, max_pixels)
        if size:
            specs.append((key, "{}@{}x.webp".format(name, size[0]), size))
    card_path = os.path.join(version_dir, "{}@card.webp".format(name)) if card else None
    result = {}
    with Image.open(jpg_path) as im:
        if im.mode != "RGB":
            im = im.convert("RGB")
        for key, file_name, size in specs:
            path = os.path.join(version_dir, file_name)
            if not os.path.exists(path):
                print("build {} image: {} ({}x{})".format(key, file_name, size[0], size[1]))
                im.resize(size, Image.Resampling.LANCZOS).save(
                    path, "WEBP", lossless=False, quality=SCREEN_IMAGE_QUALITY, method=6)
            info = describe_file(path, with_size=True)
            if info:
                info["file"] = file_name
                result[key] = info
        # 三种图都从同一次解码里出；截取图只在缺的这一版才做
        if card_path and not os.path.exists(card_path):
            build_card_image(im, card_path, card)
    return result


def write_json(path: str, data) -> None:
    # 更新说明里有中文，必须按 UTF-8 写：Windows 上不指定编码会按系统默认的 GBK 写，页面读出来是乱码。
    with open(path, "w", encoding="utf-8") as json_file:
        json.dump(data, json_file, indent=4, ensure_ascii=False)


if __name__ == "__main__":
    print("***** get map info *****")
    all_map_dir_list: List[str] = os.listdir(MAP_DIR)
    for dir in all_map_dir_list:
        if not os.path.isdir(os.path.join(MAP_DIR, dir)):
            continue
        print("get info: {}".format(dir))
        map_list = []
        single_map_dir_list: List[str] = sorted(
            entry for entry in os.listdir(os.path.join(MAP_DIR, dir))
            if os.path.isdir(os.path.join(MAP_DIR, dir, entry)))
        # 卡片截取图只从最新版本出
        card_crop = CARD_CROPS.get(dir)
        latest_dir = single_map_dir_list[-1] if single_map_dir_list else ""
        for single_map_dir in single_map_dir_list:
            print("get single map info: {}".format(single_map_dir))
            version_dir = os.path.join(MAP_DIR, dir, single_map_dir)
            webp_path = os.path.join(version_dir, dir + ".webp")
            jpg_path = os.path.join(version_dir, dir + ".jpg")
            year: int = int(single_map_dir[:4])
            month: int = int(single_map_dir[4:6])
            day: int = int(single_map_dir[6:8])
            # 日期取自目录名；版本号、更新说明、尺寸取自该目录里的文件。
            map_info = {
                "dir": single_map_dir,
                "time": {
                    "year": year,
                    "month": month,
                    "day": day
                }
            }
            map_info.update(read_version_info(os.path.join(version_dir, "info.json")))
            if not os.path.exists(webp_path):
                print("convert to webp")
                im = Image.open(jpg_path)
                im.save(webp_path, "WEBP",
                        lossless=False,
                        quality=100,
                        method=6)
            webp = describe_file(webp_path, with_size=True)
            if webp:
                map_info["webp"] = webp
            jpg = describe_file(jpg_path)
            if jpg:
                map_info["jpg"] = jpg
                map_info.update(build_screen_images(
                    jpg_path, dir, card_crop if card_crop and single_map_dir == latest_dir else None))
            map_list.append(map_info)
        write_json(os.path.join(MAP_DIR, dir, "info.json"), map_list)
        # 同时输出仅包含最新版本的 latest.json，避免页面只需要最新版本时拉取全部历史版本
        write_json(os.path.join(MAP_DIR, dir, "latest.json"), map_list[-1])
        # 主页入口卡片的缩略图跟着最新版本走
        if latest_dir and dir in CARD_CROPS:
            publish_card(os.path.join(MAP_DIR, dir, latest_dir), dir, CARD_CROPS[dir][0])
    print("***** get map info *****")

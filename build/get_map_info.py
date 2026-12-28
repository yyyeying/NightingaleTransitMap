import os
import json
from typing import List, Optional, Tuple
from PIL import Image, ImageFile

MAP_DIR = os.path.join(os.getcwd(), "maps")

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


def build_screen_images(jpg_path: str, name: str) -> dict:
    """按需生成展示图（display）和缩略图（preview），已存在的不重做。

    文件名带上实际宽度（<名称>@<宽度>x.webp），和作者导出预览图时的 @2048x、@8000x 是同一种命名。
    返回 {"display": {file, width, height, bytes}, "preview": {...}}，原图本来就够小、不需要缩的档位不出现。
    """
    try:
        width, height = Image.open(jpg_path).size
    except (OSError, ValueError) as error:
        print("WARNING: cannot read {}: {}".format(jpg_path, error))
        return {}
    specs = []
    for key, max_width, max_pixels in (("display", DISPLAY_MAX_WIDTH, DISPLAY_MAX_PIXELS),
                                       ("preview", PREVIEW_MAX_WIDTH, PREVIEW_MAX_PIXELS)):
        size = fit_within(width, height, max_width, max_pixels)
        if size:
            specs.append((key, "{}@{}x.webp".format(name, size[0]), size))
    result = {}
    with Image.open(jpg_path) as im:
        if im.mode != "RGB":
            im = im.convert("RGB")
        for key, file_name, size in specs:
            path = os.path.join(os.path.dirname(jpg_path), file_name)
            if not os.path.exists(path):
                print("build {} image: {} ({}x{})".format(key, file_name, size[0], size[1]))
                im.resize(size, Image.Resampling.LANCZOS).save(
                    path, "WEBP", lossless=False, quality=SCREEN_IMAGE_QUALITY, method=6)
            info = describe_file(path, with_size=True)
            if info:
                info["file"] = file_name
                result[key] = info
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
        single_map_dir_list: List[str] = os.listdir(os.path.join(MAP_DIR, dir))
        single_map_dir_list = sorted(single_map_dir_list)
        for single_map_dir in single_map_dir_list:
            if not os.path.isdir(os.path.join(MAP_DIR, dir, single_map_dir)):
                continue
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
                map_info.update(build_screen_images(jpg_path, dir))
            map_list.append(map_info)
        write_json(os.path.join(MAP_DIR, dir, "info.json"), map_list)
        # 同时输出仅包含最新版本的 latest.json，避免页面只需要最新版本时拉取全部历史版本
        write_json(os.path.join(MAP_DIR, dir, "latest.json"), map_list[-1])
    print("***** get map info *****")

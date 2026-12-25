import os
import json
import re
from PIL import Image, ImageFile
from typing import List

MAP_DIR = os.path.join(os.getcwd(), "maps")

ImageFile.LOAD_TRUNCATED_IMAGES = True
Image.MAX_IMAGE_PIXELS = None

if __name__ == "__main__":
    print("***** get map info *****")
    all_map_dir_list: List[str] = os.listdir(MAP_DIR)
    latest_dirs: List[tuple] = []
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
            year: int = int(single_map_dir[:4])
            month: int = int(single_map_dir[4:6])
            day: int = int(single_map_dir[6:8])
            map_info = {
                "dir": single_map_dir,
                "time": {
                    "year": year,
                    "month": month,
                    "day": day
                }
            }
            map_list.append(map_info)
            if not os.path.exists(os.path.join(MAP_DIR, dir, single_map_dir, dir + ".webp")):
                print("convert to webp")
                im = Image.open(os.path.join(MAP_DIR, dir, single_map_dir, dir + ".jpg"))
                im.save(os.path.join(MAP_DIR, dir, single_map_dir, dir + ".webp"), "WEBP",
                        lossless=False,
                        quality=100,
                        method=6)
        with open(os.path.join(MAP_DIR, dir, "info.json"), "w") as json_file:
            json.dump(map_list, json_file, indent=4, ensure_ascii=False)
        # 同时输出仅包含最新版本的 latest.json，避免页面加载时拉取全部历史版本
        with open(os.path.join(MAP_DIR, dir, "latest.json"), "w") as json_file:
            json.dump(map_list[-1], json_file, indent=4, ensure_ascii=False)
        latest_dirs.append((dir, map_list[-1]["dir"]))
    # 地图页在图片加载前，按 pages/scripts/config.js 里 mapSizes 登记的成图尺寸预留空间。
    # 最新成图的尺寸没有登记时提醒更新，否则图片出现时页面会跳一下。只提醒、不中断。
    config_path = os.path.join(os.getcwd(), "pages", "scripts", "config.js")
    if os.path.exists(config_path):
        with open(config_path, "r", encoding="utf-8") as config_file:
            registered_sizes = set(
                (int(width), int(height))
                for _, width, height in re.findall(r'"(\w+)":\s*\[(\d+),\s*(\d+)\]', config_file.read())
            )
        for dir, latest_dir in latest_dirs:
            webp_path = os.path.join(MAP_DIR, dir, latest_dir, dir + ".webp")
            if not os.path.exists(webp_path):
                continue
            width, height = Image.open(webp_path).size
            if (width, height) not in registered_sizes:
                print("WARNING: {} latest webp is {}x{}, which is not registered in mapSizes "
                      "(pages/scripts/config.js); the map page will shift when the image loads".format(dir, width, height))
    print("***** get map info *****")

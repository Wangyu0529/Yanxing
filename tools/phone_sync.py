"""Exchange only meal packets and estimates between iCloud Drive and the local inbox."""
import argparse
import json
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server import INBOX, ID, receive
from tools.meals_common import valid_estimate

CLOUD = Path.home() / "Library/Mobile Documents/com~apple~CloudDocs/燕行餐食"
LOCAL = Path.home() / "Library/Application Support/Yanxing"


def read_json(path):
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    if not isinstance(raw, dict):
        raise ValueError(f"{path.name} 格式错误，原文件已保留")
    return raw


def packet(required=True):
    # The second path is a manually transferred Mac copy, not the iPhone sandbox.
    for path in (CLOUD / "手机餐食.json", LOCAL / "Meals.json"):
        obj = read_json(path)
        if obj is None:
            continue
        if obj.get("type") != "phone-meals-1" or not isinstance(obj.get("meals"), list):
            raise ValueError(f"{path.name} 不是有效的手机餐食清单")
        ids = set()
        for item in obj["meals"]:
            ident = item.get("id") if isinstance(item, dict) else None
            if not isinstance(ident, str) or not ID.fullmatch(ident) or ident in ids:
                raise ValueError("餐次编号无效或重复")
            ids.add(ident)
        active = obj.get("active", list(ids))
        if not isinstance(active, list) or not all(isinstance(i, str) for i in active) or set(active) != ids:
            raise ValueError("手机待办编号和餐次不一致，请刷新清单")
        return obj, path
    if required:
        raise ValueError("未收到手机清单。在 iPhone 燕行选择 iCloud 云盘的「燕行餐食」文件夹，然后点「刷新餐食和结果」。")
    return None, None


def import_meals():
    obj, source = packet()
    for item in obj["meals"]:
        fields = {k: item.get(k, "") for k in ("id", "date", "slot", "desc", "image")}
        if not all(isinstance(v, str) for v in fields.values()):
            raise ValueError("手机清单含无效的餐食字段")
        receive(fields)
    print(f"已从 {source} 核对 {len(obj['meals'])} 餐，按编号去重保存到 {INBOX / '待分析'}")
    if obj.get("coffee"):
        print("手机端会按当天记录处理默认拿铁")


def atomic_write(path, data):
    if path.is_file() and path.read_bytes() == data:
        return
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
        try:
            f.write(data)
            f.close()
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)


def published(path):
    payload = read_json(path)
    if payload is None:
        return {}
    data = payload.get("results")
    if payload.get("type") != "results-1" or not isinstance(data, dict):
        raise ValueError(f"{path.name} 格式错误，原文件已保留")
    if not all(ID.fullmatch(key) and isinstance(v, dict) for key, v in data.items()):
        raise ValueError(f"{path.name} 含无效餐次，原文件已保留")
    return {key: valid_estimate(v) for key, v in data.items()}


def export_results(existing=False):
    directory = INBOX / "分析结果"
    if existing:
        ids = [p.stem for p in sorted(directory.glob("*.json")) if ID.fullmatch(p.stem)]
    else:
        obj, _ = packet()
        ids = [m["id"] for m in obj["meals"]]
    ready = {}
    for ident in ids:
        result = read_json(directory / f"{ident}.json")
        if result is not None:
            ready[ident] = valid_estimate(result)
    if not ready:
        print("当前没有可回传的新结果，原结果包保持不变。")
        return

    # A new phone packet contains unfinished meals only. Do not lose older results.
    cloud = CLOUD / "燕行结果.json"
    results = published(cloud)
    for ident, value in ready.items():
        if not existing or ident not in results:
            results[ident] = value
    data = json.dumps({"type": "results-1", "results": results}, ensure_ascii=False, indent=2).encode()
    if len(data) >= 16_000_000:
        raise ValueError("结果文件超出手机读取上限，未覆盖原有文件")
    LOCAL.mkdir(parents=True, exist_ok=True, mode=0o700)
    atomic_write(LOCAL / "Results.json", data)
    try:
        atomic_write(cloud, data)
    except OSError as exc:
        raise OSError(f"iCloud 写入失败，已保留 Mac 结果副本。{exc}") from exc
    print(f"结果包共 {len(results)} 餐，已保存到 {cloud}。上传和手机读取以设备同步状态为准。")


def status():
    obj, source = packet(required=False)
    ids = [m["id"] for m in obj["meals"]] if obj else []
    ready = sum((INBOX / "分析结果" / f"{i}.json").is_file() for i in ids)
    print(json.dumps({"source": str(source) if source else "尚未收到手机清单",
                      "meals": len(ids) if obj else None, "results": ready,
                      "published": len(published(CLOUD / "燕行结果.json"))}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--import", dest="do_import", action="store_true", help="导入手机餐食")
    group.add_argument("--export", dest="do_export", action="store_true", help="回传分析结果")
    group.add_argument("--publish-existing", action="store_true", help="首次补发本机已有结果，仅补充云端缺少的编号")
    group.add_argument("--status", action="store_true", help="查看手机餐食与分析结果状态")
    args = parser.parse_args()
    try:
        if args.do_import:
            import_meals()
        elif args.do_export or args.publish_existing:
            export_results(existing=args.publish_existing)
        else:
            status()
    except (ValueError, TypeError, OSError) as exc:
        sys.exit(f"餐食同步未完成：{exc}")

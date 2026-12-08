#!/usr/bin/env python3
"""
色IDの対応表 (js/data/colors.js) を ARK Smart Breeding (ASB) のデータから作るスクリプト。

使い方:
    python3 tools/build-colors.py <ASB の json/values フォルダ> > js/data/colors.js

ASB のリポジトリ: https://github.com/cadon/ARKStatsExtractor (MIT License)
  - ARKBreedingStats/json/values/values.json      … 通常色 (ID 1〜100) の定義
  - ARKBreedingStats/json/values/ASA-values.json  … ASA の染料色 (ID 128〜254) の定義

色の値は Unreal Engine の「リニア値」で記録されているため、ASB と同じ計算式
    int(255.999 * value ** (1 / 2.2))  (0〜255 に収める)
で画面用の RGB に変換する。
ark.wiki.gg の Color IDs ページ (ASA 版) と全件一致することを確認済み (2026-12-08)。
"""
import json
import sys
from pathlib import Path


def to_srgb(v: float) -> int:
    x = int(255.999 * (max(0.0, v) ** (1 / 2.2)))
    return max(0, min(255, x))


def main() -> None:
    folder = Path(sys.argv[1])
    base = json.loads((folder / "values.json").read_text(encoding="utf-8-sig"))
    asa = json.loads((folder / "ASA-values.json").read_text(encoding="utf-8-sig"))

    entries = []
    for i, (name, lin) in enumerate(base["colorDefinitions"], start=1):
        entries.append((i, name, lin, False))
    start = int(asa["dyeStartIndex"])
    for j, (name, lin) in enumerate(asa["dyeDefinitions"]):
        entries.append((start + j, name, lin, True))

    out = []
    out.append("// このファイルは tools/build-colors.py で自動生成しています。直接編集しないでください。")
    out.append("// 出典: ARK Smart Breeding (cadon/ARKStatsExtractor, MIT License) の色定義データ")
    out.append(f"// values.json version {base.get('version')} / ASA-values.json version {asa.get('version')}")
    out.append("// [色ID, 名前, 画面用の色 (#RRGGBB), 染料かどうか]")
    out.append("export const COLOR_TABLE = [")
    for cid, name, lin, dye in entries:
        hexv = "#%02X%02X%02X" % tuple(to_srgb(c) for c in lin[:3])
        out.append(f"  [{cid}, {json.dumps(name, ensure_ascii=False)}, \"{hexv}\", {'true' if dye else 'false'}],")
    out.append("];")
    print("\n".join(out))


if __name__ == "__main__":
    main()

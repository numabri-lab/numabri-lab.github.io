#!/usr/bin/env python3
"""
動作確認用の「架空の」ASB ライブラリデータ (sample/sample-library.json) を作るスクリプト。
実在のプレイヤーや個体とは関係ありません。

使い方:
    python3 tools/make-sample.py > sample/sample-library.json

ASB が保存するのと同じ形 (FormatVersion 1.13, Game "ASA") で書き出す。
値が 0 の項目は ASB と同じく省略する。
"""
import json
import uuid

TEK = "/Game/PrimalEarth/Dinos/Giganotosaurus/BionicGigant_Character_BP.BionicGigant_Character_BP"
GIGA = "/Game/PrimalEarth/Dinos/Giganotosaurus/Gigant_Character_BP.Gigant_Character_BP"

NS = uuid.UUID("2f1d0c55-6a1c-4d5e-9c43-6b0b5a7c0a11")


def gid(name: str) -> str:
    return str(uuid.uuid5(NS, name))


# 色ID (TEK ギガが野生で持つ色から)
BLACK, DARK_GREEN, DARK_GREY, ALBINO = 14, 16, 13, 36
DINO_DARK_GREEN, DINO_DARK_RED, DINO_DARKER_GREY = 27, 20, 35
DINO_LIGHT_GREEN, DINO_MEDIUM_GREEN, LIGHT_GREEN = 25, 26, 7
LIGHT_GREY, LIGHT_RED, RED = 8, 12, 1
LIGHT_ORANGE, LIGHT_YELLOW, DINO_LIGHT_BLUE = 10, 11, 28


def creature(name, sex, *, wild=None, mutated=None, mat=0, pat=0, colors=None,
             father=None, mother=None, status=0, flags=None, blueprint=TEK, gen=0):
    wild = wild or [40, 35, 0, 30, 32, 0, 0, 38, 41, 0, 0, 0]
    wild = list(wild)
    mutated = mutated or [0] * 12
    wild[2] = sum(wild) - wild[2] + sum(mutated)  # 気絶値 = ほかのレベルの合計
    c = {
        "speciesBlueprint": blueprint,
        "name": name,
        "sex": {"male": 1, "female": 2}[sex],
        "status": status,
        "flags": flags if flags is not None else (1 << status),
        "levelsWild": wild,
        "levelsDom": [0] * 12,
        "levelsMutated": mutated,
        "tamingEff": 1.0,
        "imprintingBonus": 1.0,
        "guid": gid(name),
        "ArkId": 0,
        "isBred": True,
        "generation": gen,
        "colors": colors or [BLACK, 0, LIGHT_RED, 0, DINO_DARKER_GREY, LIGHT_GREEN],
        "growingUntil": None,
        "tags": [],
    }
    if father:
        c["fatherGuid"] = gid(father)
    if mother:
        c["motherGuid"] = gid(mother)
    if mat:
        c["mutationsMaternal"] = mat
    if pat:
        c["mutationsPaternal"] = pat
    # ASB と同じく、0 や空の項目は書かない
    for k in ["ArkId", "generation", "tags"]:
        if not c[k]:
            del c[k]
    return c


def mut(stat_levels):
    m = [0] * 12
    for i, v in stat_levels.items():
        m[i] = v
    return m


# 基本の個体値 (野生レベル)。積み上げ用オスとクリーンなメスは、ここをそろえておく
BASE_WILD = [40, 35, 0, 30, 32, 0, 0, 38, 41, 0, 0, 0]


def wild_with(changes):
    w = list(BASE_WILD)
    for i, v in changes.items():
        w[i] = v
    return w


creatures = [
    # --- 目印「親_」の付いた厳選済みの親 (ASB にはこの親だけを登録する想定) ---
    # 積み上げ用オスの候補が2体 (変異の進み具合と、野生の個体値が違う)
    creature("親_ツミアゲ", "male", mutated=mut({0: 24}), mat=3, pat=15,
             colors=[BLACK, 0, DARK_GREY, 0, DINO_DARKER_GREY, LIGHT_GREEN], father="ゼンダイ", mother="メス01", gen=12),
    creature("親_ツミアゲ2", "male", wild=wild_with({0: 42}), mutated=mut({0: 20}), mat=1, pat=12,
             colors=[DARK_GREY, 0, BLACK, 0, LIGHT_GREY, LIGHT_GREEN], gen=10),
    # クリーンなメスの代表 (2体は値がそろっている。親_メス03 だけ重量の個体値が違う)
    creature("親_メス代表", "female", colors=[BLACK, 0, LIGHT_RED, 0, DINO_DARKER_GREY, LIGHT_GREEN]),
    creature("親_メス代表2", "female", colors=[DARK_GREY, 0, LIGHT_RED, 0, ALBINO, LIGHT_GREEN]),
    creature("親_メス03", "female", wild=wild_with({7: 36}),
             colors=[LIGHT_GREY, 0, DARK_GREY, 0, ALBINO, LIGHT_RED]),
    # --- 目印の付いた親から生まれた子 ---
    # 体力に変異 (父から +1。色も1か所変わっている)
    creature("ツミアゲの息子", "male", mutated=mut({0: 26}), pat=19,
             colors=[BLACK, 0, DINO_DARK_RED, 0, DINO_DARKER_GREY, LIGHT_GREEN], father="親_ツミアゲ", mother="親_メス代表", gen=13),
    # 変異なし (父の変異を受け継いだだけ)
    creature("ツミアゲの娘", "female", mutated=mut({0: 24}), pat=18,
             colors=[DARK_GREY, 0, LIGHT_RED, 0, DINO_DARKER_GREY, LIGHT_GREEN], father="親_ツミアゲ", mother="親_メス代表2", gen=13),
    # 近接攻撃力に変異 (母から +1)
    creature("ツミアゲの娘2", "female", mutated=mut({8: 2}), mat=1, pat=18,
             colors=[BLACK, 0, LIGHT_RED, 0, LIGHT_GREY, LIGHT_GREEN], father="親_ツミアゲ", mother="親_メス代表", gen=13),
    # --- そのほかの個体 ---
    creature("ゼロ", "male", colors=[RED, 0, LIGHT_RED, 0, DINO_DARKER_GREY, LIGHT_RED]),
    creature("オーバー", "male", mutated=mut({8: 4}), mat=1, pat=-2147483620,
             colors=[DINO_DARK_RED, 0, BLACK, 0, LIGHT_GREY, LIGHT_ORANGE], gen=33),
    creature("バイバイ", "male", mat=268435456, pat=268435456,
             colors=[DARK_GREEN, 0, DINO_MEDIUM_GREEN, 0, DARK_GREY, LIGHT_GREEN], gen=29),
    creature("キョセイ", "male", flags=1 | 128,
             colors=[LIGHT_GREY, 0, DINO_LIGHT_GREEN, 0, BLACK, LIGHT_YELLOW]),
    creature("メス01", "female", colors=[BLACK, 0, LIGHT_RED, 0, ALBINO, LIGHT_GREEN]),
    creature("メス04", "female", colors=[DINO_DARK_GREEN, 0, BLACK, 0, LIGHT_GREY, DINO_LIGHT_BLUE]),
    creature("メス05", "female", colors=[RED, 0, DINO_DARK_RED, 0, DINO_DARKER_GREY, LIGHT_GREEN]),
    creature("バイバイ姉", "female", mat=268435456, pat=268435456,
             colors=[DARK_GREEN, 0, DINO_MEDIUM_GREEN, 0, DARK_GREY, LIGHT_GREEN], gen=29),
    creature("オーバーの娘", "female", pat=-2147483619, mutated=mut({8: 4}),
             colors=[DINO_DARK_RED, 0, BLACK, 0, ALBINO, LIGHT_ORANGE], father="オーバー", mother="メス04", gen=34),
    creature("シボウ", "female", status=1,
             colors=[DINO_LIGHT_GREEN, 0, RED, 0, DINO_DARK_GREEN, LIGHT_GREEN]),
    # --- 親として名前だけ登録された「仮の個体」 ---
    {
        "speciesBlueprint": TEK,
        "name": "ゼンダイ",
        "sex": 1,
        "status": 0,
        "flags": 1 | 256,
        "guid": gid("ゼンダイ"),
    },
    # --- 別の種類 (通常のギガノトサウルス。TEK ギガとは掛け合わせできない) ---
    creature("ふつうのギガ", "female", blueprint=GIGA, colors=[22, 0, 0, 0, 24, 33]),
]

library = {
    "FormatVersion": "1.13",
    "creatures": creatures,
    "creaturesValues": [],
    "timerListEntries": [],
    "incubationListEntries": [],
    "maxDomLevel": 88,
    "maxWildLevel": 150,
    "minChartLevel": 0,
    "maxChartLevel": 50,
    "maxBreedingSuggestions": 10,
    "wildLevelStep": 5,
    "maxServerLevel": 450,
    "serverMultipliers": {
        "statMultipliers": None,
        "TamingSpeedMultiplier": 1.0,
        "MatingSpeedMultiplier": 1.0,
        "MatingIntervalMultiplier": 1.0,
        "EggHatchSpeedMultiplier": 1.0,
        "BabyMatureSpeedMultiplier": 1.0,
        "BabyFoodConsumptionSpeedMultiplier": 1.0,
        "BabyCuddleIntervalMultiplier": 1.0,
        "BabyImprintingStatScaleMultiplier": 1.0,
        "BabyImprintAmountMultiplier": 1.0,
        "AllowSpeedLeveling": False,
        "AllowFlyerSpeedLeveling": False,
    },
    "Game": "ASA",
    "changeCreatureStatusOnSavegameImport": True,
    "modIDs": [],
    "players": [],
    "tribes": [],
    "noteList": [],
    "tagsInclude": [],
    "tagsExclude": [],
}

print(json.dumps(library, ensure_ascii=False, indent=2))

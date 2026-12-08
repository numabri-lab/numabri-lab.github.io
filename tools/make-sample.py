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
TEK_REX = "/Game/PrimalEarth/Dinos/Rex/BionicRex_Character_BP.BionicRex_Character_BP"
REX = "/Game/PrimalEarth/Dinos/Rex/Rex_Character_BP.Rex_Character_BP"
ENIGMA = "/Game/ASA/Dinos/Chameleon/Chameleon_Character_BP.Chameleon_Character_BP"
OWL = "/Game/Extinction/Dinos/Owl/Owl_Character_BP.Owl_Character_BP"
R_OWL = "/Game/Genesis2/Dinos/BiomeVariants/Owl_Character_BP_Eden.Owl_Character_BP_Eden"

NS = uuid.UUID("2f1d0c55-6a1c-4d5e-9c43-6b0b5a7c0a11")


def gid(name: str) -> str:
    return str(uuid.uuid5(NS, name))


# 色ID (TEK ギガが野生で持つ色から)
BLACK, DARK_GREEN, DARK_GREY, ALBINO = 14, 16, 13, 36
DINO_DARK_GREEN, DINO_DARK_RED, DINO_DARKER_GREY = 27, 20, 35
DINO_LIGHT_GREEN, DINO_MEDIUM_GREEN, LIGHT_GREEN = 25, 26, 7
LIGHT_GREY, LIGHT_RED, RED = 8, 12, 1
LIGHT_ORANGE, LIGHT_YELLOW, DINO_LIGHT_BLUE = 10, 11, 28
# 色ID (ほかの生物用)
DINO_LIGHT_ORANGE, DINO_DARK_BLUE, DINO_MEDIUM_BROWN, DINO_DARK_BROWN = 21, 29, 33, 34
BIGFOOT0, WOLF_FUR, DRAGON_GREEN0, WYVERN_BLUE0, NEAR_BLACK, MUSTARD = 37, 40, 45, 51, 56, 78
TURQUOISE, CORAL, ORANGE, MINT, LAVENDER, CUSTARD, CREAM = 59, 74, 75, 84, 91, 99, 100
WHITE, NEAR_WHITE, DINO_DARK_PURPLE, DINO_LIGHT_PURPLE = 18, 55, 31, 30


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

    # ===== TEK ティラノサウルス (部位 0〜5 をすべて使う) =====
    creature("親_ティラノ", "male", blueprint=TEK_REX, wild=[38, 33, 0, 29, 31, 0, 0, 36, 44, 0, 0, 0],
             mutated=mut({8: 30}), mat=2, pat=16, gen=9,
             colors=[DINO_DARK_BLUE, LIGHT_GREY, DINO_DARKER_GREY, BIGFOOT0, DRAGON_GREEN0, LIGHT_ORANGE]),
    creature("親_ティラノメス", "female", blueprint=TEK_REX, wild=[38, 33, 0, 29, 31, 0, 0, 36, 44, 0, 0, 0],
             colors=[DINO_LIGHT_ORANGE, WOLF_FUR, DINO_MEDIUM_BROWN, LIGHT_GREY, NEAR_BLACK, LIGHT_GREEN]),
    creature("ティラノの息子", "male", blueprint=TEK_REX, wild=[38, 33, 0, 29, 31, 0, 0, 36, 44, 0, 0, 0],
             mutated=mut({8: 32}), pat=19, gen=10, father="親_ティラノ", mother="親_ティラノメス",
             colors=[DINO_DARK_BLUE, WOLF_FUR, DINO_DARKER_GREY, CREAM, DRAGON_GREEN0, LIGHT_GREEN]),
    creature("ティラノ01", "female", blueprint=TEK_REX, wild=[35, 30, 0, 27, 33, 0, 0, 39, 40, 0, 0, 0],
             colors=[MUSTARD, DINO_DARK_BROWN, BIGFOOT0, DINO_DARK_BROWN, WYVERN_BLUE0, DINO_LIGHT_PURPLE]),
    # 別の種類 (通常のティラノ。TEK ティラノとは掛け合わせできない)
    creature("ふつうのティラノ", "male", blueprint=REX, colors=[33, 34, 0, 0, 21, 100]),

    # ===== エニグマサウルス (部位 0〜5 をすべて使う) =====
    creature("親_エニグマ", "male", blueprint=ENIGMA, wild=[34, 36, 0, 31, 30, 0, 0, 42, 37, 0, 0, 0],
             mutated=mut({7: 12}), pat=6, gen=6,
             colors=[DINO_DARK_GREEN, DINO_LIGHT_ORANGE, TURQUOISE, LAVENDER, CUSTARD, DINO_DARK_RED]),
    creature("親_エニグマメス", "female", blueprint=ENIGMA, wild=[34, 36, 0, 31, 30, 0, 0, 42, 37, 0, 0, 0],
             colors=[DINO_DARK_PURPLE, CORAL, MINT, ORANGE, CREAM, DINO_DARK_GREEN]),
    creature("エニグマ01", "female", blueprint=ENIGMA, wild=[36, 31, 0, 33, 35, 0, 0, 38, 39, 0, 0, 0],
             colors=[DINO_DARK_GREEN, ORANGE, DINO_LIGHT_ORANGE, MINT, CUSTARD, DINO_DARK_PURPLE]),

    # ===== 雪フクロウ (部位 0・2・4・5 を使う。1・3 は使われていない) =====
    creature("親_フクロウ", "male", blueprint=OWL, wild=[37, 40, 0, 28, 30, 0, 0, 41, 35, 0, 0, 0],
             mutated=mut({1: 8}), mat=1, pat=4, gen=4,
             colors=[LIGHT_GREY, 0, DINO_DARK_BROWN, 0, WHITE, DINO_LIGHT_BLUE]),
    creature("親_フクロウメス", "female", blueprint=OWL, wild=[37, 40, 0, 28, 30, 0, 0, 41, 35, 0, 0, 0],
             colors=[NEAR_WHITE, 0, DARK_GREY, 0, LIGHT_GREY, DINO_MEDIUM_BROWN]),
    creature("フクロウ01", "female", blueprint=OWL, wild=[39, 37, 0, 30, 29, 0, 0, 40, 36, 0, 0, 0],
             colors=[DINO_LIGHT_BLUE, 0, LIGHT_GREY, 0, NEAR_WHITE, DARK_GREY]),
    # 別の種類 (R-雪フクロウ。通常の雪フクロウとは掛け合わせできない)
    creature("アール雪フクロウ", "female", blueprint=R_OWL, colors=[NEAR_BLACK, 0, DINO_DARK_BLUE, 0, DARK_GREY, DINO_DARK_BLUE]),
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

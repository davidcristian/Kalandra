import { describe, expect, it } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { parseModInfoLine } from "@/parser/advanced-mod-desc";
import { ModifierType } from "@/parser/modifiers";
import type { Config } from "@/web/Config";

// The tablet of a bug report
const JAPANESE_TABLET = `アイテムクラス: 石板
レアリティ: レア
異世界の典礼
デリリウムの石板
--------
アイテムレベル: 80
--------
{ 暗黙モッド }
マップにデリリウムの鏡を追加する
残り使用可能回数 10回
--------
{ プレフィックスモッド「宝庫番の」 (ティア: 1) }
マップにレアのチェストが追加で2(2-3)個出現する
{ プレフィックスモッド「挑戦者の」 (ティア: 1) }
モンスターはエフェクティブが12(10-15)%増加する
{ サフィックスモッド 「地図製作者の」 (ティア: 1) }
マップで見つかるウェイストーンの数量が36(30-40)%増加する
{ サフィックスモッド 「シュラインの」 (ティア: 1) }
マップにシュラインが出現する確率が92(70-100)%増加する
--------
自身のマップデバイスで使用してマップにモッドを追加できる。
`;

async function load(language: Config["language"]) {
  setupTests({ language });
  await init(language);
}

describe("the headers of modifiers", () => {
  it("have their names, tiers and sides read in Japanese", async () => {
    await load("ja");

    const { newMods } = parseClipboard(JAPANESE_TABLET)._unsafeUnwrap();
    const read = newMods.map(({ info: { type, generation, name, tier } }) => [
      type,
      generation,
      name,
      tier,
    ]);

    expect(read).toEqual([
      ["implicit", undefined, undefined, undefined],
      ["explicit", "prefix", "宝庫番の", 1],
      ["explicit", "prefix", "挑戦者の", 1],
      ["explicit", "suffix", "地図製作者の", 1],
      ["explicit", "suffix", "シュラインの", 1],
    ]);
  });

  // The French headers are built from the ClientStrings of game version 1.0.1
  it.each([
    [
      "{ Suffixe : « des Compartiments »\u00a0(Palier : 1) }",
      { type: "explicit", generation: "suffix", tier: 1 },
      "des Compartiments",
    ],
    [
      "{ Fissuré Préfixe : « des Azmériens »\u00a0(Palier : 2) \u2014 Vie }",
      { type: "fractured", generation: "prefix", tier: 2 },
      "des Azmériens",
    ],
    ["{ Préfixe : « Protecteur » }", { generation: "prefix" }, "Protecteur"],
    ["{ Modificateur Implicite }", { type: "implicit" }, undefined],
  ])("are read in French: %s", async (line, info, name) => {
    await load("fr");

    const read = parseModInfoLine(line, ModifierType.Explicit);

    expect(read).toMatchObject(info);
    expect(read.name).toBe(name);
  });

  it.each([
    ["fr", 'Suffixe : "des Compartiments"', "des Compartiments"],
    ["ja", 'サフィックスモッド "格納の"', "格納の"],
  ] as const)(
    "are read in %s with straight quotes, as the appraiser writes them",
    async (language, header, name) => {
      await load(language);

      expect(
        parseModInfoLine(`{ ${header} }`, ModifierType.Explicit),
      ).toMatchObject({ generation: "suffix", name });
    },
  );
});

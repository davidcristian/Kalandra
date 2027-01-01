import type { Config } from "@/web/Config";

/** The name and the line, for a roll of 1, of a normal modifier and of the one for powerful map bosses. */
export interface ModifierPair {
  normal: [name: string, line: string];
  boss: [name: string, line: string];
}

/**
 * The modifiers of an Overseer Tablet that share a line, from `Mods` and `tablet_stat_descriptions.csd` of game version
 * 1.0.1, with the headers from `ClientStrings`. A name that differs by gender has its first form.
 */
export const OVERSEER_TABLET_LINES: Array<{
  language: Config["language"];
  /** The headers, with `{0}` for the name. */
  prefix: string;
  suffix: string;
  strongbox: ModifierPair;
  shrine: ModifierPair;
  essence: ModifierPair;
  azmeriSpirit: ModifierPair;
}> = [
  {
    language: "en",
    prefix: 'Prefix Modifier "{0}" (Tier: 1)',
    suffix: 'Suffix Modifier "{0}" (Tier: 1)',
    strongbox: {
      normal: ["of the Antiquarian", "Map contains an additional Strongbox"],
      boss: ["of Compartments", "Map contains an additional Strongbox"],
    },
    shrine: {
      normal: ["of the Devoted", "Map contains an additional Shrine"],
      boss: ["of Worship", "Map contains an additional Shrine"],
    },
    essence: {
      normal: ["Crystallised", "Map contains an additional Essence"],
      boss: ["of Crystals", "Map contains an additional Essence"],
    },
    azmeriSpirit: {
      normal: ["Azmeri's", "Map contains 1 additional Azmeri Spirit"],
      boss: ["of Wisps", "Map contains an additional Azmeri Spirit"],
    },
  },
  {
    language: "ru",
    prefix: 'Префикс "{0}" (Уровень: 1)',
    suffix: 'Суффикс "{0}" (Уровень: 1)',
    strongbox: {
      normal: ["антиквара", "На карте можно встретить дополнительный ларец"],
      boss: ["отсеков", "На карте можно встретить дополнительный ларец"],
    },
    shrine: {
      normal: [
        "приверженцев",
        "На карте можно встретить дополнительный алтарь",
      ],
      boss: ["поклонения", "На карте можно встретить дополнительный алтарь"],
    },
    essence: {
      normal: [
        "Кристаллизованный",
        "На карте можно встретить дополнительную Сущность",
      ],
      boss: ["кристаллов", "На карте можно встретить дополнительную Сущность"],
    },
    azmeriSpirit: {
      normal: [
        "Духовный",
        "На карте можно встретить дополнительных духов азмири: 1",
      ],
      boss: [
        "огоньков",
        "На карте можно встретить дополнительного духа азмири",
      ],
    },
  },
  {
    language: "de",
    prefix: 'Präfix-Modifikator "{0}" (Level: 1)',
    suffix: 'Suffix-Modifikator "{0}" (Level: 1)',
    strongbox: {
      normal: ["des Antiquars", "Karte enthält einen zusätzlichen Tresor"],
      boss: ["der Schatztruhen", "Karte enthält einen zusätzlichen Tresor"],
    },
    shrine: {
      normal: ["des Ergebenen", "Karte enthält einen zusätzlichen Schrein"],
      boss: ["der Verehrung", "Karte enthält einen zusätzlichen Schrein"],
    },
    essence: {
      normal: ["Kristallisierter", "Karte enthält eine zusätzliche Essenz"],
      boss: ["der Kristalle", "Karte enthält eine zusätzliche Essenz"],
    },
    azmeriSpirit: {
      normal: ["Azmeris", "Karte enthält 1 zusätzlichen Azmeri-Geist"],
      boss: ["der Irrlichter", "Karte enthält einen zusätzlichen Azmeri-Geist"],
    },
  },
  {
    language: "fr",
    prefix: "Préfixe : « {0} »\u00a0(Palier : 1)",
    suffix: "Suffixe : « {0} »\u00a0(Palier : 1)",
    strongbox: {
      normal: [
        "de l'Antiquaire",
        "La Carte contient un Coffre-fort supplémentaire",
      ],
      boss: [
        "des Compartiments",
        "La Carte contient un Coffre-fort supplémentaire",
      ],
    },
    shrine: {
      normal: ["du Dévoué", "La Carte contient un Autel supplémentaire"],
      boss: ["de l'Adoration", "La Carte contient un Autel supplémentaire"],
    },
    essence: {
      normal: ["Cristallisé", "La Carte contient une Essence supplémentaire"],
      boss: ["des Cristaux", "La Carte contient une Essence supplémentaire"],
    },
    azmeriSpirit: {
      normal: [
        "des Azmériens",
        "La Carte contient 1 Esprit azmérien supplémentaire",
      ],
      boss: [
        "des Flammeroles",
        "La Carte contient un Esprit azmérien supplémentaire",
      ],
    },
  },
  {
    language: "es",
    prefix: 'Mod. de prefijo "{0}"\u00a0(Grado: 1)',
    suffix: 'Mod. de sufijo "{0}"\u00a0(Grado: 1)',
    strongbox: {
      normal: ["del anticuario", "El mapa contiene una caja fuerte adicional"],
      boss: ["de compartimentos", "El mapa contiene una caja fuerte adicional"],
    },
    shrine: {
      normal: ["de los devotos", "El mapa contiene un santuario adicional"],
      boss: ["de adoración", "El mapa contiene un santuario adicional"],
    },
    essence: {
      normal: ["cristalizado", "El mapa contiene una esencia adicional"],
      boss: ["de cristales", "El mapa contiene una esencia adicional"],
    },
    azmeriSpirit: {
      normal: [
        "de los azmeri",
        "El mapa contiene 1 espíritu azmeriano adicional",
      ],
      boss: [
        "de fuegos fatuos",
        "El mapa contiene un espíritu azmeriano adicional",
      ],
    },
  },
  {
    language: "pt",
    prefix: 'Modificador de Prefixo "{0}"(Nível: 1)',
    suffix: 'Modificador de Sufixo "{0}"(Nível: 1)',
    strongbox: {
      normal: ["do Antiquário", "Mapa contém 1 caixa-forte adicional"],
      boss: ["dos Compartimentos", "Mapa contém 1 caixa-forte adicional"],
    },
    shrine: {
      normal: ["do Devoto", "Mapa contém 1 altar adicional"],
      boss: ["da Devoção", "Mapa contém 1 altar adicional"],
    },
    essence: {
      normal: ["Cristalizado", "Mapa contém 1 essência adicional"],
      boss: ["dos Cristais", "Mapa contém 1 essência adicional"],
    },
    azmeriSpirit: {
      normal: ["Do Azmeri", "Mapa contém 1 espírito azmeri adicional"],
      boss: ["dos Lúmens", "Mapa contém 1 espírito azmeri adicional"],
    },
  },
  {
    language: "ja",
    prefix: "プレフィックスモッド「{0}」 (ティア: 1)",
    suffix: "サフィックスモッド 「{0}」 (ティア: 1)",
    strongbox: {
      normal: ["古物研究家の", "マップにストロングボックスが追加で1個出現する"],
      boss: ["格納の", "マップにストロングボックスが追加で1個出現する"],
    },
    shrine: {
      normal: ["信仰深きものの", "マップにシュラインが追加で1個出現する"],
      boss: ["崇拝の", "マップにシュラインが追加で1個出現する"],
    },
    essence: {
      normal: ["結晶化した", "マップにエッセンスが追加で1個出現する"],
      boss: ["結晶の", "マップにエッセンスが追加で1個出現する"],
    },
    azmeriSpirit: {
      normal: ["アズメリによる", "マップにアズメリの精霊が追加で1体出現する"],
      boss: ["ウィスプの", "マップにアズメリの精霊が追加で1体出現する"],
    },
  },
  {
    language: "ko",
    prefix: '접두어 속성 부여 "{0}" (등급: 1)',
    suffix: '접미어 속성 부여 "{0}" (등급: 1)',
    strongbox: {
      normal: ["- 골동품 애호가", "지도에 금고 1개 추가 등장"],
      boss: ["- 공간", "지도에 금고 1개 추가 등장"],
    },
    shrine: {
      normal: ["- 헌신적인 자", "지도에 성소 1개 추가 등장"],
      boss: ["- 숭배", "지도에 성소 1개 추가 등장"],
    },
    essence: {
      normal: ["결정화된", "지도에 에센스 1개 추가 등장"],
      boss: ["- 수정", "지도에 에센스 1개 추가 등장"],
    },
    azmeriSpirit: {
      normal: ["아즈메리의", "지도에 아즈메리 혼백 1개 추가 등장"],
      boss: ["- 도깨비불", "지도에 아즈메리 혼백 1개 추가 등장"],
    },
  },
  {
    language: "cmn-Hant",
    prefix: '前綴 "{0}"(階層：1)',
    suffix: '後綴 "{0}"(階層：1)',
    strongbox: {
      normal: ["收藏家之", "地圖內含有額外的一個保險箱"],
      boss: ["隔間之", "地圖內含有額外的一個保險箱"],
    },
    shrine: {
      normal: ["奉獻之", "地圖內含有額外的一個神殿"],
      boss: ["崇拜之", "地圖內含有額外的一個神殿"],
    },
    essence: {
      normal: ["晶化的", "地圖內含有額外的一個精髓"],
      boss: ["晶石之", "地圖內含有額外的一個精髓"],
    },
    azmeriSpirit: {
      normal: ["阿茲莫里的", "地圖內含有1個額外阿茲莫里魂靈"],
      boss: ["妖精之", "地圖內含有額外的一個阿茲莫里魂靈"],
    },
  },
];

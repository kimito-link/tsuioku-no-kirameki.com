import { describe, expect, it } from 'vitest';
import { isNicoLiveWatchUrl } from './broadcastUrl.js';
import { buildBroadcastWaveformFingerprint, cosineSimilarity } from './broadcastWaveformFingerprint.js';
import { countUniqueAvatarEntries } from './avatarEntryCounts.js';
import { buildCommentCountProvenance, formatCommentCountProvenanceLines, commentCountProvenanceToActionCards } from './commentCountProvenance.js';

// Captured from unmodified master 286b9b153. Synthetic inputs only; UI text is compared literally.
const before = {
  "urls": [
    {
      "input": "https://live.nicovideo.jp/watch/lv123?x=1#memo",
      "expected": true
    },
    {
      "input": "https://sp.live.nicovideo.jp/embed/lv123",
      "expected": true
    },
    {
      "input": "https://www.nicovideo.jp/watch/ch456",
      "expected": true
    },
    {
      "input": "https://www.nicovideo.jp/watch/sm9",
      "expected": false
    },
    {
      "input": "http://localhost:3456/watch/lv1",
      "expected": true
    },
    {
      "input": "http://localhost:3457/watch/lv1",
      "expected": false
    },
    {
      "input": "https://example.invalid/watch/lv1",
      "expected": false
    },
    {
      "input": "about:blank",
      "expected": false
    }
  ],
  "waves": [
    {
      "comments": [
        {
          "capturedAt": 1
        },
        {
          "capturedAt": 5
        }
      ],
      "options": {
        "dimensions": 4
      },
      "expected": {
        "vector": [
          1,
          0,
          0,
          1
        ],
        "totalCount": 2
      }
    },
    {
      "comments": [
        {
          "capturedAt": 1
        },
        {
          "capturedAt": 1
        }
      ],
      "expected": {
        "vector": [
          1,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0
        ],
        "totalCount": 2
      }
    },
    {
      "comments": [
        {
          "capturedAt": 1
        },
        {
          "capturedAt": 2
        }
      ],
      "options": {
        "dimensions": 2.9
      },
      "expected": {
        "vector": [
          1,
          1
        ],
        "totalCount": 2
      }
    },
    {
      "comments": [
        {
          "capturedAt": 1
        },
        {
          "capturedAt": 2
        },
        {
          "capturedAt": 8
        },
        {
          "capturedAt": 20
        }
      ],
      "options": {
        "dimensions": 8
      },
      "expected": {
        "vector": [
          1,
          0,
          0.5,
          0,
          0,
          0,
          0,
          0.5
        ],
        "totalCount": 4
      }
    }
  ],
  "cosines": [
    {
      "a": [
        1,
        2,
        3
      ],
      "b": [
        3,
        2,
        1
      ],
      "expected": 0.714
    },
    {
      "a": [
        1,
        0
      ],
      "b": [
        0,
        1
      ],
      "expected": 0
    },
    {
      "a": [
        1,
        2
      ],
      "b": [
        1,
        2
      ],
      "expected": 1
    },
    {
      "a": [
        -1,
        2
      ],
      "b": [
        3,
        -4
      ],
      "expected": -0.984
    },
    {
      "a": [
        0.1,
        0.2,
        0.3
      ],
      "b": [
        0.7,
        0.1,
        0.4
      ],
      "expected": 0.691
    },
    {
      "a": [
        0,
        0
      ],
      "b": [
        1,
        1
      ],
      "expected": null
    }
  ],
  "avatars": [
    {
      "input": [],
      "expected": 0
    },
    {
      "input": [
        {
          "avatarUrl": "https://example.invalid/a.png?1"
        },
        {
          "avatarUrl": "https://example.invalid/a.png?2"
        },
        {
          "avatarUrl": "https://example.invalid/b.png"
        }
      ],
      "expected": 2
    },
    {
      "input": [
        {},
        null,
        {
          "avatarUrl": "　"
        }
      ],
      "expected": 0
    }
  ],
  "provenance": [
    {
      "input": {
        "lv": "lv123",
        "recordedCount": 0,
        "officialCommentCount": 0,
        "officialCommentStatsAgeMs": 0,
        "lastIngestAgoMs": 0
      },
      "expected": {
        "lv": "lv123",
        "recorded": {
          "value": 0,
          "what": "この PC が保存した件数（即時・単調＝同一配信内で減らない・ギフト系は保存時に除外）",
          "source": "IndexedDB（自分の記録）"
        },
        "official": {
          "value": 0,
          "what": "ニコ生公式のコメント総数",
          "source": "NDGR 公式統計（遅延して届く）",
          "ageLabel": "0秒前"
        },
        "ratePct": null,
        "recordedExceedsOfficial": false,
        "verdict": "unknown",
        "verdictReason": "",
        "timeSeries": {
          "officialDelta": null,
          "recordedDelta": null,
          "windowMs": null
        }
      },
      "lines": [
        "### 数字の出どころ（何を数えているか）",
        "（各数字が「何を・どこから・いつ」数えているか＋正常/要確認の判定です）",
        "[lv123]",
        "- 記録 0 = この PC が保存した件数（即時・単調＝同一配信内で減らない・ギフト系は保存時に除外）｜出どころ: IndexedDB（自分の記録）",
        "- 本家コメ 0 = ニコ生公式のコメント総数（0秒前の値）｜出どころ: NDGR 公式統計（遅延して届く）"
      ],
      "cards": []
    },
    {
      "input": {
        "lv": "lv123",
        "recordedCount": 75,
        "officialCommentCount": 100,
        "officialCommentStatsAgeMs": 0,
        "lastIngestAgoMs": 0
      },
      "expected": {
        "lv": "lv123",
        "recorded": {
          "value": 75,
          "what": "この PC が保存した件数（即時・単調＝同一配信内で減らない・ギフト系は保存時に除外）",
          "source": "IndexedDB（自分の記録）"
        },
        "official": {
          "value": 100,
          "what": "ニコ生公式のコメント総数",
          "source": "NDGR 公式統計（遅延して届く）",
          "ageLabel": "0秒前"
        },
        "ratePct": 75,
        "recordedExceedsOfficial": false,
        "verdict": "ok",
        "verdictReason": "記録は本家コメ以下＝正常（記録は本家の一部）",
        "timeSeries": {
          "officialDelta": null,
          "recordedDelta": null,
          "windowMs": null
        }
      },
      "lines": [
        "### 数字の出どころ（何を数えているか）",
        "（各数字が「何を・どこから・いつ」数えているか＋正常/要確認の判定です）",
        "[lv123]",
        "- 記録 75 = この PC が保存した件数（即時・単調＝同一配信内で減らない・ギフト系は保存時に除外）｜出どころ: IndexedDB（自分の記録）",
        "- 本家コメ 100 = ニコ生公式のコメント総数（0秒前の値）｜出どころ: NDGR 公式統計（遅延して届く）",
        "- 一致度: 記録/本家 = 75%",
        "- 判定: 🟢 正常 — 記録は本家コメ以下＝正常（記録は本家の一部）"
      ],
      "cards": []
    },
    {
      "input": {
        "lv": "lv123",
        "recordedCount": 100,
        "officialCommentCount": 100,
        "officialCommentStatsAgeMs": 60000,
        "lastIngestAgoMs": 0
      },
      "expected": {
        "lv": "lv123",
        "recorded": {
          "value": 100,
          "what": "この PC が保存した件数（即時・単調＝同一配信内で減らない・ギフト系は保存時に除外）",
          "source": "IndexedDB（自分の記録）"
        },
        "official": {
          "value": 100,
          "what": "ニコ生公式のコメント総数",
          "source": "NDGR 公式統計（遅延して届く）",
          "ageLabel": "60秒前"
        },
        "ratePct": 100,
        "recordedExceedsOfficial": false,
        "verdict": "ok",
        "verdictReason": "記録は本家コメ以下＝正常（記録は本家の一部）",
        "timeSeries": {
          "officialDelta": null,
          "recordedDelta": null,
          "windowMs": null
        }
      },
      "lines": [
        "### 数字の出どころ（何を数えているか）",
        "（各数字が「何を・どこから・いつ」数えているか＋正常/要確認の判定です）",
        "[lv123]",
        "- 記録 100 = この PC が保存した件数（即時・単調＝同一配信内で減らない・ギフト系は保存時に除外）｜出どころ: IndexedDB（自分の記録）",
        "- 本家コメ 100 = ニコ生公式のコメント総数（60秒前の値）｜出どころ: NDGR 公式統計（遅延して届く）",
        "- 一致度: 記録/本家 = 100%",
        "- 判定: 🟢 正常 — 記録は本家コメ以下＝正常（記録は本家の一部）"
      ],
      "cards": []
    },
    {
      "input": {
        "lv": "lv123",
        "recordedCount": 101,
        "officialCommentCount": 100,
        "officialCommentStatsAgeMs": 60000,
        "lastIngestAgoMs": 0
      },
      "expected": {
        "lv": "lv123",
        "recorded": {
          "value": 101,
          "what": "この PC が保存した件数（即時・単調＝同一配信内で減らない・ギフト系は保存時に除外）",
          "source": "IndexedDB（自分の記録）"
        },
        "official": {
          "value": 100,
          "what": "ニコ生公式のコメント総数",
          "source": "NDGR 公式統計（遅延して届く）",
          "ageLabel": "60秒前"
        },
        "ratePct": 101,
        "recordedExceedsOfficial": true,
        "verdict": "check",
        "verdictReason": "本家コメが新鮮(60秒前)なのに記録が上回っています(101%)。遅延では説明しにくいので要確認です",
        "timeSeries": {
          "officialDelta": null,
          "recordedDelta": null,
          "windowMs": null
        }
      },
      "lines": [
        "### 数字の出どころ（何を数えているか）",
        "（各数字が「何を・どこから・いつ」数えているか＋正常/要確認の判定です）",
        "[lv123]",
        "- 記録 101 = この PC が保存した件数（即時・単調＝同一配信内で減らない・ギフト系は保存時に除外）｜出どころ: IndexedDB（自分の記録）",
        "- 本家コメ 100 = ニコ生公式のコメント総数（60秒前の値）｜出どころ: NDGR 公式統計（遅延して届く）",
        "- 一致度: 記録/本家 = 101%",
        "- 判定: 🟡 要確認 — 本家コメが新鮮(60秒前)なのに記録が上回っています(101%)。遅延では説明しにくいので要確認です"
      ],
      "cards": [
        {
          "id": "comment-count-check-lv123",
          "severity": "warn",
          "symptom": "記録と本家コメの食い違いが大きいです（lv123: 記録101 / 本家100＝101%）",
          "cause": "本家コメが新鮮(60秒前)なのに記録が上回っています(101%)。遅延では説明しにくいので要確認です",
          "action": "この状態速報を開発者(Claude)に共有してください。別配信の混入か二重計上かを実コードで切り分けます。",
          "fixableHere": "no"
        }
      ]
    },
    {
      "input": {
        "lv": "lv123",
        "recordedCount": 101,
        "officialCommentCount": 100,
        "officialCommentStatsAgeMs": 60001,
        "lastIngestAgoMs": 0
      },
      "expected": {
        "lv": "lv123",
        "recorded": {
          "value": 101,
          "what": "この PC が保存した件数（即時・単調＝同一配信内で減らない・ギフト系は保存時に除外）",
          "source": "IndexedDB（自分の記録）"
        },
        "official": {
          "value": 100,
          "what": "ニコ生公式のコメント総数",
          "source": "NDGR 公式統計（遅延して届く）",
          "ageLabel": "60秒前"
        },
        "ratePct": 101,
        "recordedExceedsOfficial": true,
        "verdict": "normal",
        "verdictReason": "記録が本家コメをやや上回るのは、記録が即時・単調／本家が遅延値のため＝正常範囲です",
        "timeSeries": {
          "officialDelta": null,
          "recordedDelta": null,
          "windowMs": null
        }
      },
      "lines": [
        "### 数字の出どころ（何を数えているか）",
        "（各数字が「何を・どこから・いつ」数えているか＋正常/要確認の判定です）",
        "[lv123]",
        "- 記録 101 = この PC が保存した件数（即時・単調＝同一配信内で減らない・ギフト系は保存時に除外）｜出どころ: IndexedDB（自分の記録）",
        "- 本家コメ 100 = ニコ生公式のコメント総数（60秒前の値）｜出どころ: NDGR 公式統計（遅延して届く）",
        "- 一致度: 記録/本家 = 101%",
        "- 判定: 🟢 正常 — 記録が本家コメをやや上回るのは、記録が即時・単調／本家が遅延値のため＝正常範囲です"
      ],
      "cards": []
    },
    {
      "input": {
        "lv": "lv123",
        "recordedCount": 131,
        "officialCommentCount": 100,
        "officialCommentStatsAgeMs": 120000,
        "lastIngestAgoMs": 0
      },
      "expected": {
        "lv": "lv123",
        "recorded": {
          "value": 131,
          "what": "この PC が保存した件数（即時・単調＝同一配信内で減らない・ギフト系は保存時に除外）",
          "source": "IndexedDB（自分の記録）"
        },
        "official": {
          "value": 100,
          "what": "ニコ生公式のコメント総数",
          "source": "NDGR 公式統計（遅延して届く）",
          "ageLabel": "2分前"
        },
        "ratePct": 131,
        "recordedExceedsOfficial": true,
        "verdict": "check",
        "verdictReason": "記録が本家コメを大きく上回っています(131%)。本家の遅延だけでは説明しにくく、別配信の混入か二重計上の疑いがあります",
        "timeSeries": {
          "officialDelta": null,
          "recordedDelta": null,
          "windowMs": null
        }
      },
      "lines": [
        "### 数字の出どころ（何を数えているか）",
        "（各数字が「何を・どこから・いつ」数えているか＋正常/要確認の判定です）",
        "[lv123]",
        "- 記録 131 = この PC が保存した件数（即時・単調＝同一配信内で減らない・ギフト系は保存時に除外）｜出どころ: IndexedDB（自分の記録）",
        "- 本家コメ 100 = ニコ生公式のコメント総数（2分前の値）｜出どころ: NDGR 公式統計（遅延して届く）",
        "- 一致度: 記録/本家 = 131%",
        "- 判定: 🟡 要確認 — 記録が本家コメを大きく上回っています(131%)。本家の遅延だけでは説明しにくく、別配信の混入か二重計上の疑いがあります"
      ],
      "cards": [
        {
          "id": "comment-count-check-lv123",
          "severity": "warn",
          "symptom": "記録と本家コメの食い違いが大きいです（lv123: 記録131 / 本家100＝131%）",
          "cause": "記録が本家コメを大きく上回っています(131%)。本家の遅延だけでは説明しにくく、別配信の混入か二重計上の疑いがあります",
          "action": "この状態速報を開発者(Claude)に共有してください。別配信の混入か二重計上かを実コードで切り分けます。",
          "fixableHere": "no"
        }
      ]
    },
    {
      "input": {
        "lv": "lv123",
        "recordedCount": 1200,
        "officialCommentCount": 1000,
        "officialCommentStatsAgeMs": 90000,
        "lastIngestAgoMs": 0
      },
      "expected": {
        "lv": "lv123",
        "recorded": {
          "value": 1200,
          "what": "この PC が保存した件数（即時・単調＝同一配信内で減らない・ギフト系は保存時に除外）",
          "source": "IndexedDB（自分の記録）"
        },
        "official": {
          "value": 1000,
          "what": "ニコ生公式のコメント総数",
          "source": "NDGR 公式統計（遅延して届く）",
          "ageLabel": "2分前"
        },
        "ratePct": 120,
        "recordedExceedsOfficial": true,
        "verdict": "normal",
        "verdictReason": "記録が本家コメをやや上回るのは、記録が即時・単調／本家が遅延値のため＝正常範囲です",
        "timeSeries": {
          "officialDelta": null,
          "recordedDelta": null,
          "windowMs": null
        }
      },
      "lines": [
        "### 数字の出どころ（何を数えているか）",
        "（各数字が「何を・どこから・いつ」数えているか＋正常/要確認の判定です）",
        "[lv123]",
        "- 記録 1,200 = この PC が保存した件数（即時・単調＝同一配信内で減らない・ギフト系は保存時に除外）｜出どころ: IndexedDB（自分の記録）",
        "- 本家コメ 1,000 = ニコ生公式のコメント総数（2分前の値）｜出どころ: NDGR 公式統計（遅延して届く）",
        "- 一致度: 記録/本家 = 120%",
        "- 判定: 🟢 正常 — 記録が本家コメをやや上回るのは、記録が即時・単調／本家が遅延値のため＝正常範囲です"
      ],
      "cards": []
    }
  ]
};

describe('通常入力の互換性（修正前の実測値・表示文と完全一致）', () => {
  it.each(before.urls)('公式URL判定: $input', ({ input, expected }) => expect(isNicoLiveWatchUrl(input)).toBe(expected));
  it.each(before.waves)('波形 (%#)', ({ comments, options, expected }) => expect(buildBroadcastWaveformFingerprint(comments, options)).toEqual(expected));
  it.each(before.cosines)('類似度の丸め (%#)', ({ a, b, expected }) => expect(cosineSimilarity(a, b)).toBe(expected));
  it.each(before.avatars)('アバター件数 (%#)', ({ input, expected }) => expect(countUniqueAvatarEntries(input)).toBe(expected));
  it.each(before.provenance)('件数・時刻・判定の文字列 (%#)', ({ input, expected, lines, cards }) => {
    expect(buildCommentCountProvenance(input)).toEqual(expected);
    expect(formatCommentCountProvenanceLines([input])).toEqual(lines);
    expect(commentCountProvenanceToActionCards([input])).toEqual(cards);
  });
});

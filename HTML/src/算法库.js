/* 自动生成，勿手改。来源：tools/生成算法库.js ← 快速训练/成绩/第*组·*.json */
var RX7_ALGO_LIBRARY = {
  "scenes": [
    {
      "name": "起点起步",
      "idx": 0,
      "speed": 0,
      "weight": 1
    },
    {
      "name": "idx160 高速",
      "idx": 160,
      "speed": 28,
      "weight": 0.8
    },
    {
      "name": "idx320 高速",
      "idx": 320,
      "speed": 28,
      "weight": 0.8
    },
    {
      "name": "idx480 高速",
      "idx": 480,
      "speed": 28,
      "weight": 1.1
    },
    {
      "name": "idx640 高速",
      "idx": 640,
      "speed": 28,
      "weight": 0.8
    },
    {
      "name": "idx720 高速",
      "idx": 720,
      "speed": 28,
      "weight": 1
    },
    {
      "name": "idx880 发卡",
      "idx": 880,
      "speed": 28,
      "weight": 1.5
    },
    {
      "name": "idx980 急弯",
      "idx": 980,
      "speed": 26,
      "weight": 1.5
    },
    {
      "name": "idx1100 高速",
      "idx": 1100,
      "speed": 30,
      "weight": 1
    },
    {
      "name": "idx1280 高速",
      "idx": 1280,
      "speed": 28,
      "weight": 1.3
    },
    {
      "name": "idx140 低速",
      "idx": 140,
      "speed": 12,
      "weight": 0.5
    }
  ],
  "algos": [
    {
      "name": "狂飙",
      "desc": "μ3+λ8 交叉重组 · 随机移民 · 暴走世代 · 概率接纳差解",
      "score": 5.4479,
      "worstLat": 4.75,
      "offSum": 0,
      "params": {
        "VMAX": 33.41243867040816,
        "BRK": 7.829244,
        "cornerScale": 0.73175,
        "scanPoints": 235,
        "scanDist": 200,
        "targetMin": 14.237577713220425,
        "thrHyst": 0,
        "brkHyst": 3.844281619878176,
        "lookBase": 7.336957229867623,
        "lookScale": 0.49878357362355646,
        "lookMin": 4,
        "lookMax": 13.502851,
        "turnLimit": 0.6252632848405317,
        "tanMix": 1,
        "sgNum": 18,
        "sgMin": 0.9,
        "sgMax": 1.3038558726841738,
        "kLatBase": 0.05541566832006962,
        "kLatScale": 0.005,
        "kLatMin": 0.073772,
        "kLatMax": 0.08,
        "yawGapThreshold": 0.5495127973934913,
        "yawGapGain": 4,
        "yawGapDamp": 0.26551,
        "slipSpeedGate": 7.629762595978957,
        "slipThreshold": 0.6785254140513625,
        "yawDampBase": 3.490270814959913,
        "slipDampThreshold": 0.1,
        "yawDampGain": 16.801919,
        "yawRateLimit": 1.079246875678332,
        "wSpeed": 0.55,
        "wLat": 1,
        "wOff": 3,
        "wSteer": 0.06
      },
      "scenes": [
        {
          "name": "起点起步",
          "idx": 0,
          "speed": 0,
          "weight": 1,
          "score": 0.478,
          "maxLat": 3.27,
          "offRatio": 0,
          "avgSpeed": 28.26
        },
        {
          "name": "idx160 高速",
          "idx": 160,
          "speed": 28,
          "weight": 0.8,
          "score": 0.458,
          "maxLat": 2.4,
          "offRatio": 0,
          "avgSpeed": 26.42
        },
        {
          "name": "idx320 高速",
          "idx": 320,
          "speed": 28,
          "weight": 0.8,
          "score": 0.602,
          "maxLat": 0.87,
          "offRatio": 0,
          "avgSpeed": 33.22
        },
        {
          "name": "idx480 高速",
          "idx": 480,
          "speed": 28,
          "weight": 1.1,
          "score": 0.459,
          "maxLat": 2.77,
          "offRatio": 0,
          "avgSpeed": 27.81
        },
        {
          "name": "idx640 高速",
          "idx": 640,
          "speed": 28,
          "weight": 0.8,
          "score": 0.415,
          "maxLat": 4.75,
          "offRatio": 0,
          "avgSpeed": 26.79
        },
        {
          "name": "idx720 高速",
          "idx": 720,
          "speed": 28,
          "weight": 1,
          "score": 0.57,
          "maxLat": 1.58,
          "offRatio": 0,
          "avgSpeed": 31.86
        },
        {
          "name": "idx880 发卡",
          "idx": 880,
          "speed": 28,
          "weight": 1.5,
          "score": 0.444,
          "maxLat": 4,
          "offRatio": 0,
          "avgSpeed": 27.02
        },
        {
          "name": "idx980 急弯",
          "idx": 980,
          "speed": 26,
          "weight": 1.5,
          "score": 0.376,
          "maxLat": 3.57,
          "offRatio": 0,
          "avgSpeed": 24.17
        },
        {
          "name": "idx1100 高速",
          "idx": 1100,
          "speed": 30,
          "weight": 1,
          "score": 0.599,
          "maxLat": 0.79,
          "offRatio": 0,
          "avgSpeed": 32.91
        },
        {
          "name": "idx1280 高速",
          "idx": 1280,
          "speed": 28,
          "weight": 1.3,
          "score": 0.515,
          "maxLat": 2.26,
          "offRatio": 0,
          "avgSpeed": 30.23
        },
        {
          "name": "idx140 低速",
          "idx": 140,
          "speed": 12,
          "weight": 0.5,
          "score": 0.433,
          "maxLat": 1.79,
          "offRatio": 0,
          "avgSpeed": 25.16
        }
      ],
      "robust": [
        {
          "dt": 0.00833,
          "offSum": 0,
          "worstLat": 4.72
        },
        {
          "dt": 0.01667,
          "offSum": 0,
          "worstLat": 4.75
        },
        {
          "dt": 0.03333,
          "offSum": 0,
          "worstLat": 4.74
        },
        {
          "dt": 0.05,
          "offSum": 0,
          "worstLat": 4.79
        }
      ]
    },
    {
      "name": "雷霆",
      "desc": "大步长激进探索，敢冲敢试",
      "score": 5.401,
      "worstLat": 6.21,
      "offSum": 0,
      "params": {
        "VMAX": 34.801573950304174,
        "BRK": 9,
        "cornerScale": 0.761962399292728,
        "scanPoints": 327,
        "scanDist": 295.5513495879595,
        "targetMin": 15.965632,
        "thrHyst": 0.137508,
        "brkHyst": 3.995058895661266,
        "lookBase": 7.404734,
        "lookScale": 0.518247,
        "lookMin": 7.992677393100115,
        "lookMax": 13.502851,
        "turnLimit": 0.7629981740626115,
        "tanMix": 1,
        "sgNum": 15.958862,
        "sgMin": 0.8952209706922809,
        "sgMax": 1.0209829605329073,
        "kLatBase": 0.040019,
        "kLatScale": 0.000546,
        "kLatMin": 0.070870914973933,
        "kLatMax": 0.12303584863734493,
        "yawGapThreshold": 0.541785817064049,
        "yawGapGain": 2.040841,
        "yawGapDamp": 0.6317000137252318,
        "slipSpeedGate": 4.87148054919366,
        "slipThreshold": 0.8078692627721287,
        "yawDampBase": 2.8992122078762086,
        "slipDampThreshold": 0.5477103410755414,
        "yawDampGain": 16.801919,
        "yawRateLimit": 1.3081,
        "wSpeed": 0.55,
        "wLat": 1,
        "wOff": 3,
        "wSteer": 0.06
      },
      "scenes": [
        {
          "name": "起点起步",
          "idx": 0,
          "speed": 0,
          "weight": 1,
          "score": 0.48,
          "maxLat": 4.58,
          "offRatio": 0,
          "avgSpeed": 28.87
        },
        {
          "name": "idx160 高速",
          "idx": 160,
          "speed": 28,
          "weight": 0.8,
          "score": 0.47,
          "maxLat": 2.72,
          "offRatio": 0,
          "avgSpeed": 27.35
        },
        {
          "name": "idx320 高速",
          "idx": 320,
          "speed": 28,
          "weight": 0.8,
          "score": 0.624,
          "maxLat": 0.83,
          "offRatio": 0,
          "avgSpeed": 34.38
        },
        {
          "name": "idx480 高速",
          "idx": 480,
          "speed": 28,
          "weight": 1.1,
          "score": 0.456,
          "maxLat": 3.29,
          "offRatio": 0,
          "avgSpeed": 28.83
        },
        {
          "name": "idx640 高速",
          "idx": 640,
          "speed": 28,
          "weight": 0.8,
          "score": 0.337,
          "maxLat": 6.21,
          "offRatio": 0,
          "avgSpeed": 27.48
        },
        {
          "name": "idx720 高速",
          "idx": 720,
          "speed": 28,
          "weight": 1,
          "score": 0.586,
          "maxLat": 1.68,
          "offRatio": 0,
          "avgSpeed": 32.73
        },
        {
          "name": "idx880 发卡",
          "idx": 880,
          "speed": 28,
          "weight": 1.5,
          "score": 0.457,
          "maxLat": 4.18,
          "offRatio": 0,
          "avgSpeed": 27.92
        },
        {
          "name": "idx980 急弯",
          "idx": 980,
          "speed": 26,
          "weight": 1.5,
          "score": 0.348,
          "maxLat": 4.79,
          "offRatio": 0,
          "avgSpeed": 24.92
        },
        {
          "name": "idx1100 高速",
          "idx": 1100,
          "speed": 30,
          "weight": 1,
          "score": 0.622,
          "maxLat": 0.76,
          "offRatio": 0,
          "avgSpeed": 34.1
        },
        {
          "name": "idx1280 高速",
          "idx": 1280,
          "speed": 28,
          "weight": 1.3,
          "score": 0.492,
          "maxLat": 3.51,
          "offRatio": 0,
          "avgSpeed": 31.07
        },
        {
          "name": "idx140 低速",
          "idx": 140,
          "speed": 12,
          "weight": 0.5,
          "score": 0.439,
          "maxLat": 2.25,
          "offRatio": 0,
          "avgSpeed": 25.93
        }
      ],
      "robust": [
        {
          "dt": 0.00833,
          "offSum": 0.015,
          "worstLat": 6.85
        },
        {
          "dt": 0.01667,
          "offSum": 0,
          "worstLat": 6.21
        },
        {
          "dt": 0.03333,
          "offSum": 0.093,
          "worstLat": 14.43
        },
        {
          "dt": 0.05,
          "offSum": 0,
          "worstLat": 5.89
        }
      ]
    },
    {
      "name": "磐石",
      "desc": "偏向稳健，早刹车强回中",
      "score": 5.4007,
      "worstLat": 4.84,
      "offSum": 0,
      "params": {
        "VMAX": 35.34837745639519,
        "BRK": 8.612168400000002,
        "cornerScale": 0.73175,
        "scanPoints": 267,
        "scanDist": 489.900185,
        "targetMin": 15.965632,
        "thrHyst": 0.05900675252661888,
        "brkHyst": 2.169236,
        "lookBase": 7.404734,
        "lookScale": 0.4375272812404253,
        "lookMin": 6.045318922006487,
        "lookMax": 13.502851,
        "turnLimit": 0.79566,
        "tanMix": 1,
        "sgNum": 18,
        "sgMin": 0.9,
        "sgMax": 1.17506935500545,
        "kLatBase": 0.05002375,
        "kLatScale": 0.000546,
        "kLatMin": 0.07897909729417127,
        "kLatMax": 0.16436409980508554,
        "yawGapThreshold": 0.5645283784219658,
        "yawGapGain": 2.2486077327254437,
        "yawGapDamp": 0.26551,
        "slipSpeedGate": 8.025743,
        "slipThreshold": 0.4863116761877192,
        "yawDampBase": 3.9275762896839312,
        "slipDampThreshold": 0.43972177683687336,
        "yawDampGain": 16.801919,
        "yawRateLimit": 0.9962901450664647,
        "wSpeed": 0.55,
        "wLat": 1,
        "wOff": 3,
        "wSteer": 0.06
      },
      "scenes": [
        {
          "name": "起点起步",
          "idx": 0,
          "speed": 0,
          "weight": 1,
          "score": 0.466,
          "maxLat": 3.61,
          "offRatio": 0,
          "avgSpeed": 27.89
        },
        {
          "name": "idx160 高速",
          "idx": 160,
          "speed": 28,
          "weight": 0.8,
          "score": 0.436,
          "maxLat": 2.55,
          "offRatio": 0,
          "avgSpeed": 25.29
        },
        {
          "name": "idx320 高速",
          "idx": 320,
          "speed": 28,
          "weight": 0.8,
          "score": 0.622,
          "maxLat": 1.17,
          "offRatio": 0,
          "avgSpeed": 34.6
        },
        {
          "name": "idx480 高速",
          "idx": 480,
          "speed": 28,
          "weight": 1.1,
          "score": 0.435,
          "maxLat": 3.05,
          "offRatio": 0,
          "avgSpeed": 27.02
        },
        {
          "name": "idx640 高速",
          "idx": 640,
          "speed": 28,
          "weight": 0.8,
          "score": 0.414,
          "maxLat": 4.84,
          "offRatio": 0,
          "avgSpeed": 26.74
        },
        {
          "name": "idx720 高速",
          "idx": 720,
          "speed": 28,
          "weight": 1,
          "score": 0.572,
          "maxLat": 1.36,
          "offRatio": 0,
          "avgSpeed": 31.94
        },
        {
          "name": "idx880 发卡",
          "idx": 880,
          "speed": 28,
          "weight": 1.5,
          "score": 0.442,
          "maxLat": 4.06,
          "offRatio": 0,
          "avgSpeed": 26.92
        },
        {
          "name": "idx980 急弯",
          "idx": 980,
          "speed": 26,
          "weight": 1.5,
          "score": 0.362,
          "maxLat": 3.82,
          "offRatio": 0,
          "avgSpeed": 23.56
        },
        {
          "name": "idx1100 高速",
          "idx": 1100,
          "speed": 30,
          "weight": 1,
          "score": 0.619,
          "maxLat": 0.77,
          "offRatio": 0,
          "avgSpeed": 33.96
        },
        {
          "name": "idx1280 高速",
          "idx": 1280,
          "speed": 28,
          "weight": 1.3,
          "score": 0.517,
          "maxLat": 2.07,
          "offRatio": 0,
          "avgSpeed": 29.73
        },
        {
          "name": "idx140 低速",
          "idx": 140,
          "speed": 12,
          "weight": 0.5,
          "score": 0.419,
          "maxLat": 1.95,
          "offRatio": 0,
          "avgSpeed": 24.54
        }
      ],
      "robust": [
        {
          "dt": 0.00833,
          "offSum": 0,
          "worstLat": 4.8
        },
        {
          "dt": 0.01667,
          "offSum": 0,
          "worstLat": 4.84
        },
        {
          "dt": 0.03333,
          "offSum": 0,
          "worstLat": 4.84
        },
        {
          "dt": 0.05,
          "offSum": 0,
          "worstLat": 5.03
        }
      ]
    },
    {
      "name": "玄武",
      "desc": "每 8 代从历史最优重启，专治局部最优",
      "score": 5.3714,
      "worstLat": 4.92,
      "offSum": 0,
      "params": {
        "VMAX": 34.70676990887693,
        "BRK": 7.829244,
        "cornerScale": 0.73175,
        "scanPoints": 235,
        "scanDist": 602.775932821113,
        "targetMin": 15.297691332351746,
        "thrHyst": 0,
        "brkHyst": 2.169236,
        "lookBase": 6.254236454517337,
        "lookScale": 0.518247,
        "lookMin": 12.324770597125545,
        "lookMax": 13.502851,
        "turnLimit": 0.79566,
        "tanMix": 1,
        "sgNum": 17.37055567413697,
        "sgMin": 0.8565535863429887,
        "sgMax": 1.158925,
        "kLatBase": 0.040019,
        "kLatScale": 0.000546,
        "kLatMin": 0.08037334450638033,
        "kLatMax": 0.143656,
        "yawGapThreshold": 0.604216,
        "yawGapGain": 2.040841,
        "yawGapDamp": 0.26551,
        "slipSpeedGate": 7.242592153613716,
        "slipThreshold": 0.5107580146066254,
        "yawDampBase": 4.255044936226117,
        "slipDampThreshold": 0.345429,
        "yawDampGain": 18.027756366478283,
        "yawRateLimit": 1.3081,
        "wSpeed": 0.55,
        "wLat": 1,
        "wOff": 3,
        "wSteer": 0.06
      },
      "scenes": [
        {
          "name": "起点起步",
          "idx": 0,
          "speed": 0,
          "weight": 1,
          "score": 0.46,
          "maxLat": 4.06,
          "offRatio": 0,
          "avgSpeed": 27.84
        },
        {
          "name": "idx160 高速",
          "idx": 160,
          "speed": 28,
          "weight": 0.8,
          "score": 0.435,
          "maxLat": 2.57,
          "offRatio": 0,
          "avgSpeed": 25.32
        },
        {
          "name": "idx320 高速",
          "idx": 320,
          "speed": 28,
          "weight": 0.8,
          "score": 0.613,
          "maxLat": 1.25,
          "offRatio": 0,
          "avgSpeed": 34.16
        },
        {
          "name": "idx480 高速",
          "idx": 480,
          "speed": 28,
          "weight": 1.1,
          "score": 0.437,
          "maxLat": 2.69,
          "offRatio": 0,
          "avgSpeed": 26.96
        },
        {
          "name": "idx640 高速",
          "idx": 640,
          "speed": 28,
          "weight": 0.8,
          "score": 0.418,
          "maxLat": 4.92,
          "offRatio": 0,
          "avgSpeed": 26.58
        },
        {
          "name": "idx720 高速",
          "idx": 720,
          "speed": 28,
          "weight": 1,
          "score": 0.569,
          "maxLat": 1.47,
          "offRatio": 0,
          "avgSpeed": 31.79
        },
        {
          "name": "idx880 发卡",
          "idx": 880,
          "speed": 28,
          "weight": 1.5,
          "score": 0.436,
          "maxLat": 4.05,
          "offRatio": 0,
          "avgSpeed": 26.81
        },
        {
          "name": "idx980 急弯",
          "idx": 980,
          "speed": 26,
          "weight": 1.5,
          "score": 0.366,
          "maxLat": 3.69,
          "offRatio": 0,
          "avgSpeed": 23.45
        },
        {
          "name": "idx1100 高速",
          "idx": 1100,
          "speed": 30,
          "weight": 1,
          "score": 0.611,
          "maxLat": 0.84,
          "offRatio": 0,
          "avgSpeed": 33.55
        },
        {
          "name": "idx1280 高速",
          "idx": 1280,
          "speed": 28,
          "weight": 1.3,
          "score": 0.513,
          "maxLat": 2.15,
          "offRatio": 0,
          "avgSpeed": 29.72
        },
        {
          "name": "idx140 低速",
          "idx": 140,
          "speed": 12,
          "weight": 0.5,
          "score": 0.416,
          "maxLat": 2.05,
          "offRatio": 0,
          "avgSpeed": 24.56
        }
      ],
      "robust": [
        {
          "dt": 0.00833,
          "offSum": 0,
          "worstLat": 4.88
        },
        {
          "dt": 0.01667,
          "offSum": 0,
          "worstLat": 4.92
        },
        {
          "dt": 0.03333,
          "offSum": 0,
          "worstLat": 4.99
        },
        {
          "dt": 0.05,
          "offSum": 0,
          "worstLat": 5.05
        }
      ]
    },
    {
      "name": "流星",
      "desc": "先广撒网再收敛，σ 逐代退火",
      "score": 5.3303,
      "worstLat": 4.92,
      "offSum": 0,
      "params": {
        "VMAX": 33.896696840429904,
        "BRK": 7.829244,
        "cornerScale": 0.7342419580056128,
        "scanPoints": 235,
        "scanDist": 481.7974711172169,
        "targetMin": 15.965632,
        "thrHyst": 0.09696745845083538,
        "brkHyst": 2.169236,
        "lookBase": 7.404734,
        "lookScale": 0.518247,
        "lookMin": 7.216765,
        "lookMax": 13.129940501974426,
        "turnLimit": 0.7637785576473152,
        "tanMix": 1,
        "sgNum": 16.953692829117312,
        "sgMin": 0.8297239741861321,
        "sgMax": 1.3395617049983122,
        "kLatBase": 0.02,
        "kLatScale": 0.000546,
        "kLatMin": 0.073772,
        "kLatMax": 0.14691824675352813,
        "yawGapThreshold": 0.604216,
        "yawGapGain": 1.5783033805887046,
        "yawGapDamp": 0.26551,
        "slipSpeedGate": 6.795609531085876,
        "slipThreshold": 0.566333,
        "yawDampBase": 3.6572662107505236,
        "slipDampThreshold": 0.345429,
        "yawDampGain": 16.66432584244743,
        "yawRateLimit": 1.0156239603954198,
        "wSpeed": 0.55,
        "wLat": 1,
        "wOff": 3,
        "wSteer": 0.06
      },
      "scenes": [
        {
          "name": "起点起步",
          "idx": 0,
          "speed": 0,
          "weight": 1,
          "score": 0.451,
          "maxLat": 3.8,
          "offRatio": 0,
          "avgSpeed": 27.72
        },
        {
          "name": "idx160 高速",
          "idx": 160,
          "speed": 28,
          "weight": 0.8,
          "score": 0.436,
          "maxLat": 2.64,
          "offRatio": 0,
          "avgSpeed": 25.38
        },
        {
          "name": "idx320 高速",
          "idx": 320,
          "speed": 28,
          "weight": 0.8,
          "score": 0.604,
          "maxLat": 1.04,
          "offRatio": 0,
          "avgSpeed": 33.48
        },
        {
          "name": "idx480 高速",
          "idx": 480,
          "speed": 28,
          "weight": 1.1,
          "score": 0.432,
          "maxLat": 2.96,
          "offRatio": 0,
          "avgSpeed": 26.82
        },
        {
          "name": "idx640 高速",
          "idx": 640,
          "speed": 28,
          "weight": 0.8,
          "score": 0.417,
          "maxLat": 4.92,
          "offRatio": 0,
          "avgSpeed": 26.52
        },
        {
          "name": "idx720 高速",
          "idx": 720,
          "speed": 28,
          "weight": 1,
          "score": 0.567,
          "maxLat": 1.33,
          "offRatio": 0,
          "avgSpeed": 31.52
        },
        {
          "name": "idx880 发卡",
          "idx": 880,
          "speed": 28,
          "weight": 1.5,
          "score": 0.436,
          "maxLat": 4.07,
          "offRatio": 0,
          "avgSpeed": 26.71
        },
        {
          "name": "idx980 急弯",
          "idx": 980,
          "speed": 26,
          "weight": 1.5,
          "score": 0.364,
          "maxLat": 3.7,
          "offRatio": 0,
          "avgSpeed": 23.61
        },
        {
          "name": "idx1100 高速",
          "idx": 1100,
          "speed": 30,
          "weight": 1,
          "score": 0.6,
          "maxLat": 0.84,
          "offRatio": 0,
          "avgSpeed": 32.97
        },
        {
          "name": "idx1280 高速",
          "idx": 1280,
          "speed": 28,
          "weight": 1.3,
          "score": 0.51,
          "maxLat": 2.28,
          "offRatio": 0,
          "avgSpeed": 29.7
        },
        {
          "name": "idx140 低速",
          "idx": 140,
          "speed": 12,
          "weight": 0.5,
          "score": 0.417,
          "maxLat": 2.03,
          "offRatio": 0,
          "avgSpeed": 24.59
        }
      ],
      "robust": [
        {
          "dt": 0.00833,
          "offSum": 0,
          "worstLat": 4.91
        },
        {
          "dt": 0.01667,
          "offSum": 0,
          "worstLat": 4.92
        },
        {
          "dt": 0.03333,
          "offSum": 0,
          "worstLat": 4.91
        },
        {
          "dt": 0.05,
          "offSum": 0,
          "worstLat": 5.06
        }
      ]
    },
    {
      "name": "疾风",
      "desc": "小步长精细打磨，稳中求快",
      "score": 5.1491,
      "worstLat": 5.5,
      "offSum": 0,
      "params": {
        "VMAX": 32.22312505279585,
        "BRK": 7.829244,
        "cornerScale": 0.73175,
        "scanPoints": 261,
        "scanDist": 489.900185,
        "targetMin": 15.965632,
        "thrHyst": 0.137508,
        "brkHyst": 2.169236,
        "lookBase": 7.404734,
        "lookScale": 0.518247,
        "lookMin": 7.216765,
        "lookMax": 13.502851,
        "turnLimit": 0.79566,
        "tanMix": 1,
        "sgNum": 15.958862,
        "sgMin": 0.793557,
        "sgMax": 1.3373203971606633,
        "kLatBase": 0.040019,
        "kLatScale": 0.000546,
        "kLatMin": 0.073772,
        "kLatMax": 0.14166108970467872,
        "yawGapThreshold": 0.604216,
        "yawGapGain": 1.9705162617920506,
        "yawGapDamp": 0.1600818212934157,
        "slipSpeedGate": 8.025743,
        "slipThreshold": 0.521936676670933,
        "yawDampBase": 2.604521,
        "slipDampThreshold": 0.345429,
        "yawDampGain": 16.801919,
        "yawRateLimit": 1.3081,
        "wSpeed": 0.55,
        "wLat": 1,
        "wOff": 3,
        "wSteer": 0.06
      },
      "scenes": [
        {
          "name": "起点起步",
          "idx": 0,
          "speed": 0,
          "weight": 1,
          "score": 0.426,
          "maxLat": 5.5,
          "offRatio": 0,
          "avgSpeed": 27.05
        },
        {
          "name": "idx160 高速",
          "idx": 160,
          "speed": 28,
          "weight": 0.8,
          "score": 0.431,
          "maxLat": 2.62,
          "offRatio": 0,
          "avgSpeed": 25.17
        },
        {
          "name": "idx320 高速",
          "idx": 320,
          "speed": 28,
          "weight": 0.8,
          "score": 0.579,
          "maxLat": 0.88,
          "offRatio": 0,
          "avgSpeed": 31.97
        },
        {
          "name": "idx480 高速",
          "idx": 480,
          "speed": 28,
          "weight": 1.1,
          "score": 0.409,
          "maxLat": 3.55,
          "offRatio": 0,
          "avgSpeed": 26.26
        },
        {
          "name": "idx640 高速",
          "idx": 640,
          "speed": 28,
          "weight": 0.8,
          "score": 0.416,
          "maxLat": 4.15,
          "offRatio": 0,
          "avgSpeed": 26.12
        },
        {
          "name": "idx720 高速",
          "idx": 720,
          "speed": 28,
          "weight": 1,
          "score": 0.559,
          "maxLat": 0.95,
          "offRatio": 0,
          "avgSpeed": 30.83
        },
        {
          "name": "idx880 发卡",
          "idx": 880,
          "speed": 28,
          "weight": 1.5,
          "score": 0.422,
          "maxLat": 3.93,
          "offRatio": 0,
          "avgSpeed": 26.25
        },
        {
          "name": "idx980 急弯",
          "idx": 980,
          "speed": 26,
          "weight": 1.5,
          "score": 0.353,
          "maxLat": 3.69,
          "offRatio": 0,
          "avgSpeed": 23.44
        },
        {
          "name": "idx1100 高速",
          "idx": 1100,
          "speed": 30,
          "weight": 1,
          "score": 0.574,
          "maxLat": 0.87,
          "offRatio": 0,
          "avgSpeed": 31.61
        },
        {
          "name": "idx1280 高速",
          "idx": 1280,
          "speed": 28,
          "weight": 1.3,
          "score": 0.483,
          "maxLat": 2.84,
          "offRatio": 0,
          "avgSpeed": 29.12
        },
        {
          "name": "idx140 低速",
          "idx": 140,
          "speed": 12,
          "weight": 0.5,
          "score": 0.418,
          "maxLat": 2.04,
          "offRatio": 0,
          "avgSpeed": 24.49
        }
      ],
      "robust": [
        {
          "dt": 0.00833,
          "offSum": 0.296,
          "worstLat": 31.71
        },
        {
          "dt": 0.01667,
          "offSum": 0,
          "worstLat": 5.5
        },
        {
          "dt": 0.03333,
          "offSum": 0.031,
          "worstLat": 9.82
        },
        {
          "dt": 0.05,
          "offSum": 0.033,
          "worstLat": 10.23
        }
      ]
    },
    {
      "name": "烈焰",
      "desc": "偏向高速，抬高极速与弯速",
      "score": 4.9793,
      "worstLat": 6.58,
      "offSum": 0,
      "params": {
        "VMAX": 34.3948024,
        "BRK": 7.3601724966001445,
        "cornerScale": 0.79029,
        "scanPoints": 235,
        "scanDist": 446.904457282304,
        "targetMin": 16,
        "thrHyst": 0.137508,
        "brkHyst": 2.169236,
        "lookBase": 7.404734,
        "lookScale": 0.518247,
        "lookMin": 7.216765,
        "lookMax": 13.502851,
        "turnLimit": 0.79566,
        "tanMix": 1,
        "sgNum": 15.958862,
        "sgMin": 0.793557,
        "sgMax": 1.158925,
        "kLatBase": 0.07082748789178915,
        "kLatScale": 0.0002,
        "kLatMin": 0.08332317189570418,
        "kLatMax": 0.14018584219253843,
        "yawGapThreshold": 0.604216,
        "yawGapGain": 2.066229139996231,
        "yawGapDamp": 0.1,
        "slipSpeedGate": 8.025743,
        "slipThreshold": 0.566333,
        "yawDampBase": 2.604521,
        "slipDampThreshold": 0.345429,
        "yawDampGain": 16.801919,
        "yawRateLimit": 1.4886611193565322,
        "wSpeed": 0.55,
        "wLat": 1,
        "wOff": 3,
        "wSteer": 0.06
      },
      "scenes": [
        {
          "name": "起点起步",
          "idx": 0,
          "speed": 0,
          "weight": 1,
          "score": 0.46,
          "maxLat": 5.03,
          "offRatio": 0,
          "avgSpeed": 28.63
        },
        {
          "name": "idx160 高速",
          "idx": 160,
          "speed": 28,
          "weight": 0.8,
          "score": 0.444,
          "maxLat": 3.04,
          "offRatio": 0,
          "avgSpeed": 27.01
        },
        {
          "name": "idx320 高速",
          "idx": 320,
          "speed": 28,
          "weight": 0.8,
          "score": 0.61,
          "maxLat": 1.27,
          "offRatio": 0,
          "avgSpeed": 33.99
        },
        {
          "name": "idx480 高速",
          "idx": 480,
          "speed": 28,
          "weight": 1.1,
          "score": 0.416,
          "maxLat": 3.81,
          "offRatio": 0,
          "avgSpeed": 28.25
        },
        {
          "name": "idx640 高速",
          "idx": 640,
          "speed": 28,
          "weight": 0.8,
          "score": 0.288,
          "maxLat": 6.36,
          "offRatio": 0,
          "avgSpeed": 27.03
        },
        {
          "name": "idx720 高速",
          "idx": 720,
          "speed": 28,
          "weight": 1,
          "score": 0.589,
          "maxLat": 1.08,
          "offRatio": 0,
          "avgSpeed": 32.45
        },
        {
          "name": "idx880 发卡",
          "idx": 880,
          "speed": 28,
          "weight": 1.5,
          "score": 0.408,
          "maxLat": 4.09,
          "offRatio": 0,
          "avgSpeed": 27.45
        },
        {
          "name": "idx980 急弯",
          "idx": 980,
          "speed": 26,
          "weight": 1.5,
          "score": 0.373,
          "maxLat": 4.88,
          "offRatio": 0,
          "avgSpeed": 24.34
        },
        {
          "name": "idx1100 高速",
          "idx": 1100,
          "speed": 30,
          "weight": 1,
          "score": 0.609,
          "maxLat": 1.11,
          "offRatio": 0,
          "avgSpeed": 33.71
        },
        {
          "name": "idx1280 高速",
          "idx": 1280,
          "speed": 28,
          "weight": 1.3,
          "score": 0.317,
          "maxLat": 6.58,
          "offRatio": 0,
          "avgSpeed": 30.6
        },
        {
          "name": "idx140 低速",
          "idx": 140,
          "speed": 12,
          "weight": 0.5,
          "score": 0.413,
          "maxLat": 3.73,
          "offRatio": 0,
          "avgSpeed": 25.91
        }
      ],
      "robust": [
        {
          "dt": 0.00833,
          "offSum": 0.3,
          "worstLat": 35.04
        },
        {
          "dt": 0.01667,
          "offSum": 0,
          "worstLat": 6.58
        },
        {
          "dt": 0.03333,
          "offSum": 0.312,
          "worstLat": 35.15
        },
        {
          "dt": 0.05,
          "offSum": 0.125,
          "worstLat": 7.71
        }
      ]
    }
  ]
};

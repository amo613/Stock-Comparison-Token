/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/perp.json`.
 */
export type Perp = {
  "address": "AnAtru5XHKkauLQj2zgFxX9X26UK8wgFtj3eX1g7DQR1",
  "metadata": {
    "name": "perp",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "fairwert perp — peer-to-pool perpetuals on tokenized equities, cash-settled in USDC"
  },
  "instructions": [
    {
      "name": "acceptAdmin",
      "discriminator": [
        112,
        42,
        45,
        90,
        116,
        181,
        13,
        170
      ],
      "accounts": [
        {
          "name": "pendingAdmin",
          "signer": true
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "addCollateral",
      "discriminator": [
        127,
        82,
        121,
        42,
        161,
        176,
        249,
        206
      ],
      "accounts": [
        {
          "name": "trader",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "lpVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "position",
          "writable": true
        },
        {
          "name": "traderUsdc",
          "writable": true
        },
        {
          "name": "collateralVault",
          "writable": true
        },
        {
          "name": "liquidityVault",
          "writable": true
        },
        {
          "name": "feeVault",
          "writable": true
        },
        {
          "name": "insuranceVault",
          "writable": true
        },
        {
          "name": "treasuryUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "claimLpFees",
      "discriminator": [
        72,
        86,
        212,
        142,
        60,
        38,
        74,
        75
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "lpPosition"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "lpVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "lpPosition",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112,
                  95,
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "owner"
              }
            ]
          }
        },
        {
          "name": "feeVault",
          "writable": true
        },
        {
          "name": "ownerUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "closePosition",
      "discriminator": [
        123,
        134,
        81,
        0,
        49,
        68,
        98,
        98
      ],
      "accounts": [
        {
          "name": "trader",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "lpVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "position",
          "writable": true
        },
        {
          "name": "traderUsdc",
          "writable": true
        },
        {
          "name": "collateralVault",
          "writable": true
        },
        {
          "name": "liquidityVault",
          "writable": true
        },
        {
          "name": "feeVault",
          "writable": true
        },
        {
          "name": "insuranceVault",
          "writable": true
        },
        {
          "name": "treasuryUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "sizeToClose",
          "type": "u64"
        },
        {
          "name": "priceLimit",
          "type": "u64"
        }
      ]
    },
    {
      "name": "createMarket",
      "discriminator": [
        103,
        226,
        97,
        235,
        200,
        188,
        251,
        254
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "arg",
                "path": "marketId"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "marketId",
          "type": "u16"
        },
        {
          "name": "symbol",
          "type": {
            "array": [
              "u8",
              12
            ]
          }
        },
        {
          "name": "marketType",
          "type": "u8"
        },
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "marketParams"
            }
          }
        }
      ]
    },
    {
      "name": "depositLp",
      "discriminator": [
        83,
        107,
        16,
        26,
        26,
        20,
        130,
        56
      ],
      "accounts": [
        {
          "name": "depositor",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "lpVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "lpPosition",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112,
                  95,
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "depositor"
              }
            ]
          }
        },
        {
          "name": "liquidityVault",
          "writable": true
        },
        {
          "name": "feeVault",
          "writable": true
        },
        {
          "name": "depositorUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        },
        {
          "name": "minSharesOut",
          "type": "u64"
        }
      ]
    },
    {
      "name": "forceSettlePosition",
      "discriminator": [
        186,
        54,
        180,
        26,
        133,
        30,
        216,
        167
      ],
      "accounts": [
        {
          "name": "keeper",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "lpVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "position",
          "writable": true
        },
        {
          "name": "positionOwner",
          "writable": true
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "ownerUsdc",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "positionOwner"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "usdcMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "collateralVault",
          "writable": true
        },
        {
          "name": "liquidityVault",
          "writable": true
        },
        {
          "name": "insuranceVault",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "initConfig",
      "discriminator": [
        23,
        235,
        115,
        232,
        168,
        96,
        1,
        231
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "treasuryUsdc"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "protocolFeeShareBps",
          "type": "u16"
        },
        {
          "name": "insuranceFeeShareBps",
          "type": "u16"
        }
      ]
    },
    {
      "name": "initLpVault",
      "discriminator": [
        40,
        247,
        24,
        8,
        152,
        98,
        18,
        220
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "lpVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "liquidityVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116,
                  95,
                  108,
                  105,
                  113,
                  117,
                  105,
                  100,
                  105,
                  116,
                  121
                ]
              }
            ]
          }
        },
        {
          "name": "collateralVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116,
                  95,
                  99,
                  111,
                  108,
                  108,
                  97,
                  116,
                  101,
                  114,
                  97,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "insuranceVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116,
                  95,
                  105,
                  110,
                  115,
                  117,
                  114,
                  97,
                  110,
                  99,
                  101
                ]
              }
            ]
          }
        },
        {
          "name": "feeVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116,
                  95,
                  102,
                  101,
                  101,
                  115
                ]
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "lpVaultParams"
            }
          }
        }
      ]
    },
    {
      "name": "initiateSettlement",
      "docs": [
        "Markt zum Settlement-Preis einfrieren (Kapitel 1 §6.4) — danach nur noch force_settle_position."
      ],
      "discriminator": [
        21,
        206,
        83,
        9,
        54,
        135,
        177,
        194
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "settlementPrice",
          "type": "u64"
        }
      ]
    },
    {
      "name": "liquidate",
      "discriminator": [
        223,
        179,
        226,
        125,
        48,
        46,
        39,
        74
      ],
      "accounts": [
        {
          "name": "liquidator",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "lpVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "position",
          "writable": true
        },
        {
          "name": "positionOwner",
          "writable": true
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "ownerUsdc",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "positionOwner"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "usdcMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "liquidatorUsdc",
          "writable": true
        },
        {
          "name": "collateralVault",
          "writable": true
        },
        {
          "name": "liquidityVault",
          "writable": true
        },
        {
          "name": "feeVault",
          "writable": true
        },
        {
          "name": "insuranceVault",
          "writable": true
        },
        {
          "name": "treasuryUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "openPosition",
      "discriminator": [
        135,
        128,
        47,
        77,
        15,
        152,
        240,
        49
      ],
      "accounts": [
        {
          "name": "trader",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "lpVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "position",
          "writable": true
        },
        {
          "name": "traderUsdc",
          "writable": true
        },
        {
          "name": "collateralVault",
          "writable": true
        },
        {
          "name": "liquidityVault",
          "writable": true
        },
        {
          "name": "feeVault",
          "writable": true
        },
        {
          "name": "insuranceVault",
          "writable": true
        },
        {
          "name": "treasuryUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "side",
          "type": "u8"
        },
        {
          "name": "sizeUnits",
          "type": "u64"
        },
        {
          "name": "collateralUsdc",
          "type": "u64"
        },
        {
          "name": "priceLimit",
          "type": "u64"
        }
      ]
    },
    {
      "name": "publishIndex",
      "discriminator": [
        6,
        210,
        95,
        255,
        9,
        234,
        255,
        19
      ],
      "accounts": [
        {
          "name": "oracleAuthority",
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "lpVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "updates",
          "type": {
            "vec": {
              "defined": {
                "name": "indexUpdate"
              }
            }
          }
        }
      ]
    },
    {
      "name": "removeCollateral",
      "discriminator": [
        86,
        222,
        130,
        86,
        92,
        20,
        72,
        65
      ],
      "accounts": [
        {
          "name": "trader",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "lpVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "position",
          "writable": true
        },
        {
          "name": "traderUsdc",
          "writable": true
        },
        {
          "name": "collateralVault",
          "writable": true
        },
        {
          "name": "liquidityVault",
          "writable": true
        },
        {
          "name": "feeVault",
          "writable": true
        },
        {
          "name": "insuranceVault",
          "writable": true
        },
        {
          "name": "treasuryUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "setLeverageOverride",
      "docs": [
        "Kapitel 3 Regel 9: Earnings-Override (Initial Margin für Opens anheben, befristet; 0/0 = aufheben)."
      ],
      "discriminator": [
        47,
        235,
        42,
        52,
        20,
        199,
        115,
        110
      ],
      "accounts": [
        {
          "name": "oracleAuthority",
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "initialMarginBps",
          "type": "u16"
        },
        {
          "name": "untilTs",
          "type": "i64"
        }
      ]
    },
    {
      "name": "setMarketStatus",
      "discriminator": [
        101,
        175,
        83,
        107,
        200,
        141,
        155,
        182
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "status",
          "type": "u8"
        }
      ]
    },
    {
      "name": "updateConfig",
      "discriminator": [
        29,
        158,
        252,
        191,
        10,
        83,
        219,
        99
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "oracleAuthority",
          "type": {
            "option": "pubkey"
          }
        },
        {
          "name": "keeperAuthority",
          "type": {
            "option": "pubkey"
          }
        },
        {
          "name": "treasuryUsdc",
          "type": {
            "option": "pubkey"
          }
        },
        {
          "name": "paused",
          "type": {
            "option": "bool"
          }
        },
        {
          "name": "pendingAdmin",
          "type": {
            "option": "pubkey"
          }
        }
      ]
    },
    {
      "name": "updateMarketParams",
      "discriminator": [
        70,
        117,
        202,
        191,
        205,
        174,
        92,
        82
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.marketId",
                "account": "market"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "marketParams"
            }
          }
        }
      ]
    },
    {
      "name": "withdrawLp",
      "discriminator": [
        225,
        221,
        45,
        211,
        49,
        60,
        51,
        163
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "lpPosition"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "lpVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "lpPosition",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112,
                  95,
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "owner"
              }
            ]
          }
        },
        {
          "name": "liquidityVault",
          "writable": true
        },
        {
          "name": "feeVault",
          "writable": true
        },
        {
          "name": "ownerUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "shares",
          "type": "u64"
        },
        {
          "name": "minAmountOut",
          "type": "u64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "config",
      "discriminator": [
        155,
        12,
        170,
        224,
        30,
        250,
        204,
        130
      ]
    },
    {
      "name": "lpPosition",
      "discriminator": [
        105,
        241,
        37,
        200,
        224,
        2,
        252,
        90
      ]
    },
    {
      "name": "lpVault",
      "discriminator": [
        189,
        45,
        167,
        23,
        91,
        118,
        105,
        190
      ]
    },
    {
      "name": "market",
      "discriminator": [
        219,
        190,
        213,
        55,
        0,
        227,
        198,
        154
      ]
    },
    {
      "name": "position",
      "discriminator": [
        170,
        188,
        143,
        228,
        122,
        64,
        247,
        208
      ]
    }
  ],
  "events": [
    {
      "name": "adminTransferred",
      "discriminator": [
        255,
        147,
        182,
        5,
        199,
        217,
        38,
        179
      ]
    },
    {
      "name": "badDebtIncurred",
      "discriminator": [
        104,
        204,
        110,
        189,
        70,
        253,
        145,
        249
      ]
    },
    {
      "name": "collateralAdded",
      "discriminator": [
        172,
        68,
        58,
        249,
        157,
        64,
        74,
        141
      ]
    },
    {
      "name": "collateralRemoved",
      "discriminator": [
        38,
        57,
        214,
        30,
        121,
        178,
        129,
        4
      ]
    },
    {
      "name": "configInitialized",
      "discriminator": [
        181,
        49,
        200,
        156,
        19,
        167,
        178,
        91
      ]
    },
    {
      "name": "configUpdated",
      "discriminator": [
        40,
        241,
        230,
        122,
        11,
        19,
        198,
        194
      ]
    },
    {
      "name": "indicesPublished",
      "discriminator": [
        110,
        179,
        168,
        190,
        231,
        47,
        129,
        123
      ]
    },
    {
      "name": "leverageOverrideSet",
      "discriminator": [
        60,
        133,
        65,
        226,
        190,
        45,
        146,
        180
      ]
    },
    {
      "name": "lpDeposited",
      "discriminator": [
        85,
        211,
        184,
        159,
        176,
        224,
        28,
        72
      ]
    },
    {
      "name": "lpFeesClaimed",
      "discriminator": [
        106,
        76,
        240,
        18,
        233,
        91,
        163,
        215
      ]
    },
    {
      "name": "lpVaultInitialized",
      "discriminator": [
        210,
        13,
        220,
        155,
        3,
        239,
        68,
        52
      ]
    },
    {
      "name": "lpWithdrawn",
      "discriminator": [
        188,
        10,
        43,
        60,
        223,
        238,
        51,
        153
      ]
    },
    {
      "name": "marketCreated",
      "discriminator": [
        88,
        184,
        130,
        231,
        226,
        84,
        6,
        58
      ]
    },
    {
      "name": "marketHalted",
      "discriminator": [
        229,
        177,
        26,
        186,
        171,
        224,
        162,
        233
      ]
    },
    {
      "name": "marketParamsUpdated",
      "discriminator": [
        88,
        163,
        120,
        117,
        160,
        118,
        99,
        60
      ]
    },
    {
      "name": "marketStatusChanged",
      "discriminator": [
        53,
        72,
        160,
        209,
        15,
        222,
        46,
        157
      ]
    },
    {
      "name": "positionClosed",
      "discriminator": [
        157,
        163,
        227,
        228,
        13,
        97,
        138,
        121
      ]
    },
    {
      "name": "positionLiquidated",
      "discriminator": [
        40,
        107,
        90,
        214,
        96,
        30,
        61,
        128
      ]
    },
    {
      "name": "positionOpened",
      "discriminator": [
        237,
        175,
        243,
        230,
        147,
        117,
        101,
        121
      ]
    },
    {
      "name": "positionSettled",
      "discriminator": [
        75,
        100,
        92,
        189,
        245,
        116,
        252,
        221
      ]
    },
    {
      "name": "settlementInitiated",
      "discriminator": [
        135,
        11,
        196,
        45,
        59,
        173,
        173,
        2
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "notAuthorized",
      "msg": "Not authorized"
    },
    {
      "code": 6001,
      "name": "paused",
      "msg": "Protocol is paused"
    },
    {
      "code": 6002,
      "name": "mathOverflow",
      "msg": "Math overflow"
    },
    {
      "code": 6003,
      "name": "invalidParam",
      "msg": "Invalid parameter"
    },
    {
      "code": 6004,
      "name": "invalidSide",
      "msg": "Invalid side (1 = long, 2 = short)"
    },
    {
      "code": 6005,
      "name": "invalidPrice",
      "msg": "Invalid price"
    },
    {
      "code": 6006,
      "name": "marketNotActive",
      "msg": "Market is not active"
    },
    {
      "code": 6007,
      "name": "marketInSettlement",
      "msg": "Market is in settlement"
    },
    {
      "code": 6008,
      "name": "sessionClosed",
      "msg": "Exchange session is closed — no trading, no liquidation (E1)"
    },
    {
      "code": 6009,
      "name": "indexStale",
      "msg": "Index is stale"
    },
    {
      "code": 6010,
      "name": "indexBandExceeded",
      "msg": "Index update exceeds the per-publish band"
    },
    {
      "code": 6011,
      "name": "badSequence",
      "msg": "Publish sequence must increase by exactly one"
    },
    {
      "code": 6012,
      "name": "badPublishTime",
      "msg": "publish_time went backwards or is in the future"
    },
    {
      "code": 6013,
      "name": "driftBreaker",
      "msg": "Drift circuit breaker tripped — market halted"
    },
    {
      "code": 6014,
      "name": "impactTooLarge",
      "msg": "Price impact exceeds the market cap"
    },
    {
      "code": 6015,
      "name": "priceLimitExceeded",
      "msg": "Execution price exceeds the price limit"
    },
    {
      "code": 6016,
      "name": "feeExceedsCollateral",
      "msg": "Fee exceeds collateral"
    },
    {
      "code": 6017,
      "name": "collateralExhausted",
      "msg": "Collateral exhausted by borrow fees — position is liquidatable"
    },
    {
      "code": 6018,
      "name": "insufficientMargin",
      "msg": "Insufficient initial margin"
    },
    {
      "code": 6019,
      "name": "positionTooSmall",
      "msg": "Position below minimum size"
    },
    {
      "code": 6020,
      "name": "positionTooLarge",
      "msg": "Position above maximum size"
    },
    {
      "code": 6021,
      "name": "collateralTooSmall",
      "msg": "Collateral below minimum"
    },
    {
      "code": 6022,
      "name": "oiCapExceeded",
      "msg": "Open interest cap for this side reached"
    },
    {
      "code": 6023,
      "name": "vaultUtilizationFull",
      "msg": "Vault utilization cap reached"
    },
    {
      "code": 6024,
      "name": "remainderTooSmall",
      "msg": "Remainder after partial close would be below minimum size"
    },
    {
      "code": 6025,
      "name": "closeTooLarge",
      "msg": "Close would exceed position size"
    },
    {
      "code": 6026,
      "name": "useLiquidation",
      "msg": "Position is underwater — use liquidation"
    },
    {
      "code": 6027,
      "name": "notLiquidatable",
      "msg": "Position is not liquidatable"
    },
    {
      "code": 6028,
      "name": "vaultInsolvent",
      "msg": "Vault is insolvent — LP operations blocked"
    },
    {
      "code": 6029,
      "name": "depositTooSmall",
      "msg": "Deposit below minimum"
    },
    {
      "code": 6030,
      "name": "sharesBelowMinimum",
      "msg": "Slippage: fewer shares than min_shares_out"
    },
    {
      "code": 6031,
      "name": "payoutBelowMinimum",
      "msg": "Slippage: payout below min_amount_out"
    },
    {
      "code": 6032,
      "name": "lpLocked",
      "msg": "LP position is still locked"
    },
    {
      "code": 6033,
      "name": "insufficientShares",
      "msg": "Not enough shares"
    },
    {
      "code": 6034,
      "name": "insufficientFreeLiquidity",
      "msg": "Insufficient free liquidity for this withdrawal"
    },
    {
      "code": 6035,
      "name": "nothingToClaim",
      "msg": "Nothing to claim"
    },
    {
      "code": 6036,
      "name": "neverPublished",
      "msg": "Market must be published at least once before activation"
    },
    {
      "code": 6037,
      "name": "marketMismatch",
      "msg": "Market id in update does not match account"
    },
    {
      "code": 6038,
      "name": "accountCountMismatch",
      "msg": "Wrong number of market accounts for the updates"
    },
    {
      "code": 6039,
      "name": "skewCapExceeded",
      "msg": "Net skew cap for this market reached"
    },
    {
      "code": 6040,
      "name": "notInSettlement",
      "msg": "Market is not in settlement"
    }
  ],
  "types": [
    {
      "name": "adminTransferred",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "old",
            "type": "pubkey"
          },
          {
            "name": "new",
            "type": "pubkey"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "badDebtIncurred",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "marketId",
            "type": "u16"
          },
          {
            "name": "shortfall",
            "type": "u64"
          },
          {
            "name": "coveredByInsurance",
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "collateralAdded",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "trader",
            "type": "pubkey"
          },
          {
            "name": "marketId",
            "type": "u16"
          },
          {
            "name": "side",
            "type": "u8"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "collateralRemoved",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "trader",
            "type": "pubkey"
          },
          {
            "name": "marketId",
            "type": "u16"
          },
          {
            "name": "side",
            "type": "u8"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "config",
      "docs": [
        "PDA [b\"config\"] — Autoritäten, USDC-Mint, Fee-Split, Not-Aus."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "pendingAdmin",
            "type": "pubkey"
          },
          {
            "name": "oracleAuthority",
            "type": "pubkey"
          },
          {
            "name": "keeperAuthority",
            "type": "pubkey"
          },
          {
            "name": "usdcMint",
            "type": "pubkey"
          },
          {
            "name": "treasuryUsdc",
            "type": "pubkey"
          },
          {
            "name": "protocolFeeShareBps",
            "type": "u16"
          },
          {
            "name": "insuranceFeeShareBps",
            "type": "u16"
          },
          {
            "name": "paused",
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "padding",
            "type": {
              "array": [
                "u8",
                66
              ]
            }
          }
        ]
      }
    },
    {
      "name": "configInitialized",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "usdcMint",
            "type": "pubkey"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "configUpdated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "indexUpdate",
      "docs": [
        "Ein Eintrag im Batch-Publish (Kapitel 1 §2.2 + Kapitel 2 §1.2 Härtung)."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "marketId",
            "type": "u16"
          },
          {
            "name": "price",
            "type": "u64"
          },
          {
            "name": "publishTime",
            "type": "i64"
          },
          {
            "name": "seq",
            "type": "u64"
          },
          {
            "name": "session",
            "type": "u8"
          },
          {
            "name": "quality",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "indicesPublished",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "count",
            "type": "u8"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "leverageOverrideSet",
      "docs": [
        "Kapitel 3 Regel 9: Earnings-Override gesetzt (initial_margin_bps 0 = aufgehoben)."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "marketId",
            "type": "u16"
          },
          {
            "name": "initialMarginBps",
            "type": "u16"
          },
          {
            "name": "untilTs",
            "type": "i64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "lpDeposited",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "depositor",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "shares",
            "type": "u64"
          },
          {
            "name": "navPerShareE6",
            "type": "u64"
          },
          {
            "name": "unlockTs",
            "type": "i64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "lpFeesClaimed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "lpPosition",
      "docs": [
        "PDA [b\"lp_position\", owner] — E7: Anteile als Konto, kein Token."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "shares",
            "type": "u64"
          },
          {
            "name": "principalUsd",
            "type": "u64"
          },
          {
            "name": "feeCheckpoint",
            "type": "u128"
          },
          {
            "name": "feesClaimedUsd",
            "type": "u64"
          },
          {
            "name": "unlockTs",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "padding",
            "type": {
              "array": [
                "u8",
                31
              ]
            }
          }
        ]
      }
    },
    {
      "name": "lpVault",
      "docs": [
        "PDA [b\"lp_vault\"] — der eine Vault für alle Märkte (P3). Buchwerte statt",
        "Token-Balances (Donation-/Inflation-Angriffe wirkungslos)."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "liquidityVault",
            "type": "pubkey"
          },
          {
            "name": "collateralVault",
            "type": "pubkey"
          },
          {
            "name": "insuranceVault",
            "type": "pubkey"
          },
          {
            "name": "feeVault",
            "type": "pubkey"
          },
          {
            "name": "ownedLiquidityUsd",
            "type": "u64"
          },
          {
            "name": "totalLockedUsd",
            "type": "u64"
          },
          {
            "name": "tradersPnlCache",
            "type": "i128"
          },
          {
            "name": "totalShares",
            "type": "u64"
          },
          {
            "name": "feePoolUsd",
            "type": "u64"
          },
          {
            "name": "accFeePerShare",
            "type": "u128"
          },
          {
            "name": "insuranceUsd",
            "type": "u64"
          },
          {
            "name": "lockSeconds",
            "type": "u32"
          },
          {
            "name": "maxUtilizationOpenBps",
            "type": "u16"
          },
          {
            "name": "maxUtilizationWithdrawBps",
            "type": "u16"
          },
          {
            "name": "minDepositUsd",
            "type": "u64"
          },
          {
            "name": "cumFeesUsd",
            "type": "u64"
          },
          {
            "name": "cumBorrowFeesUsd",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "padding",
            "type": {
              "array": [
                "u8",
                39
              ]
            }
          }
        ]
      }
    },
    {
      "name": "lpVaultInitialized",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "lpVault",
            "type": "pubkey"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "lpVaultParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "lockSeconds",
            "type": "u32"
          },
          {
            "name": "maxUtilizationOpenBps",
            "type": "u16"
          },
          {
            "name": "maxUtilizationWithdrawBps",
            "type": "u16"
          },
          {
            "name": "minDepositUsd",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "lpWithdrawn",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "shares",
            "type": "u64"
          },
          {
            "name": "payout",
            "type": "u64"
          },
          {
            "name": "feesClaimed",
            "type": "u64"
          },
          {
            "name": "navPerShareE6",
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "market",
      "docs": [
        "PDA [b\"market\", market_id LE] — Oracle-State liegt IM Market (K2)."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "marketId",
            "type": "u16"
          },
          {
            "name": "symbol",
            "type": {
              "array": [
                "u8",
                12
              ]
            }
          },
          {
            "name": "marketType",
            "type": "u8"
          },
          {
            "name": "status",
            "type": "u8"
          },
          {
            "name": "session",
            "type": "u8"
          },
          {
            "name": "quality",
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "initialMarginRthBps",
            "type": "u16"
          },
          {
            "name": "initialMarginOffhoursBps",
            "type": "u16"
          },
          {
            "name": "maintenanceMarginBps",
            "type": "u16"
          },
          {
            "name": "openFeeBps",
            "type": "u16"
          },
          {
            "name": "closeFeeBps",
            "type": "u16"
          },
          {
            "name": "liqFeeBps",
            "type": "u16"
          },
          {
            "name": "liqKeeperShareBps",
            "type": "u16"
          },
          {
            "name": "reserveBps",
            "type": "u16"
          },
          {
            "name": "maxOiShareBps",
            "type": "u16"
          },
          {
            "name": "maxImpactBps",
            "type": "u16"
          },
          {
            "name": "maxIndexAgeOpenSec",
            "type": "u16"
          },
          {
            "name": "maxIndexAgeCloseSec",
            "type": "u16"
          },
          {
            "name": "maxIndexChangeBps",
            "type": "u16"
          },
          {
            "name": "driftLimitBps",
            "type": "u16"
          },
          {
            "name": "driftWindowSec",
            "type": "u16"
          },
          {
            "name": "borrowRateHrCbps",
            "type": "u32"
          },
          {
            "name": "impactScalarUsd",
            "type": "u64"
          },
          {
            "name": "minPositionUsd",
            "type": "u64"
          },
          {
            "name": "maxPositionUsd",
            "type": "u64"
          },
          {
            "name": "minCollateralUsd",
            "type": "u64"
          },
          {
            "name": "indexPrice",
            "type": "u64"
          },
          {
            "name": "indexTs",
            "type": "i64"
          },
          {
            "name": "publishTime",
            "type": "i64"
          },
          {
            "name": "seq",
            "type": "u64"
          },
          {
            "name": "driftAnchorPrice",
            "type": "u64"
          },
          {
            "name": "driftAnchorTs",
            "type": "i64"
          },
          {
            "name": "longUnits",
            "type": "u64"
          },
          {
            "name": "longCostUsd",
            "type": "u64"
          },
          {
            "name": "shortUnits",
            "type": "u64"
          },
          {
            "name": "shortCostUsd",
            "type": "u64"
          },
          {
            "name": "lockedUsd",
            "type": "u64"
          },
          {
            "name": "markedPnl",
            "type": "i64"
          },
          {
            "name": "cumBorrowIndex",
            "type": "u128"
          },
          {
            "name": "lastAccrualTs",
            "type": "i64"
          },
          {
            "name": "maxSkewBps",
            "type": "u16"
          },
          {
            "name": "settlementPrice",
            "type": "u64"
          },
          {
            "name": "settlementTs",
            "type": "i64"
          },
          {
            "name": "overrideInitialMarginBps",
            "type": "u16"
          },
          {
            "name": "overrideUntilTs",
            "type": "i64"
          },
          {
            "name": "padding",
            "type": {
              "array": [
                "u8",
                12
              ]
            }
          }
        ]
      }
    },
    {
      "name": "marketCreated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "marketId",
            "type": "u16"
          },
          {
            "name": "marketType",
            "type": "u8"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "marketHalted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "marketId",
            "type": "u16"
          },
          {
            "name": "priceAttempted",
            "type": "u64"
          },
          {
            "name": "anchorPrice",
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "marketParams",
      "docs": [
        "Parameter für create_market / update_market_params — ein Struct, damit die",
        "Validierung an einer Stelle lebt (utils::vault::validate_market_params)."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "initialMarginRthBps",
            "type": "u16"
          },
          {
            "name": "initialMarginOffhoursBps",
            "type": "u16"
          },
          {
            "name": "maintenanceMarginBps",
            "type": "u16"
          },
          {
            "name": "openFeeBps",
            "type": "u16"
          },
          {
            "name": "closeFeeBps",
            "type": "u16"
          },
          {
            "name": "liqFeeBps",
            "type": "u16"
          },
          {
            "name": "liqKeeperShareBps",
            "type": "u16"
          },
          {
            "name": "reserveBps",
            "type": "u16"
          },
          {
            "name": "maxOiShareBps",
            "type": "u16"
          },
          {
            "name": "maxImpactBps",
            "type": "u16"
          },
          {
            "name": "maxIndexAgeOpenSec",
            "type": "u16"
          },
          {
            "name": "maxIndexAgeCloseSec",
            "type": "u16"
          },
          {
            "name": "maxIndexChangeBps",
            "type": "u16"
          },
          {
            "name": "driftLimitBps",
            "type": "u16"
          },
          {
            "name": "driftWindowSec",
            "type": "u16"
          },
          {
            "name": "borrowRateHrCbps",
            "type": "u32"
          },
          {
            "name": "impactScalarUsd",
            "type": "u64"
          },
          {
            "name": "minPositionUsd",
            "type": "u64"
          },
          {
            "name": "maxPositionUsd",
            "type": "u64"
          },
          {
            "name": "minCollateralUsd",
            "type": "u64"
          },
          {
            "name": "maxSkewBps",
            "docs": [
              "Netto-Skew-Cap relativ zu owned (0 = aus); ≤ max_oi_share_bps"
            ],
            "type": "u16"
          }
        ]
      }
    },
    {
      "name": "marketParamsUpdated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "marketId",
            "type": "u16"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "marketStatusChanged",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "marketId",
            "type": "u16"
          },
          {
            "name": "old",
            "type": "u8"
          },
          {
            "name": "new",
            "type": "u8"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "position",
      "docs": [
        "PDA [b\"position\", market, owner, side] — isolierte Margin, eine je Seite."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "side",
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "sizeUnits",
            "type": "u64"
          },
          {
            "name": "costUsd",
            "type": "u64"
          },
          {
            "name": "collateralUsd",
            "type": "u64"
          },
          {
            "name": "lockedUsd",
            "type": "u64"
          },
          {
            "name": "borrowSnapshot",
            "type": "u128"
          },
          {
            "name": "openedTs",
            "type": "i64"
          },
          {
            "name": "lastTs",
            "type": "i64"
          },
          {
            "name": "padding",
            "type": {
              "array": [
                "u8",
                30
              ]
            }
          }
        ]
      }
    },
    {
      "name": "positionClosed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "trader",
            "type": "pubkey"
          },
          {
            "name": "marketId",
            "type": "u16"
          },
          {
            "name": "side",
            "type": "u8"
          },
          {
            "name": "sizeClosed",
            "type": "u64"
          },
          {
            "name": "execPrice",
            "type": "u64"
          },
          {
            "name": "pnl",
            "type": "i64"
          },
          {
            "name": "borrowPaid",
            "type": "u64"
          },
          {
            "name": "fee",
            "type": "u64"
          },
          {
            "name": "payout",
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "positionLiquidated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "trader",
            "type": "pubkey"
          },
          {
            "name": "liquidator",
            "type": "pubkey"
          },
          {
            "name": "marketId",
            "type": "u16"
          },
          {
            "name": "side",
            "type": "u8"
          },
          {
            "name": "sizeUnits",
            "type": "u64"
          },
          {
            "name": "indexPrice",
            "type": "u64"
          },
          {
            "name": "pnl",
            "type": "i64"
          },
          {
            "name": "equity",
            "type": "i64"
          },
          {
            "name": "penalty",
            "type": "u64"
          },
          {
            "name": "keeperReward",
            "type": "u64"
          },
          {
            "name": "payoutTrader",
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "positionOpened",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "trader",
            "type": "pubkey"
          },
          {
            "name": "marketId",
            "type": "u16"
          },
          {
            "name": "side",
            "type": "u8"
          },
          {
            "name": "sizeDelta",
            "type": "u64"
          },
          {
            "name": "execPrice",
            "type": "u64"
          },
          {
            "name": "costDelta",
            "type": "u64"
          },
          {
            "name": "collateral",
            "type": "u64"
          },
          {
            "name": "fee",
            "type": "u64"
          },
          {
            "name": "impactBps",
            "type": "u16"
          },
          {
            "name": "isIncrease",
            "type": "bool"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "positionSettled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "trader",
            "type": "pubkey"
          },
          {
            "name": "marketId",
            "type": "u16"
          },
          {
            "name": "side",
            "type": "u8"
          },
          {
            "name": "sizeUnits",
            "type": "u64"
          },
          {
            "name": "settlementPrice",
            "type": "u64"
          },
          {
            "name": "pnl",
            "type": "i64"
          },
          {
            "name": "payout",
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "settlementInitiated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "marketId",
            "type": "u16"
          },
          {
            "name": "settlementPrice",
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    }
  ]
};

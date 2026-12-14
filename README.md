# HtmlGame-repo

HTML5 小游戏开发工作台，收录离线可玩、开箱即用的网页小游戏。

## 游戏列表

| 游戏 | 目录 | 简介 | 入口 |
| --- | --- | --- | --- |
| TETRIS NEON · 霓虹矩阵 | `tetris/` | 马拉松、挖掘挑战、过载狂热、禅意模式，支持 SRS、7-Bag、T-Spin 与 Web Audio 合成音效 | [tetris/tetris.html](tetris/tetris.html) |
| 典藏扫雷 · Minesweeper Deluxe | `minesweeper/` | 莫兰迪玉瓷 / 精装 Win98 双皮肤，内置纯逻辑无猜、星轨提示、六边形蜂窝、无尽爬塔与禅意练习 | [minesweeper/index.html](minesweeper/index.html) |
| 肉鸽弹珠台 · Brick Rogue | `brick-rogue/` | 复古胡桃木黄铜实体弹珠台美学，16 件可升星遗物、4 项双系黄金羁绊、双首领战、上挑弹反与无尽深渊 | [brick-rogue/index.html](brick-rogue/index.html) |
| 玉牌骰局 · Jade Dice Rogue | `jade-dice/` | 五骰锁定、翡翠共振、16 件玉佩与刻玉工坊，八局双首领、每日同种子挑战、无尽雅集和 PNG 战报 | [jade-dice/index.html](jade-dice/index.html) |
| 晨曦调度局 · Morning Dispatch | `morning-dispatch/` | 三张微缩铁路图、七日远征、无尽调度、每日同图、禅意模式与 PNG 调度报告 | [morning-dispatch/index.html](morning-dispatch/index.html) |

## 目录规范

建议每个小游戏独立一个子目录，保持结构清晰：

```text
HtmlGame-repo/
├── README.md
├── .gitignore
├── .gitattributes
├── tetris/
│   ├── tetris.html
│   └── README.md
└── <new-game>/
    ├── index.html          # 或 <new-game>.html
    ├── assets/             # 可选：图片、音频等静态资源
    └── README.md           # 游戏说明与玩法介绍
```

## 本地预览

- **单文件游戏**：直接双击对应的 `.html` 文件用现代浏览器打开即可。
- **需要本地静态服务器的游戏**：可在仓库根目录运行任意静态服务，例如：
  ```bash
  npx serve .
  # 或
  python -m http.server 8000
  ```

## 游戏客厅与本机存档

打开 [游戏客厅](index.html) 查看本机战绩。客厅只读取下列单机游戏的有效存档和主题 `wingel_game_lobby_theme`，不读取闲亭数据。存档数量也包含只有设置、还没有成绩的游戏。

| 游戏 | 存档键 | 战绩与续玩 |
| --- | --- | --- |
| 俄罗斯方块 | `tetris_modern_save_v1` | 马拉松最高分、最高连击。返回时结算本局，不保存棋盘。 |
| 典藏扫雷 | `minesweeper_deluxe_save_v1` | 爬塔最高层、经典与六边形预设难度中不使用提示的最短通关时间。进入时自动恢复进行中的棋盘。 |
| 肉鸽弹珠台 | `brick_rogue_save_v1` | 历史最高波次、图鉴进度（16 件遗物与 4 项羁绊）。在选台页点「继续上次进度」从波次存档点开始，波内操作不会保留。 |
| 玉牌骰局 | `jade_dice_rogue_save_v1` | 最高分与图鉴进度（16 件玉佩）。自动续玩当前手或茶坊，保留锁定、改面、每日纪录和货架。导入旧四键备份会保留此存档。 |
| 晨曦调度局 | `morning_dispatch_save_v1` | 最高准点率、存活天数与通关地图数。自动续玩运行中的班次或日终商店。导入旧四键或五键备份会保留此存档。 |

建议通过同一静态服务打开客厅与游戏。浏览器按来源（协议、主机和端口）隔离 `localStorage`，切换浏览器、配置文件、端口或 HTTP/HTTPS 都可能看不到原存档。双击 HTML 仍可独立离线游玩，但 `file:` 下各文件可能使用独立存储或无法访问存储，客厅无法跨文件汇总或备份这些数据。启动静态服务也不会自动迁移已有的离线存档。

1. 先从游戏返回客厅，关闭其他游戏标签页。点「导出备份」下载明文 JSON，包含版本 `version: 1`、UTC 时间 `exportedAt` 和按上述键名保存的 `saves`。未建档的游戏不导出，异常数据会跳过并提示。
2. 建议先导出目标浏览器现有存档，再点「导入备份」选择文件（最多 256 KB）。核对时间、主题和战绩后确认。确认会整项替换列出的存档，包括设置和断点。缺少的键保持原样，取消或按 Esc 不写入。
3. 版本、键名或内容校验失败时整份拒绝。写入失败会尝试逐项恢复原值，浏览器若同时拒绝回滚会明确提示。需要还原时可重新导入之前导出的备份。

使用 Node.js 运行 `node --test tests/lobby-records.test.mjs` 可在内存中检查校验、预览与回滚，不访问浏览器数据。

## 日常提交流程

```bash
git status
git add <本次修改的具体路径>
git commit -m "feat(<game>): 简述改动"
```

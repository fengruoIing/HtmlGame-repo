# HtmlGame-repo

HTML5 小游戏开发工作台，收录离线可玩、开箱即用的网页小游戏。

## 游戏列表

| 游戏 | 目录 | 简介 | 入口 |
| --- | --- | --- | --- |
| TETRIS NEON · 霓虹矩阵 | `tetris/` | 马拉松、挖掘挑战、过载狂热、禅意模式，支持 SRS、7-Bag、T-Spin 与 Web Audio 合成音效 | [tetris/tetris.html](tetris/tetris.html) |
| 典藏扫雷 · Minesweeper Deluxe | `minesweeper/` | 莫兰迪玉瓷 / 精装 Win98 双皮肤，内置纯逻辑无猜、星轨提示、六边形蜂窝、无尽爬塔与禅意练习 | [minesweeper/index.html](minesweeper/index.html) |
| 肉鸽弹珠台 · Brick Rogue | `brick-rogue/` | 复古胡桃木黄铜实体弹珠台美学，16 件可升星遗物、4 项双系黄金羁绊、双首领战、上挑弹反与无尽深渊 | [brick-rogue/index.html](brick-rogue/index.html) |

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

## 日常提交流程

```bash
git status
git add .
git commit -m "feat(<game>): 简述改动"
git push
```

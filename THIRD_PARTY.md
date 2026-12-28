# 许可与来源

本仓库原创程序、生成场景、无声全景和演示截图使用 [MIT 许可](LICENSE)。浏览器端随附以下第三方资源，保留其各自的许可。

| 文件 | 来源与处理 | 许可 |
| --- | --- | --- |
| `docs/vendor/three.core.min.js` 和 `three.module.min.js` | [Three.js r180](https://github.com/mrdoob/three.js/tree/r180)，包内 ES 模块 | [MIT](docs/vendor/three-license.txt) |
| `docs/vendor/mono.woff2` | [IBM Plex Mono](https://github.com/IBM/plex)，Fontsource 拉丁字符 500 字重原包 | [SIL OFL 1.1](docs/vendor/plex-license.txt) |
| `docs/vendor/display.woff2` | [Noto Serif SC](https://github.com/notofonts/noto-cjk)，由 Fontsource 可变字体按页面文字提取子集并改名为 Fold Display SC | [SIL OFL 1.1](docs/vendor/serif-license.txt) |

生成工具在本地调用 Python、NumPy、OpenCV、Embree 的 Python 接口及 FFmpeg。此仓库不含其可执行文件。示例所用模型、纹理配色、路线和全景均由 [场景生成器](tools/garden.py) 产生。网页不加载外部地图、照片或音轨。

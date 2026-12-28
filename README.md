# Foldwalk · 折光园

[从西堤进入全景](https://yangwei251003.github.io/foldwalk-360/) · [从空中看照水塔](https://yangwei251003.github.io/foldwalk-360/#place=lantern&mode=world&eye=bird) · [在园内规划步行](https://yangwei251003.github.io/foldwalk-360/#place=begin&mode=world&eye=bird&to=dial)

沿朱红色长廊走到水边，拖动全景看照水塔。切到鸟瞰，换一个起点，再用第一或第三人称走回刚才的位置。三种视图共用一条时间轴和一个局部坐标系。

![折光园里的朱廊、照水塔和向水边延伸的路](screenshots/panorama.jpg)

折光园是用几何体、光线追踪和虚拟相机生成的艺术花园。示例包含两段无声的 360° 短片、40 张全景、12 个地点，以及可自由行走的三维园区。静态网页直接读取同源文件，不依赖地图密钥、第三方服务器或账户。

## 试着走一圈

| 视图 | 电脑 | 触屏 |
| --- | --- | --- |
| 全景 | 拖动环顾，滚轮缩放，↑ 走到下一张，↓ 返回 | 滑动、双指缩放或点白色箭头 |
| 地图 | 按 M 换到地图，点路线或建筑 | 点小地图，选择地点 |
| 三维 | 按 V，拖动旋转，Shift 加拖动平移，WASD 走动 | 选择人称，再用摇杆和拖动转向 |

按 K 搜索景点，按 R 恢复当前视角，按 F 进入全屏。三维中的「去哪里」会计算可通行的路径。全景沿固定机位移动，三维允许在可走的范围里改变路线。

![从上方查看艺术花园的路线、露台、树林和装置](screenshots/bird.jpg)

## 本机运行

仓库中的 `docs/` 已经包含生成好的资源。安装 Python 3 之后在仓库根目录运行

```sh
python -m http.server 8080 --bind 127.0.0.1 --directory docs
```

用支持 WebGL 2 和 H.264 的浏览器打开 [本机预览](http://127.0.0.1:8080/)。从文件管理器直接打开 HTML 时，浏览器可能会拦截模块和二进制数据。托管时只需把 `docs/` 作为静态站点根目录。

## 修改场景和重新生成

- `tools/garden.py` 定义造型、材质、相机、路径和输出。可以从 `ROUTES` 里的地点说明或 `setup()` 里的几何体开始修改。
- `docs/js/panorama.js` 处理球面取景，`player.js` 管理转向、静图与视频切换。`atlas.js` 绘制地图。
- `docs/js/world.js` 使用 Three.js。`movement.js` 限制可行走区域，`paths.js` 在图上计算路径。`destination.js` 显示步行引导。
- [数据约定](FORMAT.md)记录时间、坐标、索引和模型的组织方式。演示使用彩色网格和白模，未附实地采集数据或高斯重建数据。

重建需要 Python 3.12、可用的 Embree 运行环境和含 `libx264` 的 FFmpeg。查看网页无需安装这些工具。生成器会重写示例数据，修改前可先保留当前版本。

```sh
python -m pip install -r requirements.txt
python tools/garden.py
python tools/check.py
```

检查轮廓或交互时，可以先用低分辨率静图。下面的命令适合在单独的工作副本中运行。

```sh
python tools/garden.py --stills --width 1280 --still-samples 1
python tools/check.py --stills
```

正式版以 2 倍宽高采样，使用 Embree 计算首个可见表面、日光阴影和水面反射。2560 × 1280 静图用于停下观察，1536 × 768 视频以 25 帧每秒播放。完整检查会用 ffprobe 解码计数，确认两段视频分别有 300 和 450 帧。它也检查几何压缩前后的字节、所有双向路径和 12 个地点间的 132 种有向行程。

## 设计范围

路径总长约 50 米。碰撞按一层地面、树干与主要构筑物的轮廓设计，小型装饰并非逐个可碰撞实体。视差受全景拍摄路径限制。虚拟地点只用于演示，不能用于现实导航。

[更新记录](CHANGELOG.md) · [MIT 许可](LICENSE) · [第三方代码和字体](THIRD_PARTY.md)

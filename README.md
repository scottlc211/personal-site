# 我的小屋 · 3D 江景个人网站

一个结合 3D 江景公寓和作品集的个人网站。交互灵感来自 [heycas.ccwu.cc](https://heycas.ccwu.cc/)，代码为独立实现。

- **入口（`index.html`）**加载后渐显江景大平层。落地窗外是鹦鹉洲长江大桥和城市天际线，室内的作品集通过 CSS3DRenderer 嵌入。
- **作品集(`site.html`)**:米色纸质风 2D 主页 —— Hero、项目卡片、摄影墙、关于我、时间轴、联系方式。移动端访问会自动跳到这里。

纯静态站点,无构建步骤,任何静态托管都能部署。

## 本地预览

```bash
cd personal-site
python -m http.server 8642
# 打开 http://localhost:8642
```

> 必须通过 HTTP 访问(不能双击 HTML 文件用 file:// 打开),因为 3D 场景使用了 ES Module。
> 也可以用 `npx serve .` 或 VS Code 的 Live Server。

## 改成你自己的内容

**只需要编辑一个文件:`assets/js/data.js`**,所有文案都集中在这里:

| 配置段 | 内容 |
| --- | --- |
| `site` | 站点名、品牌字母、浏览器标题 |
| `hero` | 首屏大标题、副标题、名片署名 |
| `projects` | 项目列表(标题/描述/标签/截图/详情;可选 `demo`/`repo` 链接,填了会在详情弹窗显示按钮) |
| `photography` | 摄影作品(标题/图片路径/占位色;页面上点击可打开灯箱大图,支持左右切换) |
| `about` | 个人简介 + 三组技能 |
| `timeline` | 人生/职业时间轴 |
| `contact` | GitHub 地址、邮箱 |
| `room` | 3D 房间装饰:`posterImage` 填图片路径即可替换墙上海报(建议竖幅 3:4,放 `assets/img/`),留空显示内置手绘海报,加载失败自动回退;`music` 配置背景音乐(见下方「背景音乐」) |

图片放置:

- 项目截图 → `assets/img/`,然后把路径填到 `projects.items[].image`
- 摄影作品(建议竖幅 3:4)→ `assets/img/photos/`,填到 `photography.items[].src`
- 留空 `image`/`src` 会显示内置的渐变占位图

3D 场景的物件、配色在 `assets/js/room.js` 顶部的 `THEMES` 和各个区块中,想改桌面摆设可以直接调整对应坐标。

## 背景音乐

五斗柜上有一台可交互的唱片机:房间视角下点击它即可播放/暂停背景音乐。声音走 Three.js 空间音频(`PositionalAudio`),从唱片机的方向传来,随相机远近自然变化;播放时唱片会旋转、飘出音符,进入屏幕模式后音量自动减弱。

- 音源在 `assets/js/data.js` 的 `room.music` 配置:`src` 指向音频文件,`title` 是播放提示显示的曲名
- **多首歌**:改用 `tracks` 数组 —— `music: { tracks: [{ src: "assets/media/a.mp3", title: "A" }, ...] }`。曲目按需加载,一首播完自动切下一首,双击唱片机可手动切歌;单曲配置则自动循环
- 音频文件放 `assets/media/`,**推荐 mp3(128kbps,一首歌约 3-5MB)**;浏览器要把文件整个下载并解码后才能播放,过大的文件会让点击后等很久
- 无损格式(flac/wav,动辄几十 MB)请先转码再部署,例如:`ffmpeg -i input.flac -b:a 128k bgm.mp3`;原始无损文件不必上传到服务器
- 受浏览器自动播放策略限制,音乐必须由用户点击触发,不会自动响起
- 使用有版权的商业歌曲存在侵权风险,公开部署建议换成免版权音乐(Pixabay Music、FreePD、incompetech 等)

## 访客统计

右上角「访问/访客」计数使用免费开源的 [Vercount](https://vercount.one/),`index.html` 里已引入其脚本,部署到公网后自动生效,无需注册。不需要的话删掉对应 `<script>` 和 `.room-counter` 即可。

## 部署

任选其一:

- **Vercel / Netlify**:仓库导入即可,无需任何构建配置(输出目录 = 根目录)
- **GitHub Pages**:仓库 Settings → Pages → 选择分支根目录
- **任意服务器**:把整个目录扔进 Nginx/Caddy 静态目录

## 目录结构

```
personal-site/
├── index.html            # 3D 小屋入口(含移动端跳转逻辑)
├── site.html             # 2D 作品集主页
├── 404.html              # 404 兜底页(自包含,无外部依赖)
├── robots.txt            # 爬虫规则(部署后替换域名)
├── sitemap.xml           # 站点地图(部署后替换域名)
└── assets/
    ├── css/
    │   ├── room.css      # 3D 入口覆盖层 UI(计数器/按钮/加载器/提示/海报查看)
    │   └── site.css      # 作品集页面样式(含深色模式变量)
    ├── js/
    │   ├── data.js       # ★ 站点内容配置(唯一需要改的文件)
    │   ├── room.js       # Three.js 3D 场景 + 进入屏幕交互
    │   └── site.js       # 作品集渲染逻辑(含灯箱/主题切换)
    ├── img/
    │   └── favicon.svg   # 站点图标
    ├── media/            # 背景音乐(bgm.mp3)
    └── models/           # 家具 .glb 模型素材
```

## 交互说明

- **滚轮推进**:房间视角下向下滚动滚轮,相机逐渐靠近显示器,滚满自动进入屏幕;向上滚拉远,可随时停在半途
- **滚轮退出**:屏幕内的页面滚回顶部后,继续向上滚动即可退出回到房间
- **进入屏幕**:左下角按钮一键推进;进入后可直接滚动/点击屏幕里的网页;`Esc` 或底部「返回卧室」退出
- **灯光切换**可切换同一视角的落日与夜间江景。落日桥面有少量双向车流，夜间楼宇灯带缓慢变色，江面倒影随水波起伏。点击右侧柜上的台灯也能切换，室内灯带和作品集主题同步更新。江景素材的来源及许可见 [窗景来源](assets/img/river/credits.html)。
- **唱片机**:点击五斗柜上的唱片机播放/暂停背景音乐(空间音频,详见「背景音乐」);配置了多首歌时双击切歌
- **海报**:点击墙上海报可放大欣赏大图
- **悬停提示**:鼠标悬停在唱片机/台灯/海报上会显示可点击提示,物件轻微放大
- **鼠标视差**:房间模式下移动鼠标,视角轻微跟随(推近时自动减弱;系统开启「减少动画」偏好时自动关闭)

## 深色模式(2D 作品集)

`site.html` 支持深浅色主题,优先级:导航栏 ☾/☀ 按钮手动切换(记忆到 localStorage)> 系统 `prefers-color-scheme`。在 3D 房间里切到 Dark 时,屏幕里的页面也会被同步调暗。配色变量集中在 `assets/css/site.css` 顶部的 `:root` 与 `html[data-theme="dark"]` 两段,想调色只改变量即可。

## SEO 与部署文件

- `assets/img/favicon.svg`:站点图标,两个页面均已引用
- `index.html` / `site.html` 头部已带 Open Graph / Twitter Card 标签;**部署后建议把 `og:image` 换成完整绝对地址**(部分平台不识别相对路径)
- `robots.txt` / `sitemap.xml`:**部署后把里面的 `https://your-domain.example` 换成你的域名**
- `404.html`:找不到页面时的兜底页(GitHub Pages / Netlify / Vercel 原生支持);若部署在子路径,把其中两个 `href="/"` 改成子路径

## 使用 3D 模型素材

书桌、办公椅等家具使用程序生成的几何体。地板、墙面、织物和窗景的纹理代码位于 `assets/js/room-surfaces.js`。要换成现成模型，可以按以下步骤操作。

1. **下载 `.glb` 格式模型**,放进 `assets/models/`。推荐免费可商用来源:
   - [Poly Pizza](https://poly.pizza/) —— 提供 CC0/CC-BY 的低多边形模型
   - [Kenney](https://kenney.nl/assets/furniture-kit) —— Furniture Kit 等全套 CC0 资产包
   - [Quaternius](https://quaternius.com/) —— 成套 CC0 低多边形包
   - [Sketchfab](https://sketchfab.com/) —— 量最大,下载时筛选 CC0/CC-BY 授权(CC-BY 需在页面署名作者)
   - 注意:带任天堂/索尼等品牌外观的粉丝模型,个人非商用网站一般无碍,商用请改用无品牌的 generic 造型
2. **在 `assets/js/room.js` 的 `PROPS` 数组登记**。以下是替换书桌的示例。
   ```js
   const PROPS = [
     { url: "assets/models/desk.glb",
       position: [0, 0, 0.57],
       targetHeight: DESK_SURFACE,     // 对齐现有桌面物品与显示器
       targetFootprint: [4.05, 1.62],  // 可选，指定桌板在场景里的宽和深
       rotationY: -Math.PI / 2 },
     // 摆件类用 targetSize(按最长边归一)即可:
     // { url: "assets/models/mug.glb", position: [-1.1, 1.16, 2.98], targetSize: 0.12 },
   ];
   ```
   加载器会自动缩放模型并把底部对齐到 `position`,不用关心模型原始尺寸。
3. **关掉对应的内置几何体**。替换桌子时，把 `room.js` 的 `BUILTIN.desk` 设为 `false`。

> 授权提醒:Poly Pizza 上多数模型是 CC-BY,需要在网站某处(如页脚或关于页)标注作者,例如
> "Adjustable Desk by jeff cobesign (CC-BY, Poly Pizza)";CC0 模型则无需署名。
> 模型多了体积会涨,建议单个 glb 控制在 1-2MB 内;Draco 压缩的模型需额外配置 `DRACOLoader`。

# SK·LAB｜二阶 Sallen–Key 有源低通滤波器 · 交互仿真实验台

> 《电子技术课程设计》作业4 —— 网页版、交互式、动态仿真实验项目  
> 授权运行域名：<https://pangxu.net>（只接受 <code>pangxu.net</code> 这个主机名）

这是一个零依赖、可直接静态部署的单页交互仿真实验台：拖动参数，电路图、示波器、Bode 图、工作点解读和七点测试表会依据同一个数学模型实时刷新。页面内的“实验档案”按照作业4要求分为五部分：选用 AI 工具、设计过程、设计结果、调参测试、设计结论。

---

## 一、直接部署

### 1. 域名要求

- 必须部署在 **<code>pangxu.net</code>**（apex 根域名）上；不能是 <code>www.pangxu.net</code>、<code>*.pages.dev</code>、<code>*.netlify.app</code>、<code>*.github.io</code>、预览域名、<code>localhost</code> 或 <code>file://</code>。
- 请为 <code>www.pangxu.net</code> 配置 301 跳转到 <code>https://pangxu.net/</code>，不要直接开放 www 访问。
- 把本目录全部文件放到站点根目录即可，页面内全部使用相对路径，不需要构建步骤。
- 建议启用 HTTPS。

### 2. GitHub Pages

1. 新建仓库并上传本目录全部文件（包含 <code>CNAME</code>）。
2. Settings → Pages → Build and deployment 选择从分支根目录发布。
3. Custom domain 填 <code>pangxu.net</code>，勾选 Enforce HTTPS。
4. DNS 按 GitHub Pages 文档配置 apex 的 A/AAAA 记录（或 ALIAS/ANAME）。
5. 可选：把仓库设为 **Private**。注意 GitHub Pages 对私有仓库的公开站点仍可被访问；域名锁只影响站点副本是否能在别的域名下启动，不能限制访问者保存网页资源（见第五节）。

### 3. Cloudflare Pages / Netlify / Vercel

1. 把本目录作为静态站点上传或连接仓库，构建命令留空，输出目录为站点根目录（<code>/</code>）。
2. 在托管平台绑定自定义域名 <code>pangxu.net</code>，并把 <code>www.pangxu.net</code> 301 重定向到 apex。
3. 根目录的 <code>_headers</code> 会被 Cloudflare Pages / Netlify 识别，附加 <code>X-Frame-Options: DENY</code>、<code>frame-ancestors 'none'</code>、<code>X-Robots-Tag: noindex</code> 等响应头。GitHub Pages 会忽略该文件，但页面内的域名检查与 iframe 检查仍然生效。

### 4. 本地预览为什么打不开

打开 <code>index.html</code>（<code>file://</code>）或访问 <code>http://localhost</code> 看到“此实验台只在 pangxu.net 运行”是**预期行为**，不是页面损坏。

锁定版想在本机调试，可任选其一：

- 把 <code>pangxu.net</code> 指到本机：在 hosts 文件中加入 <code>127.0.0.1 pangxu.net</code>，用 80 端口启动静态服务器后访问 <code>http://pangxu.net/</code>；
- 使用 Chromium/Edge 的启动参数 <code>--host-resolver-rules="MAP pangxu.net 127.0.0.1"</code>，再访问对应端口。

另外，作者单独保存了一份**没有域名限制的维护副本**，用于本地开发/应急预览；它不在本目录内，也不参与部署。请不要把它放进本目录或上传到公开仓库。

### 5. 部署后自检

- 访问 <code>https://pangxu.net/</code>：实验台正常显示，页头右侧显示 <code>pangxu.net</code> 徽标。
- 访问 <code>https://www.pangxu.net/</code>：应被 301 到 apex；即使不跳转，也应显示拒绝页。
- 把任一文件复制到别的域名、用 <code>file://</code> 打开，或用 iframe 嵌入：应只显示拒绝页，不启动仿真。
- 断网后刷新：页面仍能运行（无外部依赖）。

---

## 二、文件结构

~~~text
作业4_电子技术课程设计_交互仿真/
├── index.html                   页面结构、SVG 原理图、内联域名守卫、拒绝页
├── assets/
│   ├── css/style.css            完整视觉系统与响应式布局
│   └── js/
│       ├── model.js             纯函数数学模型（设计量 + 频响）
│       └── app.js               交互、SVG 标注、Canvas 示波器/Bode、测试表、CSV
├── tests/model.test.cjs         数值模型单元测试（Node.js，8 项检查）
├── favicon.svg
├── CNAME                        GitHub Pages 自定义域名：pangxu.net
├── _headers                     Cloudflare Pages / Netlify 安全响应头
├── robots.txt                   禁止搜索引擎索引
├── package.json                 仅用于 npm test，不影响静态部署
└── README.md
~~~

---

## 三、页面功能

| 区块 | 功能 |
|---|---|
| 首屏 | 实时工作点：当前增益、线性倍数、相移、f₀、f₋₃dB、Q、K |
| 01 电路原理图 | 等值 RC Sallen–Key 拓扑，SVG 中 R、C、Rg、K、输入频率/幅值随参数实时更新；Rf/Rg 增益网络单独着色 |
| 附 原理与步骤 | 三行公式推导 + 四步实验法 + 公式卡片 |
| 02 参数调节 | 输入频率 1 Hz–2 MHz（对数）、输入幅值 0.10–2.00 Vp、R（E24，1 kΩ–100 kΩ）、C（E12，1 nF–100 nF）、K（1.000–2.500）；3 个 K 预设、4 个频率快捷跳转、一键恢复默认 |
| 03 实时示波器 | 输入/输出同轴显示 2 个周期，慢放扫描光标与通道亮点；暂停/继续；Vpp、增益 dB、线性倍数、相移、相位滞后条 |
| 04 频率特性 | 幅频/相频 Bode 图（1 Hz–2 MHz 对数频率，−60…+20 dB，0…−180°）；f₀ 与当前频率标记；悬停读取任意频点；工作点解读、归一化频率、阻尼比、谐振峰提示、核心公式 |
| 05 调参测试 | 0.1/0.25/0.5/1/2/5/10 倍 f₀ 的七点自动计算；点击行载入频率；动态结论；导出带 BOM 的 UTF-8 CSV |
| 实验档案 | 选用 AI 工具 / 设计过程 / 设计结果 / 调参测试 / 设计结论；桌面端页签可键盘切换，手机端可横向滑动并自动把当前页签滚入视野 |

可访问性与体验：滑块带有 label 和动态 aria-valuetext；页签支持 ← →、Home、End；表格行支持 Enter/空格载入；当系统启用“减少动态效果”时，扫描光标默认暂停；所有交互都有键盘焦点样式。

---

## 四、数学模型

等值 RC Sallen–Key 低通，运放接成同相放大器，增益 K = 1 + Rf/Rg（Rf 固定 10 kΩ）：

~~~text
H(s) = K / [1 + (3 − K)·R·C·s + (R·C·s)²]

f₀ = 1 / (2πRC)        Q = 1 / (3 − K)        ζ = (3 − K) / 2

|H(jf)| = K / sqrt[(1 − u²)² + (u(3 − K))²]        φ = −atan2[u(3 − K), 1 − u²]        u = f / f₀
~~~

- K < 3 才稳定；界面将 K 限制在 1.000–2.500，对应 Q = 0.5–2.0，远离自激边界。
- K = 3 − √2 ≈ 1.586 时为巴特沃斯最大平坦响应（Q = 1/√2，f₋₃dB = f₀）。
- K > 1.586 后出现谐振峰；K = 2.500 时 fr ≈ 0.9354 f₀，峰值增益约 ×5.164。
- f₋₃dB 由 u⁴ + ((3−K)² − 2)u² − 1 = 0 的正根给出。
- 模型假设：理想运放、±15 V 双电源、小信号线性。最坏情况 K = 2.500、A = 2.00 Vp 时峰值输出约 10.33 Vp，仍在电源轨内；未模拟增益带宽积、压摆率、输出饱和、容差与温漂。

默认状态（R = 10 kΩ，C = 10 nF，K = 1.586，A = 1.00 Vp，f = f₀）：

| 量 | 数值 |
|---|---|
| f₀ | 1.592 kHz（1591.549 Hz） |
| f₋₃dB | 1.592 kHz（1591.790 Hz） |
| Q | 0.707 |
| 通带增益 | +4.006 dB |
| f₀ 处增益 | +0.997 dB（×1.122） |
| f₀ 处相移 | −90.0° |
| 输出峰峰值 | 2.243 V |
| Rg | 17.06 kΩ |

完整的调参测试数据（改变 K、R、C、A 以及七点扫频）见页面“实验档案 → 调参测试”，也可以在实验台里实时复现并用 CSV 导出。

---

## 五、访问限制、复制与安全说明

本交付版实现了以下约束：

1. **HTML 头部内联守卫**：在解析任何页面内容前检查主机名与是否被 iframe 嵌入，不通过就立即显示拒绝页并隐藏实验台；即使只拿走 index.html，也会看到拒绝提示。
2. **应用入口二次校验**：<code>app.js</code> 启动时再次检查主机名必须严格等于 <code>pangxu.net</code>，且 <code>window.top === window.self</code>；随后还要求内联守卫已写入成功标记，否则直接返回，不初始化任何画布、滑块或计算。
3. **禁止 iframe 嵌入**：页面被其他站点用 iframe 引用时同样拒绝启动；响应头 <code>_headers</code> 另外声明 <code>X-Frame-Options: DENY</code> 与 <code>frame-ancestors 'none'</code>。
4. **只交付锁定版**：本目录不含关闭域名限制的开关、参数或构建产物；无域名限制的维护副本由作者保存在仓库/部署目录之外，不随站点发布。
5. **零远程依赖**：没有 CDN、外部字体、统计脚本、图片外链或后端接口；页面数据不离开浏览器。

需要明确的边界（重要）：

- 这是**纯静态前端**。域名守卫能够阻止交付副本在非授权域名上直接运行，也能阻止普通 iframe 盗链；但它不能从技术上绝对禁止他人在 <code>pangxu.net</code> 正常访问时保存已渲染的页面、截图或提取静态资源后自行绕过检查。
- 如果要求“只有能访问私有仓库的人才能拿到或运行完整版本”，正确做法是：**私有仓库 + 受身份验证保护的托管/服务端访问控制**（例如 Cloudflare Access、带登录的服务器、签名 URL 等），并只发布锁定构建。不要把无域名限制的副本提交到公开仓库。
- 仓库应保持 Private；公开仓库时，任何访问者都能取得前端源码并自行移除域名检查。
- 页面已设置 <code>noindex, nofollow</code> 与 <code>robots.txt</code>，避免被搜索引擎收录，但这不属于访问控制。

---

## 六、测试

模型单元测试不需要安装依赖：

~~~bash
node tests/model.test.cjs
# 或
npm test
~~~

当前版本 8 项检查全部通过，覆盖：默认工作点、巴特沃斯条件、K = 1 临界阻尼、K = 2.500 谐振峰、低频/高频渐近行为、幅值线性缩放、R/C 缩放 f₀ 而不改变 Q、f₀ 两端范围以及 ±15 V 轨内峰值余量。

浏览器验收已覆盖（Chromium/Edge 无头模式，1440 px 桌面、768 px 平板、390 px 手机）：

- 授权域名 <code>pangxu.net</code>：正常加载，控制台零错误；
- <code>127.0.0.1</code>、<code>www.pangxu.net</code>、<code>file://</code>、跨站 iframe：全部进入拒绝页且不初始化应用；
- 滑块、K 预设、频率跳转、表格行载入、暂停/继续、CSV 导出、Bode 悬停、五个报告页签及键盘切换；
- 页面无横向溢出（表格与电路图在各自容器内横向滚动并显示滑动提示）；
- 页头、工作台左右两列、Bode 与工作点卡片、测试表与说明卡片的高度对齐与响应式断点。

---

## 七、作业对应关系与 AI 工具

| 作业4要求 | 页面中的实现位置 |
|---|---|
| 选用 AI 工具 | 实验档案 → 选用 AI 工具；实现由 DeepSeek 编程智能体辅助完成 |
| 设计过程 | 实验档案 → 设计过程（选题、传递函数、参数范围、交互架构、部署与访问限制） |
| 设计结果 | 页面本体 + 实验档案 → 设计结果 |
| 调参测试 | 实验台参数调节 + 实时示波器 + 七点测试表 + 实验档案 → 调参测试 + CSV 导出 |
| 设计结论 | 实验档案 → 设计结论 |
| 电路图 / 原理 / 步骤 / 波形 / 参数调节 / 测试说明 | 工作台 01–05 区块与“原理与步骤”卡片 |

AI 使用声明：DeepSeek 编程智能体（DeepSeek Harness）用于需求拆解、方案讨论、代码实现、自动化测试和文档撰写辅助；传递函数、参数边界与全部关键读数均经过独立复算与测试核对。运行时页面不调用任何 AI 或网络服务。

---

## 八、版本

- v1.0.0 · 2026-12-17 · 首次交付：完整交互实验台、五段式实验档案、域名守卫、数值测试、部署配置。

---

© 2026 pangxu.net · SK·LAB 课程作业。未经许可，请勿复制、转载、公开传播或二次部署。

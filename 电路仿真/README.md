# TTL·LAB｜74LS161 & 74LS194 数字电路交互仿真实验台

> 《电子技术课程设计》作业4 —— 网页版、交互式、动态仿真实验项目  
> 授权运行域名：<https://pangxu.net>（只接受 <code>pangxu.net</code> 这个主机名）

本实验台选择 **74LS161 四位同步二进制计数器** 与 **74LS194 四位双向通用移位寄存器** 作为仿真对象，选题直接来自课程作业3中的 74LS161 功能测试、74LS194 功能测试和 74LS161 十六进制计数器。页面把芯片引脚、控制开关、LED/七段显示、次态说明、十周期时序波形与功能表联动起来，全部计算在浏览器本地完成，零第三方依赖，可直接静态部署。

---

## 一、直接部署

### 1. 域名要求

- 必须部署在 **<code>pangxu.net</code>**（apex 根域名）上；不能是 <code>www.pangxu.net</code>、<code>*.pages.dev</code>、<code>*.netlify.app</code>、<code>*.github.io</code>、预览域名、<code>localhost</code> 或 <code>file://</code>。
- 请为 <code>www.pangxu.net</code> 配置 301 跳转到 <code>https://pangxu.net/</code>，不要直接开放 www 访问。
- 把本目录全部文件放到站点根目录即可，页面内全部使用相对路径，不需要构建步骤。
- 建议启用 HTTPS。

### 2. GitHub Pages

1. 新建仓库并上传本目录全部文件（包含 <code>CNAME</code>、<code>.nojekyll</code>）。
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
├── index.html                   页面结构、两颗芯片的 SVG 功能测试电路、内联域名守卫、拒绝页
├── assets/
│   ├── css/style.css            完整视觉系统、数字实验台组件与响应式布局
│   └── js/
│       ├── model.js             74LS161 / 74LS194 纯逻辑模型
│       └── app.js               输入控制、自动/手动时钟、LED/七段显示、时序波形、功能表联动
├── tests/model.test.cjs         逻辑模型单元测试（Node.js，15 项检查）
├── favicon.svg                  TTL·LAB 方波图标
├── CNAME                        GitHub Pages 自定义域名：pangxu.net
├── _headers                     Cloudflare Pages / Netlify 安全响应头
├── .nojekyll                    关闭 GitHub Pages 的 Jekyll 处理
├── robots.txt                   禁止搜索引擎索引
├── package.json                 仅用于 npm test，不影响静态部署
└── README.md
~~~

---

## 三、页面功能

| 区块 | 内容 |
|---|---|
| 首屏 | 实时显示当前芯片的输出二进制、十进制/十六进制值、时钟源、附属状态（74LS161 为 RCO；74LS194 为工作模式）与下一上升沿动作 |
| 模块切换 | 74LS161 与 74LS194 两块实验面板通过页签切换，状态各自保留，共用输出观测台与时序波形 |
| 74LS161 面板 | 引脚级功能测试电路与开关；CLR、LOAD、ENP、ENT 独立拨动；D3–D0 数据开关；清零 / 置数 1010 / 连续计数 / 保持四个预设；自动时钟 0.5–10 Hz、暂停/继续、单步上升沿 |
| 74LS194 面板 | 引脚级功能测试电路与开关；CLR；S1 S0 四种模式；A–D 并行数据；SR、SL 串行输入；清零 / 置数 1010 / 右移 / 左移 / 保持五个预设；自动时钟、暂停/继续、单步上升沿 |
| 共享观测台 | 四位大号 LED、十六进制七段显示（74LS161）、模式卡片（74LS194）、当前值、RCO 或下一状态、下一步文字说明；十周期时序波形 |
| 时序波形 | 深色 Canvas 波形区：74LS161 显示 CLK、Q0–Q3、RCO；74LS194 显示 CLK、QA–QD。每格为 1 个时钟周期，保存最近 10 个周期，自动与手动共用历史 |
| 功能表 | 74LS161 功能表（含 X/↑ 说明）、16 状态循环条、74LS194 功能表、当前模式卡片；高亮行随输入实时变化 |
| 测试要点 | 74LS161 与 74LS194 各 5 项必测动作 + 逻辑模型自测结果（15/15） |
| 实验档案 | 选用 AI 工具 / 设计过程 / 设计结果 / 调参测试 / 设计结论五个页签，桌面端支持方向键、Home、End，手机端可横向滑动 |

可访问性与体验：所有开关和模式按钮均有文本或 aria-label 与 aria-pressed；滑块带 label 与动态 aria-valuetext；页签使用标准 tab/tabpanel 语义；SVG 原理图带 title/desc 并在状态变化时更新描述；当系统启用“减少动态效果”时，界面过渡动画会关闭（逻辑实验仍可正常单步或自动运行）。

### 逻辑约定

- 电平：<code>1</code> 为高电平，<code>0</code> 为低电平；CLR、LOAD 低有效，ENP、ENT 高有效。
- 74LS161 优先级：CLR（异步清零）→ LOAD（同步置数）→ 计数（ENP=ENT=1）→ 保持；计数与置数只在 CLK 上升沿生效。
- RCO 是组合输出，<code>RCO = ENT · Q3 · Q2 · Q1 · Q0</code>，与时钟无关。
- 74LS194 模式：00 保持；01 右移（QA←SR，QB←QA，QC←QB，QD←QC）；10 左移（QD←SL，QC←QD，QB←QC，QA←QB）；11 并行置数（QA..QD←A..D）。CLR 异步清零优先。
- 模型只模拟理想 TTL 逻辑，不包含传输延迟、竞争冒险、毛刺、建立/保持时间、真实电平阈值与开关抖动。

### 引脚约定

- 74LS161（DIP-16）：1 CLR，2 CLK，3 A（D0），4 B（D1），5 C（D2），6 D（D3），7 ENP，8 GND，9 LOAD，10 ENT，11 QD（Q3），12 QC（Q2），13 QB（Q1），14 QA（Q0），15 RCO，16 VCC。
- 74LS194（DIP-16）：1 CLR，2 SR，3 A，4 B，5 C，6 D，7 SL，8 GND，9 S0，10 S1，11 CLK，12 QA，13 QB，14 QC，15 QD，16 VCC。

---

## 四、开发与测试

模型单元测试不需要安装依赖：

~~~bash
node tests/model.test.cjs
# 或
npm test
~~~

当前版本 15 项检查全部通过，覆盖：74LS161 异步清零优先、同步置数（含使能无效时）、计数与回绕、保持、RCO 的 ENT 门控、位数组转换、函数不修改输入状态；74LS194 清零优先、四种工作模式、右移/左移串行注入、并行置数、状态不被修改。

浏览器验收已覆盖（Chromium/Edge 无头模式，1440 px 桌面、768 px 平板、390 px 手机）：

- 授权域名 <code>pangxu.net</code>：正常加载，控制台零错误；
- <code>127.0.0.1</code>、<code>www.pangxu.net</code>、<code>file://</code>、跨站 iframe：全部进入拒绝页且不初始化应用；
- 74LS161：手动清零、置数 1010、计数 0→F→0、ENP/ENT 保持、RCO 开/关、自动计数与暂停/继续、单步、D 位开关；
- 74LS194：清零、并行置数、右移、左移、保持、自动移位与暂停、单步、模式与数据开关；
- 预设、芯片页签切换、五个实验档案页签及键盘切换、手机端页签自动滚入视野；
- 页面无页面级横向溢出（功能表与原理图在各自容器内横向滚动并显示滑动提示）；
- 两个芯片面板的左右卡片高度对齐、共享观测台左右分区对齐、实验档案内容无溢出。

---

## 五、访问限制、复制与安全说明

本交付版实现了以下约束：

1. **HTML 头部内联守卫**：在解析任何页面内容前检查主机名与是否被 iframe 嵌入，不通过就立即显示拒绝页并隐藏实验台；即使只拿走 index.html，也会看到拒绝提示。
2. **应用入口二次校验**：<code>app.js</code> 启动时再次检查主机名必须严格等于 <code>pangxu.net</code>，且 <code>window.top === window.self</code>；随后还要求内联守卫已写入成功标志，否则直接返回，不初始化任何开关、画布或计算。
3. **禁止 iframe 嵌入**：页面被其他站点用 iframe 引用时同样拒绝启动；响应头 <code>_headers</code> 另外声明 <code>X-Frame-Options: DENY</code> 与 <code>frame-ancestors 'none'</code>。
4. **只交付锁定版**：本目录不含关闭域名限制的开关、参数或构建产物；无域名限制的维护副本由作者保存在仓库/部署目录之外，不随站点发布。
5. **零远程依赖**：没有 CDN、外部字体、统计脚本、图片外链或后端接口；页面数据不离开浏览器。

需要明确的边界（重要）：

- 这是**纯静态前端**。域名守卫能够阻止交付副本在非授权域名上直接运行，也能阻止普通 iframe 盗链；但它不能从技术上绝对禁止他人在 <code>pangxu.net</code> 正常访问时保存已渲染的页面、截图或提取静态资源后自行绕过检查。
- 如果要求“只有能访问私有仓库的人才能拿到或运行完整版本”，正确做法是：**私有仓库 + 受身份验证保护的托管/服务端访问控制**（例如 Cloudflare Access、带登录的服务器、签名 URL 等），并只发布锁定构建。不要把无域名限制的副本提交到公开仓库。
- 仓库应保持 Private；公开仓库时，任何访问者都能取得前端源码并自行移除域名检查。
- 页面已设置 <code>noindex, nofollow</code> 与 <code>robots.txt</code>，避免被搜索引擎收录，但这不属于访问控制。

---

## 六、课程对应与 AI 工具声明

- **课程对应：** 本设计选题来自课程作业3的数字单元电路——74LS161 功能测试、74LS194 功能测试、74LS161 十六进制计数器；功能表、引脚号与测试顺序均按课程材料核对。页面功能表、测试要点与实验档案中的“调参测试”均可直接对应课程中的功能测试记录。
- **AI 工具：** DeepSeek 编程智能体（DeepSeek Harness）用于需求拆解、逻辑建模、代码实现、自动化测试与文档撰写辅助；74LS161/74LS194 的优先级、有效电平、RCO 与移位方向均经过人工复算与 15 项单元测试核对。
- **运行时：** 页面不调用任何 AI 或网络服务。

---

## 七、版本

- v1.0.0 · 2026-12-17 · 选题纠正为课程内 74LS161 / 74LS194 数字单元电路：双芯片交互实验台、时序波形、功能表联动、域名守卫与 15 项逻辑测试。

---

© 2026 pangxu.net · TTL·LAB 课程作业。未经许可，请勿复制、转载、公开传播或二次部署。

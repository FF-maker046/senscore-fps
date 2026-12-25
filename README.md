# SensCore — CS2 专精版 FPS 通用灵敏度中枢

面向 Windows 玩家的本地桌面 FPS 灵敏度调节与标定工具。首版以 **Counter-Strike 2 (CS2)** 深度精校为核心，同时内置 **PSA 7 轮科学找手感向导**、**跨主流 FPS 无损换算** 以及 **Win32 Raw Input / 物理尺量双模式通用标定**（覆盖任意未知 FPS 游戏与鼠标真实 DPI 测量）。

## 核心功能

- **CS2 精调工作台（默认首页）**
  - DPI 400 / 800 / 1600 / 3200 无损保持 eDPI 速切，灵敏度滑块与 ±0.01 / ±0.05 微调
  - **像素跳格检测**：根据实际渲染分辨率与水平 FOV 判定 `deg/pixel` 与 `pixels/count`
  - **4:3 / 16:10 拉伸与 `m_yaw` 深度对比**：实时计算拉伸倍率、`visual_match_m_yaw`（4:3→16:9 为 `0.0165`）及物理 `cm/360°` 影响
  - **全倍镜精校表**：完整覆盖 AWP 1x/2x、SSG 08 1x/2x、AUG/SG553、连狙 1x/2x；一键切换 0% MDH（`0.818933`）、经典 `1.0`、100% MDV（`0.9318`）、100% MDH 与自定义模式
  - **SVG 鼠标垫 360° 标尺**：按真实垫宽比例显示行程与职业选手参考刻度
  - **安全 cfg 工具**：一键复制控制台命令与 `autoexec.cfg` 片段；自动只读检测本机 CS2 `cfg` 目录并导入当前参数；仅导出独立文件 `senscore_cs2.cfg`，**绝不覆写你的 `autoexec.cfg`**
- **PSA 7 轮科学找手感向导**
  - 支持从鼠标垫宽度、当前 CS2 参数或 Raw Input 实扫 360° 初始化
  - 7 轮二分收敛算法、逐轮高低敏大卡片与 CS2 命令一键复制、撤销上一步、SVG 收敛曲线图、结果一键应用回 CS2 工作台
- **跨游戏无损换算**
  - 支持 CS2、无畏契约 (Valorant)、彩虹六号：围攻 (R6S)、Apex Legends、守望先锋 2 (OW2)、使命召唤 (COD)、Quake/Source/Aim Lab/KovaaK's、三角洲行动（参考基准）以及自定义标定游戏
  - 支持 `cm/360°`、`MDH 0%`、`MDH 100%`、`MDV 100%` 四种匹配准则，跨 DPI、自定义纵横比/FOV 及 R6S `MultiplierUnit`（`0.02` / `0.002`）
- **任意游戏标定 & 真 DPI 校准**
  - **Windows Raw Input 实时标定**：后台只读捕获鼠标相对位移（全局热键 `F8` 或页面按钮启停），免量尺反推真实 `cm/360°` 与隐藏 `yaw`
  - **物理尺量保底标定**：输入水平转 90° / 180° / 360° 的实测厘米数，同样精准反推并可保存为自定义游戏（适配 Vanguard 等内核反作弊隔离 Raw Input 的场景）
  - **鼠标真实有效 DPI 校准**：沿尺拖动已知厘米数，测算鼠标真实 DPI 与偏差
- **个人手感库 & 全游戏总表**
  - 保存多套手感档位并一键激活加载，自动生成所有内置与自定义游戏的参数对照矩阵

## 安全与零反作弊风险声明

- 仅使用 Windows 官方只读 API（`RegisterRawInputDevices` 读取原始位移、`CreateToolhelp32Snapshot` 查询进程名）
- **不注入 DLL、不读写游戏内存、不拦截或篡改任何输入、不擅自修改受保护游戏文件**
- CS2 配置导出仅生成独立的 `senscore_cs2.cfg`，需你在控制台输入 `exec senscore_cs2` 或在 Steam 启动项添加 `+exec senscore_cs2` 后生效

## 环境要求与运行方式

- Windows 10/11（64-bit）
- Python 3.12+（需已安装 `fastapi`、`uvicorn`、`pydantic`）
- Microsoft Edge（用于独立桌面应用窗口模式；未检测到时自动回退默认浏览器）

### 启动

- 双击 **`启动FPS灵敏度助手(无黑框).vbs`**（推荐，无控制台黑框）
- 或双击 **`启动FPS灵敏度助手.bat`**
- 或命令行运行：
  ```powershell
  py -3.12 app.py
  ```

### 运行测试

```powershell
py -3.12 -m unittest discover -s tests -v
```

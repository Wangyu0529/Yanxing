# 燕行

燕行是一套本地优先的训练、饮食和健康记录工具，包含离线网页端和原生 iPhone 端。它适合记录体重、腰围、睡眠、饮食、分化力量训练和跑步，也可以读取 Apple 健康中的运动与心肺数据。

## 功能

- 网页端记录体重、腰围、睡眠、饮食、训练和恢复情况
- 推、拉、腿、轻松跑、耐力跑与休息日计划
- 餐食支持文字、拍照和手动热量、蛋白质估算
- iPhone 端读取 Apple Watch 同步的步数、睡眠、心率、训练、VO₂max、HRV、睡眠呼吸和运动心率曲线
- iCloud 只交换餐食清单与估算结果，健康摘要保存在手机本地
- 纯本地网页服务，无账号系统、统计脚本或内置云端后端

## 网页端使用

需要 macOS 或 Linux 上的 Python 3。进入仓库目录运行：

```sh
python3 server.py --open
```

浏览器打开后即可记录。记录保存在本机的 `我的餐照/` 和浏览器 IndexedDB 中。首次启动会载入仓库内 `demo/history.json` 的合成示例数据，删除示例记录后可以直接使用。

## iPhone 端使用

1. 用 Xcode 打开 `ios/Yanxing.xcodeproj`。
2. 在 Target 的 Signing & Capabilities 中选择自己的 Apple Team，设置一个唯一的 Bundle Identifier，并保留 HealthKit 能力。
3. 连接开启开发者模式的 iPhone，按 Run 安装。
4. 首次打开时按需要授权 Apple 健康、通知、相机和照片。到「趋势 → 心肺与恢复」确认新增心肺指标。

个人 Apple 账号的真机签名通常只有短期有效期。这个仓库不提供签名后的 App，也不包含任何开发者账号信息。

## 餐食同步

在 iPhone 的「设置 → 餐食自动同步」选择 iCloud Drive 中名为「燕行餐食」的文件夹。Mac 端可以检查同步状态：

```sh
python3 tools/phone_sync.py --status
```

餐食照片和文字会写入待分析清单。热量与蛋白质可以在网页中手填，也可以使用你自己的分析工具写入结果文件，再通过网页或 iPhone 取回。项目本身不提供托管的营养分析 API。

## 测试

Python 测试只使用临时目录：

```sh
python3 -m unittest discover -s tests -p 'test*.py'
```

网页回归测试需要 Node.js、`playwright-core` 和可用的 Chromium。Swift 算法测试可在 Xcode 工具链中编译运行。

## 隐私

健康数据只在 iPhone 本地处理。启用餐食同步后，只有餐次文字、可选照片和估算结果会进入用户主动选择的 iCloud 文件夹。仓库中的历史记录是合成演示数据，不包含真实餐照、体重、健康摘要或签名文件。

## 许可

代码按 MIT License 发布。网页依赖的第三方许可信息见 `web/LICENSES.txt`。

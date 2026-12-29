# GymHack 健康同步

**[下载已签名的 iPhone 快捷指令](https://raw.githubusercontent.com/troyremix/GymHack/6914245a30ff2caacdb43dae3301519d5f291fa8/public/GymHack%20%E5%81%A5%E5%BA%B7%E5%90%8C%E6%AD%A5.shortcut)** · [打开 GymHack 生成配对密钥](https://gymhack-journal.vernalbarge4.chatgpt.site/#health-sync)

## 旧指令只询问了步数权限

请换用上方的第 2 版。旧指令无法从步数还原体重、静息心率或心肺适能。无需删除日志或清除网站数据。

1. 之前保存的配对密钥可以直接用。否则在「快捷指令」点旧指令右上角的「…」，只在自己的 iPhone 上复制首项「文本」里的密钥。请勿分享截图或已配对的文件。若旧指令已删除且没有密钥，可在「每日同步 → 重新配对」确认生成新密钥。
2. 下载并打开新版，同名时选「替换」，按提示粘贴密钥。解锁后手动运行一次。仅允许读取体重、静息心率和心肺适能，若提示读取步数请拒绝。
3. 回到「每日同步」点「刷新」。若已设个人自动化，确认它引用的是刚替换的指令。若显示拦截了其他类型，在编辑器中检查三处「查找健康样本」的「类型」是否依次是体重、静息心率和心肺适能（最大摄氧量）。每处都保留「开始日期」筛选。

## 在 iPhone 上首次导入

1. 在 GymHack 的「健康 → 每日同步」点「生成配对密钥」，再点「复制密钥并下载快捷指令」。如已下载，用「复制配对密钥」即可。密钥只在这次配对页面提供，丢失时可重新配对。
2. 轻点 **GymHack 健康同步.shortcut**，按导入问题粘贴一次密钥，完成添加。若 Safari 仅保存了文件，在下载列表或「文件 → 下载项」中点开。无需手动添加动作、设置网址或填写 JSON。
3. 解锁 iPhone 并运行一次。允许读取体重、静息心率和心肺适能（VO₂ max），并允许把数据发送到 `gymhack-health-in.vernalbarge4.chatgpt.site`。回到 GymHack 点「刷新」核对。授权由 iOS 控制，已配对的指令含有密钥，请勿分享。

若跳过导入问题，可在快捷指令的首个「文本」动作里粘贴密钥。已有同名指令时请确认运行的是新导入的版本。密钥从未放进下载文件、网址或代码仓库。仅在 iPhone 上粘贴，勿向其他人提供。

## 每天运行一次

在「快捷指令 → 自动化」点 +，选「特定时间 → 每天 → 立即运行」，指定「GymHack 健康同步」。若只显示「新建空白自动化」，添加「运行快捷指令」再选择这条指令。旧版系统可关闭「运行前询问」。iOS 要求在本机设置触发时间，文件本身不能开启个人自动化。

建议选称重后、经常使用手机的时间。锁屏时健康数据可能不可读，可在解锁后重试，重复发送不会多记。若之前已经配置过每天运行，改为选中刚导入的指令即可。

## 按体重自动调整饮食目标

在「自动计算」里填好个人资料，勾选「按最新体重自动更新营养目标」后应用。若已有的测量早于刚保存的资料，可点「使用健康记录」核对后应用。使用手动目标时不会自动修改。

## 如何核对

- **已收到健康样本** 表示接收成功。写入 0 项且显示保留已有值时，通常是刚运行过，或同一天有手动记录。每项按实际测量日期保存。VO₂ max 很久没更新时不会重复添加。日期精确到秒时，新自动样本可以更新同日较早的自动样本。只填日期时按日去重。手动修改、文件确认值以及删除标记均保留。
- 第 2 版对每个指标分别查询最近 3650 天内的最新一项。手机先核对实际样本类型，通过后才取数值、单位和测量时间。误选其他类型时只发固定错误标记，不发送对应的样本内容。服务器再次检查类型和单位。漏掉多天可用「健康 → 导入数据」导入 Apple 健康导出包。每日同步不上传原始导出包或照片，也不回写 Apple 健康。
- 体重在最近 30 天内且不早于当前资料和最新健康体重时，可以重算五项目标。单次变化超过 10% 或超出估算范围时，先保存测量值，保留原目标。可到营养目标里核对并手动采用。此前的目标不变。
- **已连接，未写入** 表示密钥有效。只询问步数权限时按上方步骤更换文件。其他情况可先解锁手机，点「重试」，返回后点「刷新」。旧版失败的样本不会自动补发。若提示未收到数据，请检查「健康」的读取权限。
- 每项单独核对数值、单位和测量时间。支持中文和英文的日期时间、带时区的 ISO 8601 以及常见健康单位。日期缺失、先后顺序不明确、测量时间晚于现在或单位冲突时，会保留其他有效项。请优先使用文末的无歧义日期格式。
- 仅在私人配对状态中保留最近一次失败的指标名、原因代码和格式类别（数字、文字、分隔符），不保存失败的原始内容。下一次有效请求会替换状态。按配对时的设备时区判断日期，长时间跨时区时可在新时区重新配对。重新配对会立即使旧密钥失效。解除配对仅停止授权，不删除记录，还可在手机上停用自动化。
- 若提示密钥无效，检查标头是否只含新配对密钥，无引号、前缀或空格。网页关闭不会影响服务端接收。若 App 看不到更新，联网后重新打开或点「刷新」。

## 关于下载文件

此版本使用 [Shortcuty](https://github.com/Shortcuty/Signing-Server-API-Documentation) 对已公开的空白模板做一次签名。签名服务不参与安装后的同步。已逐项核对签名归档中的 55 个动作和唯一的配对问题，确认为原始模板内容。iOS 会在导入时检查签名。当前环境未连接实体 iPhone。

- [生成脚本](build_shortcut.py) 与 [空白模板](GymHack-template.plist) 不含用户密钥。仅下载页面顶部的已签名文件即可。
- 下载大小为 26,627 字节。SHA-256 为 `364d02b5f083d1e02c37d332c48af31b5e5dea570fd9779124cb6d555daf8dbb`。
- 维护者可运行 `python3 integrations/iphone/verify_download.py`，在安装了 Python 包 `lzfse` 的环境中加 `--inspect` 可比较文件内的动作和模板。

<details>
<summary>可选的手动配置及自行签名方法</summary>

## iPhone 配置

1. 添加 3 个独立的「查找健康样本」，依次选择体重、静息心率、心肺适能（最大摄氧量）。每项按「开始日期」从新到旧，限制 1 个结果。保留「开始日期」条件，设为过去 3650 天，关闭填充缺失值。体重选公斤。可以将每个输出变量重命名为对应指标，便于下文选择。没有的指标可以跳过。
2. 添加「获取 URL 内容」，将地址设为 `https://gymhack-health-in.vernalbarge4.chatgpt.site/sync`。展开选项，方法选 `POST`，请求体选 `JSON`。在「标头」添加名称 `X-GymHack-Key`，把配对密钥粘贴到值栏。不要把密钥放到 URL、请求体、截图或公开仓库中。
3. JSON 请求体的每个字段选「文本」。点变量按钮选择对应「查找健康样本」的魔法变量，点该变量指定要取的属性。数值字段取「值」，日期字段取「开始日期」，选 ISO 8601 并包含时间和时区，或用自定格式 `yyyy-MM-dd HH:mm:ss`。如果无法直接设置格式，在查找后插入「获取健康样本的详细信息」取开始日期，再用「格式化日期」并插入其结果。不要用当前时间替代测量时间。

| 字段           | 魔法变量                |
| -------------- | ----------------------- |
| `bodyMass`     | 体重的值，kg            |
| `bodyMassDate` | 体重的开始日期          |
| `rhr`          | 静息心率的值，次/分     |
| `rhrDate`      | 静息心率的开始日期      |
| `vo2`          | 心肺适能的值，mL/kg/min |
| `vo2Date`      | 心肺适能的开始日期      |

无相应数据时可省略该组字段。只有磅数时另加 `bodyMassUnit`，填 `lb`。也可以按相同规则添加 `hrv`、`hrvDate`（SDNN 毫秒）或 `bodyFat`、`bodyFatDate`（百分数，如 21.5）。以下为格式示意，请用变量替换值。

```json
{
  "bodyMass": 72.3,
  "bodyMassDate": "2026-01-11 07:15:03",
  "rhr": 58,
  "rhrDate": "2026-01-11 10:05:00",
  "vo2": 43.2,
  "vo2Date": "2026-01-05 15:40:10"
}
```

## 可选的 Mac 空白模板

如果有登录 iCloud 的 Mac，可用 Apple 的 `shortcuts sign` 给[空白模板](GymHack-template.plist)签名。模板由 [build_shortcut.py](build_shortcut.py) 生成，未写入任何配对密钥或健康数据。签名时 Apple 会接收空白模板进行验证。无需把 iCloud 凭据提供给任何人。自行签名仅用于维护或修改模板，正常安装使用页面顶部已签名的文件。

在 Mac「终端」运行以下命令，只下载空白模板、检查格式、调用系统签名工具并在访达中选中签名后的文件。签名前可用 `plutil -p` 查看模板。

```sh
folder="$(mktemp -d)" &&
curl --fail --silent --show-error --location 'https://raw.githubusercontent.com/troyremix/GymHack/main/integrations/iphone/GymHack-template.plist' --output "$folder/template.shortcut" &&
plutil -lint "$folder/template.shortcut" &&
shortcuts sign --mode anyone --input "$folder/template.shortcut" --output "$folder/GymHack.shortcut" &&
open -R "$folder/GymHack.shortcut"
```

把选中的 `GymHack.shortcut` 用隔空投送发到 iPhone 后打开，按导入提示填配对密钥，或在指令顶部的第一个「文本」里粘贴。检查三个样本类型、排序、标头、单位和接收地址，将指令名称设为「GymHack 健康同步」。不要分享已经配对的指令。仍需手动试运行和设置每日触发器。

</details>

## 服务边界

`receiver.mjs` 作为独立无状态 Worker 部署，只接受 `POST /sync`、JSON 和 8 KiB 以内的请求，构造全新请求转给固定的私人写入接口。无数据库、照片桶、任意 URL 代理、浏览器登录转发或正文日志。只把通用状态返回给手机。托管密钥 `JOURNAL_SERVICE_TOKEN` 只在服务器端配置，用于固定私人站点的服务访问。严禁把它交给手机。私人站点根据配对密钥摘要查找所属账号，忽略其他身份来源，限定健康字段，并在同一事务中保存数据和目标。只有登录后的所有者能创建、撤销配对或查看计数。

Apple 参考资料包括[新建快捷指令](https://support.apple.com/zh-cn/guide/shortcuts/apda283236d7/ios)、[发送网络请求](https://support.apple.com/zh-cn/guide/shortcuts/apd58d46713f/ios)、[启用个人自动化](https://support.apple.com/zh-cn/guide/shortcuts/apd602971e63/ios)、[健康数据库受锁屏限制](https://developer.apple.com/documentation/healthkit/hkerror/code/errordatabaseinaccessible)和 [Mac 签名工具](https://support.apple.com/guide/shortcuts-mac/run-shortcuts-from-the-command-line-apd455c82f02/mac)。

import "../scripts/sites-env.mjs"
import { test as base, expect } from "@playwright/test"
import { createHash, randomUUID } from "node:crypto"
import { readFile, mkdir } from "node:fs/promises"
import { resolve, extname, sep } from "node:path"
import sharp from "sharp"
import { zipSync, strToU8 } from "fflate"
import { createWorker } from "./production.mjs"

// Use an isolated in-memory Worker and synthetic test data. The tests do not
// contact the live Site, use login credentials or require a web server.
const origin = "https://gymhack.example"
const assets = resolve("dist/client")
const mime = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".shortcut": "application/octet-stream",
}
const button = (page, name) => page.getByRole("button", { name, exact: true })
const dialog = (page) => page.getByRole("dialog")
async function frame(page, info, name) {
  await page.evaluate(() => document.fonts.ready)
  await mkdir("outputs/ui", { recursive: true })
  const screenshot = await page.screenshot({
    path: "outputs/ui/" + info.project.name + "-" + name + ".png",
    animations: "disabled",
  })
  const overflow = await page.evaluate(() => {
    const root = document.documentElement
    return {
      page: Math.max(0, root.scrollWidth - root.clientWidth),
      panel: [...document.querySelectorAll("dialog[open] .panel-body")].map(
        (x) => x.scrollWidth - x.clientWidth,
      ),
    }
  })
  expect(overflow.page).toBeLessThanOrEqual(1)
  expect(Math.max(0, ...overflow.panel), name + " dialog overflow").toBeLessThanOrEqual(1)
  return screenshot
}
const openTab = async (page, name) => {
  await page.getByRole("navigation").getByRole("button", { name, exact: true }).click()
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
}
// Wait for WebKit's in-flight status refreshes before disposing Miniflare.
// A fire-and-forget page close can otherwise break the next test's setup.
const test = base.extend({
  journal: async ({ page }, use) => {
    const worker = await createWorker()
    try {
      await use(worker)
    } finally {
      try {
        await page.unrouteAll({ behavior: "wait" })
      } finally {
        await worker.dispose()
      }
    }
  },
})
test.beforeEach(async ({ page, journal: worker }) => {
  const errors = []
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 220)))
  page.on("console", (m) => {
    if (m.type() === "error") console.warn(m.text().slice(0, 220))
  })
  // WebKit also routes blob: resource requests, which must be decoded
  // by the browser itself. Intercept only network requests.
  await page.route(/^https?:\/\//, async (r) => {
    const req = r.request(),
      url = new URL(req.url())
    if (url.origin !== origin) return r.abort()
    if (url.pathname === "/" || url.pathname.startsWith("/api/")) {
      const headers = { ...req.headers(), "oai-authenticated-user-id": "synthetic-owner" }
      delete headers["accept-encoding"]
      const res = await worker.dispatchFetch(url.href, {
        method: req.method(),
        headers,
        body: req.postDataBuffer() || undefined,
      })
      const out = Object.fromEntries(res.headers.entries())
      delete out["content-encoding"]
      delete out["content-length"]
      return r.fulfill({ status: res.status, headers: out, body: Buffer.from(await res.arrayBuffer()) })
    }
    const path = resolve(assets, "." + decodeURIComponent(url.pathname))
    if (!path.startsWith(assets + sep)) return r.abort()
    const body = await readFile(path).catch(() => null)
    if (!body) console.warn("Missing test asset", url.pathname.slice(0, 100))
    return body
      ? r.fulfill({ body, contentType: mime[extname(path)] || "application/octet-stream" })
      : r.fulfill({ status: 404 })
  })
  await page.goto(origin)
  await expect(page.getByText("已同步", { exact: true })).toBeAttached({ timeout: 15000 })
  expect(errors).toEqual([])
})
// Every entry starts in a draft and needs a separate confirmation, including
// when the parser recognizes the whole input on the first keystroke or paste.
async function quickPreview(page, text) {
  await button(page, "文字快记").click()
  const panel = dialog(page)
  await expect(panel).toHaveAccessibleName("文字快记")
  const input = panel.getByRole("textbox", { name: "训练内容", exact: true })
  await expect(input).toBeFocused()
  await input.fill(text)
  await expect(panel.locator(".quick-result")).toBeVisible()
  return panel
}
async function confirmQuick(page, action = "确认记录") {
  const panel = dialog(page)
  await button(panel, action).click()
  await expect(panel).toHaveCount(0)
}
async function recordQuick(page, text, action) {
  await quickPreview(page, text)
  await confirmQuick(page, action)
}
async function checkTrainingControls(scope) {
  await expect(scope.getByText(/语音记录|麦克风|连续跟练|重新说|改次数|余力/)).toHaveCount(0)
  await expect(scope.locator(".lucide-mic, .reserve-btn")).toHaveCount(0)
}

test("leg press keeps 倒蹬 across quick entry, grouping, suggestions, edits and reload", async ({
  page,
}, info) => {
  const panel = await quickPreview(page, "倒蹬 87.5×8")
  await expect(panel.locator(".quick-result .line b")).toHaveText("倒蹬")
  await frame(page, info, "leg-press-preview")
  await confirmQuick(page)
  const row = page.locator(".workout-row")
  const best = page.locator(".best-feature > span")
  await expect(page.locator(".rest-strip")).toContainText("倒蹬")
  await expect(best).toHaveText("倒蹬")
  await expect(row).toContainText("倒蹬")
  await expect(row).not.toContainText("腿举")
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  await page.reload()
  await expect(row).toContainText("倒蹬")
  await expect(best).toHaveText("倒蹬")
  await row.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }))
  await frame(page, info, "leg-press-log")
  await row.click()
  await button(page, "再记一组").click()
  const exercise = panel.getByPlaceholder("搜索动作，或输入自定义名称")
  await expect(exercise).toHaveValue("倒蹬")
  await expect(panel.getByLabel("重量", { exact: true })).toHaveValue("87.5")
  await button(panel, "关闭").click()
  await button(page, "手动记录").click()
  await exercise.fill("倒蹬")
  await button(panel, "倒蹬").click()
  await expect(exercise).toHaveValue("倒蹬")
  await button(panel, "保存训练").click()
  await expect(row).toHaveCount(1)
  await expect(row).toContainText("2 组")
  await expect(page.locator(".volume-tag")).toContainText("1400 kg")
  await expect(button(page, "个人纪录")).toContainText("1 个动作")
  await page.locator(".workout-entry .line-button").first().click()
  await expect(exercise).toHaveValue("倒蹬")
  await button(panel, "关闭").click()
})
test("a prior normalized leg press uses the Dot label without rewriting that workout", async ({
  page,
  journal: worker,
}) => {
  const db = await worker.getD1Database("DB")
  const owner = createHash("sha256").update("gymhack:synthetic-owner").digest("hex")
  const date = await page.evaluate(() =>
    new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10),
  )
  const id = randomUUID()
  const entries = [
    {
      id: "benchmarks",
      kind: "benchmarks",
      source: "Dot",
      date: "2025-05-12",
      items: [{ name: "倒蹬", kg: 65, date: "2025-05-12" }],
    },
    { id, kind: "workout", date, name: "腿举", kg: 85, sets: 1, reps: 8, unit: "次" },
  ]
  await db.batch(
    entries.map((e) =>
      db
        .prepare("INSERT INTO entries(owner,id,rev,payload) VALUES (?,?,?,?)")
        .bind(owner, e.id, Date.now() + "-" + randomUUID(), JSON.stringify({ created: Date.now(), ...e })),
    ),
  )
  await page.reload()
  const row = page.locator(".workout-row")
  await expect(row).toContainText("倒蹬")
  await expect(row).toContainText("新高")
  await expect(page.locator(".best-feature > span")).toHaveText("倒蹬")
  const panel = await quickPreview(page, "再来一组")
  await expect(panel.locator(".quick-result .line b")).toHaveText("倒蹬")
  await button(panel, "关闭").click()
  await recordQuick(page, "倒蹬 90×6")
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  await expect(row).toHaveCount(1)
  await expect(row).toContainText("2 组")
  await expect(row).toContainText("90 kg")
  await expect(page.locator(".best-feature b")).toContainText("90 kg")
  const previous = await db
    .prepare("SELECT payload FROM entries WHERE owner=? AND id=?")
    .bind(owner, id)
    .first()
  expect(JSON.parse(previous.payload).name).toBe("腿举")
})

test("personal training, text entry, meals and progress", async ({ page }, info) => {
  await checkTrainingControls(page)
  await frame(page, info, "today")
  await button(page, "手动记录").click()
  await expect(dialog(page)).toBeVisible()
  await checkTrainingControls(dialog(page))
  await frame(page, info, "workout")
  await button(page, "关闭").click()
  await recordQuick(page, "卧推八十公斤三组八次")
  await expect(page.getByText("已练 3 组")).toBeVisible()
  await button(page, "撤销").click()
  await expect(page.getByText("今天练什么？")).toBeVisible()
  await recordQuick(page, "卧推八十公斤三组八次")
  await expect(page.getByText("已练 3 组")).toBeVisible()
  await button(page, "记饮食").click()
  const food = dialog(page).getByRole("textbox").first()
  await food.fill("2个鸡蛋，150克鸡胸肉，一碗米饭，半根香蕉")
  await expect(dialog(page).getByLabel("熟鸡胸肉克数")).toHaveValue("150")
  await frame(page, info, "food-panel")
  await button(dialog(page), "保存记录").click()
  await expect(dialog(page)).toHaveCount(0)
  await button(page, "打卡肌酸").click()
  await expect(button(page, "取消打卡肌酸")).toBeVisible()
  await button(page, "收起提示").click()
  await page.evaluate(() => window.scrollTo(0, 0))
  await frame(page, info, "recorded")
  await page.reload()
  await expect(page.getByText("已练 3 组")).toBeVisible()
  await expect(button(page, "取消打卡肌酸")).toBeAttached()
  await openTab(page, "计划")
  await frame(page, info, "plan-empty")
  await button(page, "粘贴计划").click()
  await page
    .getByLabel("训练计划文本")
    .fill("Day 1 - 上肢训练\n卧推 4组×8次\n哑铃划船 3×10\nDay 2 - 腿部\n深蹲 4×6")
  await dialog(page)
    .getByRole("button", { name: /保存训练计划/ })
    .click()
  await expect(page.getByText("3 / 7 组")).toBeVisible()
  await button(page, "收起提示").click()
  await frame(page, info, "plan")
  await button(page, "卧推 记一组").click()
  await expect(page.getByLabel("重量", { exact: true })).toHaveValue("80")
  await button(page, "保存训练").click()
  await expect(page.getByText("4 / 7 组")).toBeVisible()
  await button(page, "收起提示").click()
  await openTab(page, "饮食")
  await frame(page, info, "nutrition")
  await openTab(page, "健康")
  await frame(page, info, "health-empty")
  await button(page, "导入数据").click()
  await button(page, "快捷指令").click()
  await page
    .getByLabel("粘贴健康数据")
    .fill(
      "2026-04-01 静息心率 62 VO2 Max 42.3\n2026-04-02 静息心率 57 VO2 Max 42.6\n2026-04-03 静息心率 60 VO2 Max 42.4",
    )
  await dialog(page)
    .getByRole("button", { name: /确认导入 6 条/ })
    .click()
  await expect(page.getByText("42.4", { exact: true }).first()).toBeVisible()
  await button(page, "收起提示").click()
  await frame(page, info, "health")
  await openTab(page, "相册")
  await frame(page, info, "album")
  await button(page, "记照片").click()
  const files = await Promise.all(
    ["#444644", "#7a8874"].map(async (background, i) => ({
      name: i + ".jpg",
      mimeType: "image/jpeg",
      buffer: await sharp({ create: { width: 96, height: 160, channels: 3, background } })
        .jpeg()
        .toBuffer(),
    })),
  )
  await page.getByLabel("选取相册图片").setInputFiles(files)
  await expect(dialog(page).locator(".photo-previews img")).toHaveCount(2)
  await frame(page, info, "previews")
  await dialog(page)
    .getByRole("button", { name: /保存照片/ })
    .click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  await button(page, "照片对比").click()
  await expect(dialog(page).locator(".compare-images img")).toHaveCount(2)
  await frame(page, info, "side-by-side")
  await button(page, "滑动").click()
  await expect(page.getByRole("slider")).toBeVisible()
  await expect(dialog(page).locator("img")).toHaveCount(2)
  await expect
    .poll(() =>
      dialog(page)
        .locator("img")
        .evaluateAll((list) => list.every((el) => el.naturalWidth === 96)),
    )
    .toBe(true)
  await page.getByRole("slider").press("ArrowRight")
  await expect(page.getByRole("slider")).toHaveValue("51")
  await frame(page, info, "comparison")
  await button(page, "关闭").click()
  await page.reload()
  await expect(page.locator(".photo-tile img")).toHaveCount(2)
  await expect
    .poll(() =>
      page.locator(".photo-tile img").evaluateAll((list) => list.every((el) => el.naturalWidth === 96)),
    )
    .toBe(true)
})
test("editing a multi-set draft only saves the final text on confirmation", async ({ page }, info) => {
  const panel = await quickPreview(page, "硬拉一百公斤五次")
  await expect(panel.locator(".quick-result")).toContainText("100 kg")
  await panel.getByLabel("训练内容", { exact: true }).fill("硬拉一百公斤五次，120公斤3次")
  await expect(panel.locator(".quick-result")).toContainText("120 kg")
  await expect(page.locator(".workout-row")).toHaveCount(0)
  await frame(page, info, "quick-multi")
  await confirmQuick(page)
  await expect(page.getByText("已练 2 组")).toBeVisible()
  await expect(page.locator(".row-amount")).toContainText("120")
  await button(page, "目标与提醒设置").click()
  await button(page, "提醒设置").click()
  await frame(page, info, "reminders")
})
test("health ZIP remains local and Shortcuts require explicit confirmation", async ({ page }, info) => {
  const posted = []
  page.on("request", (r) => {
    if (r.method() === "POST") posted.push(r.postData() || "")
  })
  const fragment = "#health-import?rhr=58&rhrDate=2026-01-11"
  await page.goto(origin + "/" + fragment)
  await expect(dialog(page)).toBeVisible()
  await expect(page).toHaveURL(origin + "/#health")
  expect(posted).toHaveLength(0)
  await dialog(page)
    .getByRole("button", { name: /确认导入 1 条/ })
    .click()
  await expect(page.getByRole("heading", { name: "静息心率", exact: true })).toBeVisible()
  await expect(page.locator(".reading-line b")).toHaveText("58")
  await button(page, "导入数据").click()
  const xml = `<?xml version="1.0" encoding="UTF-8"?><HealthData>
    <Record type="HKQuantityTypeIdentifierVO2Max" unit="mL/min·kg" startDate="2026-01-11 11:55:00 +0800" value="46.8"/>
    <Record type="HKQuantityTypeIdentifierRestingHeartRate" unit="count/min" startDate="2026-01-11 17:30:00 +0800" value="55"/>
    <Record type="HKQuantityTypeIdentifierStepCount" sourceName="PRIVATE_LABEL" value="5123"/>
  </HealthData>`
  const compressed = zipSync({ "apple_health_export/导出.xml": strToU8(xml) })
  await dialog(page)
    .locator("input[type=file]")
    .setInputFiles({ name: "导出.zip", mimeType: "application/zip", buffer: Buffer.from(compressed) })
  await expect(page.getByText(/替换 1 条已有的不同数值/)).toBeVisible()
  await expect(dialog(page).getByRole("button", { name: /确认导入 1 条/ })).toBeVisible()
  await frame(page, info, "health-import")
  await dialog(page)
    .getByRole("button", { name: /确认导入 1 条/ })
    .click()
  await expect(page.locator(".reading-line b")).toHaveText("46.8")
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  await expect.poll(() => posted.length).toBeGreaterThanOrEqual(2)
  expect(posted.join(" ")).not.toMatch(/PRIVATE_LABEL|<Record|5123|导出.xml/)
  await page.getByRole("button", { name: /静息心率/ }).click()
  await expect(page.locator(".reading-line b")).toHaveText("58")
})

test("adjust reminders and combine picked foods with spoken quantities", async ({ page }, info) => {
  await button(page, "目标与提醒设置").click()
  await button(page, "提醒设置").click()
  await page.getByLabel("鱼油提醒时间").fill("00:00")
  await page.getByLabel("鱼油用量").fill("1 粒")
  await button(page, "保存设置").click()
  await expect(dialog(page)).toHaveCount(0)
  await page.getByRole("button", { name: /待打卡.*鱼油/ }).click()
  await expect(dialog(page)).toHaveAccessibleName("今日待打卡")
  await expect(button(dialog(page), "打卡鱼油")).toContainText("00:00 提醒 · 1 粒")
  await button(dialog(page), "打卡鱼油").click()
  await expect(button(dialog(page), "取消打卡鱼油")).toBeVisible()
  await button(dialog(page), "关闭").click()
  await expect(button(page, "取消打卡鱼油")).toContainText("1 粒")
  await button(page, "收起提示").click()
  await button(page, "取消打卡鱼油").scrollIntoViewIfNeeded()
  await frame(page, info, "checks")
  await button(page, "记录蛋白质").click()
  await button(page, "25 g").click()
  await button(page, "保存记录").click()
  await expect(button(page, "记录蛋白质")).toContainText("25 / 120")
  await button(page, "记饮食").click()
  await button(dialog(page), "水煮蛋").click()
  await dialog(page).getByLabel("水煮蛋克数").fill("100")
  await dialog(page).getByRole("textbox").first().fill("一碗半米饭，乳清蛋白一勺")
  await expect(page.getByLabel("水煮蛋克数")).toHaveValue("100")
  await expect(page.getByLabel("米饭克数")).toHaveValue("225")
  await expect(page.getByLabel("乳清蛋白粉克数")).toHaveValue("30")
  await button(page, "保存记录").click()
  await expect(button(page, "记录蛋白质")).toContainText("67.1 / 120")
})

test("personal estimates drive daily macros, previews, edits and reminder progress", async ({
  page,
}, info) => {
  const posted = []
  page.on("request", (r) => {
    if (r.method() === "POST") posted.push(r.postData() || "")
  })
  await openTab(page, "饮食")
  await button(page, "计算我的营养目标").click()
  const panel = dialog(page)
  const field = (label) => panel.getByRole("textbox", { name: label, exact: true })
  await expect(button(panel, "应用营养目标")).toBeDisabled()
  await frame(page, info, "profile-start")
  await button(panel, "男").click()
  await field("年龄").fill("16")
  await field("身高").fill("180")
  await field("体重").fill("80")
  await panel.getByLabel("日常活动量", { exact: true }).selectOption("moderate")
  await expect(panel.locator(".warning")).toContainText("19–78")
  await expect(button(panel, "应用营养目标")).toBeDisabled()
  await field("年龄").fill("30")
  await expect(panel.locator(".estimated-energy b")).toHaveText("2760")
  await button(panel, "增肌").click()
  await expect(panel.locator(".estimated-energy b")).toHaveText("2900")
  await button(panel, "减脂").click()
  await expect(panel.locator(".estimated-energy b")).toHaveText("2480")
  await button(panel, "维持").click()
  await expect(panel.locator(".estimated-macros strong")).toHaveText(["128 g", "389 g", "77 g", "39 g"])
  await panel.locator(".panel-body").evaluate((el) => (el.scrollTop = 0))
  await frame(page, info, "profile-result")
  expect(posted).toHaveLength(0)
  await button(panel, "应用目标 · 2760 千卡").click()
  await expect(panel).toHaveCount(0)
  await expect(page.locator(".energy-left")).toContainText("维持")
  await expect(page.locator(".energy-left strong")).toHaveText("2760")
  await expect(button(page, "记录蛋白质")).toContainText("0 / 128")
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  await page.reload()
  await expect(page.locator(".energy-left strong")).toHaveText("2760")
  await button(page, "记饮食").click()
  await panel.getByRole("textbox").first().fill("2个鸡蛋，150克鸡胸肉，一碗米饭，半根香蕉")
  await expect(panel.locator(".meal-preview p")).toHaveText("记入后 · 还剩 2110 千卡 · 蛋白质还差 64.3 g")
  await frame(page, info, "meal-forecast")
  await button(panel, "保存记录").click()
  await expect(panel).toHaveCount(0)
  await expect(page.locator(".daily-macro.carbs .macro-value")).toContainText("56.9/ 389 g")
  await expect(page.locator(".daily-macro.fat .macro-value")).toContainText("16.6/ 77 g")
  await expect(page.locator(".daily-macro.fiber .macro-value")).toContainText("2.1/ 39 g")
  await expect(page.locator(".daily-macro.protein .macro-value")).toContainText("63.7/ 128 g")
  await expect(page.locator(".energy-left strong")).toHaveText("2110")
  await button(page, "收起提示").click()
  await page.evaluate(() => window.scrollTo(0, 0))
  await frame(page, info, "personal-day")
  await page.locator(".meal-entry").filter({ hasText: "水煮蛋" }).click()
  await expect(panel.locator(".meal-preview p")).toContainText("还剩 2110 千卡")
  await field("热量").fill("165")
  await field("脂肪").fill("")
  await expect(panel.locator(".meal-preview p")).toContainText("还剩 2100 千卡")
  await button(panel, "保存修改").click()
  await expect(page.locator(".daily-macro.fat small")).toContainText("1 项缺数据")
  await expect(page.locator(".daily-macro.carbs small")).toContainText("还差")
  await button(page, "目标与提醒设置").click()
  await expect(field("年龄")).toHaveValue("30")
  await expect(field("体重")).toHaveValue("80")
  await button(panel, "提醒设置").click()
  await expect(panel.getByText("目标 128 g")).toBeVisible()
  await panel.getByLabel("肌酸用量").fill("自定")
  await button(panel, "保存设置").click()
  await expect(page.locator(".energy-left strong")).toHaveText("2100")
  await button(page, "调整营养目标").click()
  await button(panel, "手动微调").click()
  await expect(field("热量")).toHaveValue("2760")
  await field("蛋白质").fill("110")
  await frame(page, info, "manual-targets")
  await button(panel, "保存手动目标").click()
  await expect(button(page, "记录蛋白质")).toContainText("63.7 / 110")
  await expect(button(page, "打卡肌酸")).toContainText("自定")
  await expect(page.locator(".energy-left")).toContainText("手动目标")
  await button(page, "调整营养目标").click()
  await button(panel, "自动计算").click()
  await expect(field("身高")).toHaveValue("180")
  await button(panel, "手动设置").click()
  await button(panel, "清除个人资料").click()
  await button(panel, "确认删除").click()
  await expect(panel).toHaveCount(0)
  await expect(button(page, "记录蛋白质")).toContainText("63.7 / 110")
  await button(page, "调整营养目标").click()
  await button(panel, "自动计算").click()
  await expect(field("体重")).toHaveValue("")
  await expect(field("年龄")).toHaveValue("")
})
test("last health weight requires a tap; manual macros estimate energy and protein completion", async ({
  page,
}, info) => {
  const panel = dialog(page)
  const field = (label) => panel.getByRole("textbox", { name: label, exact: true })
  await openTab(page, "健康")
  await page.locator(".metric-select").getByRole("button", { name: /体重/ }).click()
  await button(page, "记录").click()
  await field("体重").fill("60.5")
  await button(panel, "保存记录").click()
  await expect(panel).toHaveCount(0)
  await button(page, "目标与提醒设置").click()
  await expect(field("体重")).toHaveValue("")
  await panel.getByRole("button", { name: /使用健康记录.*60.5 kg/ }).click()
  await expect(field("体重")).toHaveValue("60.5")
  await button(panel, "女").click()
  await field("身高").fill("160")
  await field("年龄").fill("30")
  await panel.getByLabel("日常活动量", { exact: true }).selectOption("light")
  await expect(panel.locator(".estimated-energy b")).toHaveText("1780")
  await panel.locator("summary").click()
  await panel.locator(".profile-info").scrollIntoViewIfNeeded()
  await frame(page, info, "profile-method")
  await button(panel, "应用目标 · 1780 千卡").click()
  await expect(panel).toHaveCount(0)
  await openTab(page, "饮食")
  await button(page, "记饮食").click()
  await button(panel, "手动填写").click()
  await panel.getByPlaceholder("如：便当").fill("测试餐")
  await field("蛋白质").fill("77")
  await field("脂肪").fill("10")
  await field("碳水").fill("50")
  await field("纤维").fill("9")
  await expect(panel.locator(".sum-line strong")).toHaveText("598 千卡")
  await frame(page, info, "manual-meal")
  await button(panel, "保存记录").click()
  await expect(button(page, "记录蛋白质")).toContainText("77 / 97")
  await button(page, "记录蛋白质").click()
  await button(panel, "20 g").click()
  await expect(panel.locator(".meal-preview p")).toContainText("蛋白质已达标")
  await button(panel, "保存记录").click()
  await expect(button(page, "记录蛋白质")).toContainText("已达标")
  await expect(page.locator(".energy-left strong")).toHaveText("1102")
  await expect(page.locator(".incomplete-macros")).toHaveCount(0)
  await openTab(page, "健康")
  await expect(page.locator(".reading-line b")).toHaveText("60.5")
})

test("iPhone setup pairs once, refreshes computed goals and disconnects without deleting measurements", async ({
  page,
}, info) => {
  const panel = dialog(page)
  const field = (label) => panel.getByRole("textbox", { name: label, exact: true })
  await page.goto(origin + "/#health-sync")
  await expect(button(panel, "生成配对密钥")).toBeVisible()
  const fileName = "GymHack 健康同步.shortcut"
  const href = /^blob:https:\/\/gymhack\.example\//
  const blankLink = panel.getByRole("link", { name: "下载已签名的快捷指令" })
  await expect(blankLink).toHaveAttribute("download", fileName)
  await expect(blankLink).toHaveAttribute("href", href)
  await expect(panel.getByText("新建快捷指令", { exact: true })).not.toBeVisible()
  await frame(page, info, "shortcut-start")
  await panel.locator(".shortcut-goals").click()
  await button(panel, "男").click()
  await field("年龄").fill("30")
  await field("身高").fill("180")
  await field("体重").fill("80")
  await panel.getByLabel("日常活动量", { exact: true }).selectOption("moderate")
  await expect(panel.getByRole("checkbox", { name: /最新体重/ })).toBeChecked()
  await button(panel, "应用目标 · 2760 千卡").click()
  await expect(panel).toHaveCount(0)
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  await button(page, "每日同步").click()
  // Closing the sheet to edit nutrition settings revokes the previous object URL.
  // Only compare URLs during a single open sheet, before and after pairing.
  await expect(blankLink).toHaveAttribute("href", href)
  const validatedURL = await blankLink.getAttribute("href")
  const generated = page.waitForResponse(
    (r) => r.url().endsWith("/api/shortcut") && r.request().method() === "POST",
  )
  await button(panel, "生成配对密钥").click()
  const { key } = await (await generated).json()
  expect(typeof key).toBe("string")
  await expect(button(panel, "复制配对密钥").first()).toBeVisible()
  expect(
    await page
      .locator("body")
      .innerText()
      .then((t) => t.includes(key)),
  ).toBe(false)
  await frame(page, info, "shortcut-paired")
  // Exercise the actual WebKit/Chromium file download. Stub only the device's
  // clipboard so no synthetic test key goes to a computer-wide clipboard.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.fixtureCopiedValue = text
        },
      },
    })
  })
  const oneTap = panel.getByRole("link", { name: "复制密钥并下载快捷指令" })
  await expect(oneTap).toHaveAttribute("href", validatedURL)
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 12000 }), oneTap.click()])
  expect(download.suggestedFilename()).toBe(fileName)
  const file = await readFile(await download.path())
  expect(file.subarray(0, 4).toString()).toBe("AEA1")
  expect(file.equals(await readFile(resolve("public", fileName)))).toBe(true)
  expect(download.url().includes(key)).toBe(false)
  expect(await page.evaluate((k) => window.fixtureCopiedValue === k, key)).toBe(true)
  await expect(panel.locator(".copy-done")).toBeVisible()
  await frame(page, info, "shortcut-downloaded")
  await panel.locator("summary").filter({ hasText: "手动配置（可选）" }).click()
  await panel.locator("summary").filter({ hasText: "把样本发给" }).click()
  await expect(button(panel, "复制接收地址")).toBeVisible()
  await expect(button(panel, "复制bodyMassDate")).toBeVisible()
  await panel.locator(".shortcut-fields").scrollIntoViewIfNeeded()
  await frame(page, info, "shortcut-fields")
  await button(page, "关闭").click()
  await expect(panel).toHaveCount(0)
  const submit = (invalid = false) =>
    page.evaluate(
      async ({ key, invalid }) => {
        const now = new Date()
        const date = [
          now.getFullYear(),
          String(now.getMonth() + 1).padStart(2, "0"),
          String(now.getDate()).padStart(2, "0"),
        ].join("-")
        const response = await fetch("/api/shortcut/submit", {
          method: "POST",
          headers: { "X-GymHack-Key": key, "Content-Type": "application/json" },
          body: JSON.stringify(
            invalid === "count"
              ? Object.fromEntries(
                  ["bodyMass", "vo2", "rhr"].map((k) => [k, "123|count|" + date + " 00:00:00"]),
                )
              : invalid
                ? {
                    bodyMass: "82|kg|private-date",
                    rhr: "58|unrecognized|" + date,
                    vo2: "42.5|mL/kg/min|",
                  }
                : {
                    bodyMass: "82｜千克｜" + date.replaceAll("-", "/") + " 上午12:00 +0800|体重",
                    rhr: "58|次/分钟|" + date + " 0:00 +0800|Resting Heart Rate",
                    vo2: "42,5|mL/(kg•min)|" + date + " 12:00 AM +0800|VO₂ max",
                  },
          ),
        })
        return response.status
      },
      { key, invalid },
    )
  expect(await submit(true)).toBe(422)
  await button(page, "每日同步").click()
  await expect(panel.getByText("已连接，未写入")).toBeVisible()
  await expect(panel.getByText("密钥有效，无需重新配对。")).toBeVisible()
  const receipt = panel.locator(".shortcut-receipt")
  await expect(receipt).toContainText("体重 · 无法识别测量时间")
  await expect(receipt).toContainText("静息心率 · 无法识别单位")
  await expect(receipt).toContainText("VO₂ max · 缺少测量日期")
  await expect(panel).not.toContainText(/private-date|unrecognized|若还没导入/)
  await expect(panel.locator(".shortcut-goals")).toContainText("80 kg · 2760 千卡")
  await expect(panel.getByRole("link", { name: /重试「GymHack/ })).toHaveAttribute(
    "href",
    "shortcuts://run-shortcut?name=" + encodeURIComponent("GymHack 健康同步"),
  )
  await frame(page, info, "shortcut-retry")
  expect(await submit("count")).toBe(422)
  await button(panel, "刷新").click()
  const replacement = panel.getByRole("link", { name: "下载修正版快捷指令" })
  await expect(replacement).toHaveAttribute("href", href)
  await expect(receipt).toContainText("可能误选了步数")
  await expect(panel.getByRole("link", { name: /重试「GymHack/ })).toHaveCount(0)
  await expect(panel.locator(".shortcut-goals")).toContainText("80 kg · 2760 千卡")
  await frame(page, info, "shortcut-replace")
  expect(await submit()).toBe(200)
  await button(panel, "刷新").click()
  await expect(panel.getByText("已收到健康样本")).toBeVisible()
  await expect(receipt.locator(".sync-warn")).toHaveCount(0)
  await expect(replacement).toHaveCount(0)
  await expect(panel.locator(".shortcut-goals")).toContainText("82 kg · 2790 千卡 · 蛋白质 131 g")
  await expect(panel.locator(".shortcut-receipt")).toContainText("写入 3 项")
  await expect(button(panel, "复制配对密钥")).toHaveCount(0)
  await frame(page, info, "shortcut-done")
  await button(panel, "解除配对").click()
  await button(panel, "确认解除").click()
  await expect(button(panel, "生成配对密钥")).toBeVisible()
  expect(await submit()).toBe(401)
  await button(page, "关闭").click()
  await expect(page.locator(".metric-select")).toContainText("42.5")
  await expect(page.locator(".metric-select")).toContainText("82")
  await frame(page, info, "health-sync")
  // A mislabeled pound value must be visible for correction. It cannot
  // silently double the calorie target or disappear behind a nested menu.
  await page.locator(".metric-select").getByRole("button", { name: /体重/ }).click()
  await button(page, "记录").click()
  await field("体重").fill("181")
  await button(panel, "覆盖当天数值").click()
  await expect(panel).toHaveCount(0)
  await expect(page.locator(".review-weight")).toContainText("已保留原营养目标")
  await frame(page, info, "weight-review")
  await page.locator(".review-weight").click()
  await field("体重").fill("82")
  await button(panel, "保存记录").click()
  await expect(panel).toHaveCount(0)
  await expect(page.locator(".review-weight")).toHaveCount(0)
  await openTab(page, "饮食")
  await expect(page.locator(".energy-left strong")).toHaveText("2790")
  await expect(button(page, "记录蛋白质")).toContainText("0 / 131")
  await button(page, "调整营养目标").click()
  await expect(field("体重")).toHaveValue("82")
  await panel.getByRole("checkbox", { name: /最新体重/ }).uncheck()
  await button(panel, "应用目标 · 2790 千卡").click()
  await expect(panel).toHaveCount(0)
  await openTab(page, "健康")
  await page.locator(".metric-select").getByRole("button", { name: /体重/ }).click()
  await button(page, "记录").click()
  await field("体重").fill("81")
  await button(panel, "覆盖当天数值").click()
  await expect(panel).toHaveCount(0)
  await openTab(page, "饮食")
  await expect(page.locator(".energy-left strong")).toHaveText("2790")
})

test("a sign-in document cannot be downloaded in place of the signed iPhone file", async ({ page }) => {
  await page.route(/\.shortcut$/, (request) =>
    request.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<html>Session expired</html>",
    }),
  )
  await openTab(page, "健康")
  await button(page, "每日同步").click()
  const panel = dialog(page)
  const link = panel.getByRole("link", { name: "下载已签名的快捷指令" })
  const path = encodeURIComponent("GymHack 健康同步.shortcut")
  await expect(link).toHaveAttribute(
    "href",
    "https://raw.githubusercontent.com/troyremix/GymHack/6914245a30ff2caacdb43dae3301519d5f291fa8/public/" +
      path,
  )
  await expect(link).toHaveAttribute("target", "_blank")
  await expect(panel.getByText(/已切换到 GitHub/)).toBeVisible()
})

test("breakfast, labels, meal reuse and suggestions keep a single confirmation", async ({ page }, info) => {
  await button(page, "记饮食").click()
  const panel = dialog(page)
  const text = panel.getByRole("textbox").first()
  const order = "一个烧麦，一杯大杯星巴克高蛋白馥芮白"
  await text.fill("早餐" + order)
  await expect(panel.getByLabel("糯米烧麦克数")).toHaveValue("50")
  await expect(panel.getByLabel("星巴克高蛋白馥芮白（大杯）毫升")).toHaveValue("473")
  await expect(panel.locator(".sum-line")).toContainText("370 千卡")
  await expect(panel.locator(".sum-line")).toContainText("22.5 g")
  await expect(button(panel, "保存记录")).toBeEnabled()
  await frame(page, info, "coffee")
  await button(panel, "星巴克高蛋白馥芮白（大杯）按标签修改").click()
  await panel.getByLabel("热量", { exact: true }).fill("262")
  await button(panel, "使用标签数值").click()
  await expect(panel.locator(".sum-line")).toContainText("382 千卡")
  await button(panel, "存为常用餐").click()
  await panel.getByPlaceholder("如 健身餐").fill("通勤餐")
  await button(panel, "保存记录").click()
  await expect(panel).toHaveCount(0)
  await openTab(page, "饮食")
  await expect(page.locator(".meal-entry")).toHaveCount(2)
  await button(page, "记饮食").click()
  await text.fill(order)
  await expect(panel.locator(".sum-line")).toContainText("382 千卡")
  await text.fill("午饭跟早上一样，去掉烧麦，加个蛋")
  await expect(panel.getByLabel("水煮蛋克数")).toHaveValue("50")
  await expect(panel.locator(".sum-line")).toContainText("340 千卡")
  await button(panel, "关闭").click()
  await button(page, "记饮食").click()
  await button(panel, "通勤餐").click()
  await expect(panel.locator(".sum-line")).toContainText("382 千卡")
  await button(panel, "关闭").click()
  await button(page, "还能吃什么").click()
  await panel.getByPlaceholder("如 牛奶、坚果").fill("坚果、鸡蛋")
  await expect(panel.locator(".idea-pick")).toHaveCount(2)
  await frame(page, info, "ideas")
  await panel.locator(".idea-pick").first().click()
  await expect(button(panel, "保存记录")).toBeEnabled()
  await button(panel, "关闭").click()
  await expect(page.locator(".meal-entry")).toHaveCount(2)
})
test("last set correction, timekeeping, and temporary exercise replacements", async ({ page }, info) => {
  await recordQuick(page, "卧推80公斤8次，休息两分钟")
  const timer = page.locator(".rest-strip")
  await expect(timer).toContainText(/休息 (02:00|01:5\d)/)
  await button(timer, "休息加 30 秒").click()
  await expect(timer).toContainText(/02:[12]\d|02:30/)
  await recordQuick(page, "刚才那组是七次", "修改上一组")
  await expect(page.getByText("已练 1 组")).toBeVisible()
  await expect(page.locator(".workout-row")).toContainText("7 次")
  await expect(timer).toContainText("02:")
  await recordQuick(page, "第二组八次")
  await expect(page.getByText("已练 2 组")).toBeVisible()
  await expect(timer).toContainText("01:")
  await frame(page, info, "rest")
  await button(page, "撤销").click()
  await expect(page.getByText("已练 1 组")).toBeVisible()
  await expect(timer).toContainText("02:")
  await button(timer, "跳过").click()
  await expect(timer).toHaveCount(0)
  await recordQuick(page, "深蹲六十公斤三组八次")
  await expect(timer).toHaveCount(0)
  await openTab(page, "计划")
  await button(page, "粘贴计划").click()
  await page.getByLabel("训练计划文本").fill("Day 1 - 推\n卧推 80公斤 3×6-8 组间休息2分钟\n绳索下压 3×12")
  await dialog(page)
    .getByRole("button", { name: /保存训练计划/ })
    .click()
  await button(page, "安排到这天").click()
  await recordQuick(page, "卧推架有人", "查看替代动作")
  await expect(button(page, "哑铃卧推")).toBeVisible()
  await frame(page, info, "substitute")
  await button(page, "哑铃卧推").click()
  await expect(page.locator(".report-row")).toContainText("1 / 6 组")
  await button(page, "哑铃卧推 记一组").click()
  await expect(page.getByLabel("重量", { exact: true })).toHaveValue("")
  await page.getByLabel("重量", { exact: true }).fill("18")
  await button(page, "保存训练").click()
  await expect(timer).toContainText(/02:00|01:5\d/)
  await expect(page.locator(".exercise-detail").first()).toContainText("哑铃卧推")
  await button(page, "更新计划").click()
  await button(page, "编辑现有计划").click()
  await expect(page.getByLabel("训练计划文本")).toHaveValue(/卧推 80kg/)
  await expect(page.getByLabel("训练计划文本")).not.toHaveValue(/哑铃卧推/)
})

test("same angle photo alignment, optional camera, dated progress and playback", async ({ page }, info) => {
  await openTab(page, "相册")
  const panel = dialog(page)
  const dates = await page.evaluate(() =>
    [65, 27, 4, 0].map((n) => {
      const date = new Date()
      date.setDate(date.getDate() - n)
      return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
      ].join("-")
    }),
  )
  for (const [i, date] of dates.entries()) {
    await button(page, "记照片").click()
    const background = ["#879b72", "#647573", "#817363", "#606a78"][i]
    const buffer = await sharp({ create: { width: 180, height: 300, channels: 3, background } })
      .composite([
        {
          input: Buffer.from(
            '<svg height="300" width="180"><path fill="#f1e5b3" d="M20 40h85v80H20Z"/><circle fill="#f5f5e8" cx="90" cy="210" r="30"/></svg>',
          ),
        },
      ])
      .jpeg()
      .toBuffer()
    await panel
      .getByLabel("选取相册图片")
      .setInputFiles({ name: "synthetic.jpg", mimeType: "image/jpeg", buffer })
    await expect(panel.locator(".photo-previews img")).toHaveCount(1)
    await panel.getByLabel("记录日期").fill(date)
    await panel.getByLabel("腰围（选填）").fill(String(83 - i))
    if (i === 3) await panel.getByLabel("训练后拍摄").check()
    await button(panel, "保存照片").click()
    await expect(panel).toHaveCount(0)
    await expect(page.locator(".photo-tile")).toHaveCount(i + 1)
    await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  }
  await button(page, "照片对比").click()
  await expect(panel).toContainText("相隔 27 天")
  await expect(panel).toContainText("腰围 82 → 80 cm")
  await button(panel, "对齐照片").click()
  await button(panel, "放大右侧照片").click()
  await expect(button(panel, "重置右侧照片")).toContainText("110%")
  await frame(page, info, "align")
  await button(panel, "完成对齐").click()
  await button(panel, "滑动").click()
  await expect(panel.locator(".slider-compare img").first()).toHaveCSS("transform", /matrix\(1\.1/)
  await button(panel, "近 90 天回放").click()
  await expect(panel.locator("canvas.movie")).toHaveCount(1)
  await expect(button(panel, "重播")).toBeVisible({ timeout: 15000 })
  await frame(page, info, "movie")
  await button(panel, "返回对比").click()
  await button(panel, "关闭").click()
  await page.evaluate(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          throw new Error("denied")
        },
      },
    })
  })
  await button(page, "记照片").click()
  await panel.getByRole("button", { name: /10 秒自拍/ }).click()
  await expect(panel.getByText(/无法打开实时预览/)).toBeVisible()
  await expect(button(panel, "拍一张")).toBeEnabled()
})
test("due check-ins explain the number, preserve scroll and reuse the daily log", async ({ page }, info) => {
  await page.clock.setFixedTime(new Date("2026-12-30T13:00:00+08:00"))
  await page.reload()
  const panel = dialog(page)
  const due = page.locator(".due-button")
  await expect(due).toHaveAccessibleName(/待打卡 3 项，肌酸、鱼油、维生素/)
  await frame(page, info, "due-home")
  const fit = await due.evaluate((el) => {
    const head = el.closest(".head-inner")
    const brand = head.querySelector(".brand").getBoundingClientRect()
    const date = head.querySelector(".date-title strong").getBoundingClientRect()
    const tools = head.querySelector(".head-tools").getBoundingClientRect()
    return (
      el.clientHeight >= 44 &&
      tools.right <= innerWidth &&
      (!date.width || (brand.right + 6 <= date.left && date.right <= tools.left + 1))
    )
  })
  expect(fit).toBe(true)
  await button(page, "上一周").click()
  await expect(due).toHaveCount(0)
  await button(page, "回到今天").click()
  await due.click()
  await expect(panel.locator(".check-row")).toHaveCount(3)
  await expect(panel).not.toContainText("蛋白质")
  await expect(button(panel, "打卡鱼油")).toContainText("12:30 提醒")
  await frame(page, info, "due-sheet")
  await button(panel, "打卡鱼油").click()
  await expect(button(panel, "取消打卡鱼油")).toContainText("已打卡 · 撤销")
  await expect(due.locator("b")).toHaveText("2")
  await button(panel, "取消打卡鱼油").click()
  await expect(due.locator("b")).toHaveText("3")
  for (const name of ["鱼油", "肌酸", "维生素"]) {
    await button(panel, "打卡" + name).click()
    await expect(button(panel, "取消打卡" + name)).toBeVisible()
  }
  await expect(panel).toContainText("当前提醒已全部完成")
  await button(panel, "关闭").click()
  await expect(due).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await expect(button(page, "取消打卡鱼油")).toBeAttached()
  await openTab(page, "饮食")
  await expect(due).toHaveCount(0)
  await page.clock.setFixedTime(new Date("2026-12-30T20:00:00+08:00"))
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")))
  await expect(due).toHaveAccessibleName("待打卡 1 项，蛋白质")
  await due.click()
  await button(panel, "设置提醒时间").click()
  await expect(panel.getByLabel("蛋白质提醒时间")).toHaveValue("20:00")
  await button(panel, "关闭").click()
  await due.click()
  await expect(button(panel, "记录蛋白质")).toContainText("0 / 120 g")
  await button(panel, "记录蛋白质").click()
  await expect(panel).toHaveAccessibleName("记录蛋白质")
  await panel.getByLabel("本次蛋白质", { exact: true }).fill("120")
  await button(panel, "保存记录").click()
  await expect(panel).toHaveCount(0)
  await expect(button(page, "记录蛋白质")).toContainText("已达标")
  await expect(due).toHaveCount(0)
})

async function testPhoto() {
  const buffer = await sharp({ create: { width: 900, height: 1800, channels: 3, background: "#375c50" } })
    .composite([
      {
        input: Buffer.from(
          '<svg height="1800" width="900"><circle cx="604" cy="424" r="135" fill="#ffca77"/><path d="M0 1100L400 540L900 1040V1800H0" fill="#b1c5ab"/><path d="M0 1100L270 900L900 1270V1800H0" fill="#18392e"/></svg>',
        ),
      },
    ])
    .withExif({ IFD0: { Artist: "PRIVATE_TEST" } })
    .jpeg()
    .toBuffer()
  return { name: "private-original.jpg", mimeType: "image/jpeg", buffer }
}
async function fakePhotoMenu(page) {
  await page.evaluate(() => {
    window.offers = []
    window.mode = "ok"
    let click = false
    window.addEventListener(
      "click",
      (e) => {
        click = e.isTrusted
      },
      true,
    )
    window.addEventListener("click", () => {
      click = false
    })
    Object.defineProperties(navigator, {
      canShare: {
        configurable: true,
        value: ({ files }) => window.mode !== "unsupported" && files?.length > 0,
      },
      share: {
        configurable: true,
        value: async (data) => {
          const call = {
            click,
            keys: Object.keys(data),
            files: data.files.map((f) => [f instanceof File, f.name, f.type]),
          }
          window.offers.push(call)
          if (window.mode === "cancel") throw new DOMException("Dismissed", "AbortError")
          if (window.mode === "error") throw new DOMException("Blocked", "NotAllowedError")
          window.jpeg = Array.from(new Uint8Array(await data.files[0].arrayBuffer()))
        },
      },
    })
  })
}
test("camera copy sends only new stripped JPEGs on tap and old photos can be saved again", async ({
  page,
}, info) => {
  await openTab(page, "相册")
  await fakePhotoMenu(page)
  const file = await testPhoto()
  const panel = dialog(page)
  const opt = panel.getByRole("checkbox", { name: /同时存到手机相册/ })
  const offers = () => page.evaluate(() => window.offers)
  await button(page, "记照片").click()
  await panel.getByLabel("选取相册图片").setInputFiles(file)
  await expect(panel.locator(".photo-previews img")).toHaveCount(1)
  await expect(opt).toHaveCount(0)
  for (let n = 2; n <= 4; n++) {
    await panel.getByLabel("用相机拍照").setInputFiles(file)
    await expect(panel.locator(".photo-previews img")).toHaveCount(n)
  }
  await button(panel, "移除照片 3").click()
  await expect(opt).toBeChecked()
  await expect(panel).toContainText("仅新拍的 2 张")
  await panel.getByLabel("腰围（选填）").fill("6")
  await button(panel, "保存照片 (3)").click()
  await expect(panel).toContainText("请核对腰围")
  expect(await offers()).toEqual([])
  await panel.getByLabel("腰围（选填）").fill("75")
  await panel.getByPlaceholder("如：背部训练后").fill("PRIVATE_TEST")
  await button(panel, "保存照片 (3)").click()
  await expect(panel).toHaveCount(0)
  await expect(page.locator(".photo-tile")).toHaveCount(3)
  expect(await offers()).toEqual([
    {
      click: true,
      keys: ["files"],
      files: [
        [true, "GymHack-1.jpg", "image/jpeg"],
        [true, "GymHack-2.jpg", "image/jpeg"],
      ],
    },
  ])
  const jpeg = Buffer.from(await page.evaluate(() => window.jpeg))
  const meta = await sharp(jpeg).metadata()
  expect([meta.format, meta.height, meta.exif, jpeg.includes("PRIVATE_TEST")]).toEqual([
    "jpeg",
    1600,
    undefined,
    false,
  ])
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  await page.reload()
  await fakePhotoMenu(page)
  await page.locator(".photo-tile").first().click()
  const save = button(panel, "存到手机相册")
  await expect(save).toBeEnabled()
  await expect(button(panel, "选择照片对比")).toBeVisible()
  await page.evaluate(() => (window.mode = "cancel"))
  await save.click()
  await expect(panel).toContainText("已取消")
  await page.evaluate(() => (window.mode = "ok"))
  await save.click()
  await expect(panel).toContainText("存储图像")
  expect(await offers()).toHaveLength(2)
  expect((await offers())[1]).toEqual({
    click: true,
    keys: ["files"],
    files: [[true, "GymHack-1.jpg", "image/jpeg"]],
  })
  expect(Buffer.from(await page.evaluate(() => window.jpeg)).equals(jpeg)).toBe(true)
  await button(panel, "关闭").click()
  await expect(page.locator(".photo-tile")).toHaveCount(3)
})

test("phone save cancellation, opt-out and fallback never duplicate or lose the journal photo", async ({
  page,
}, info) => {
  await fakePhotoMenu(page)
  const panel = dialog(page)
  const file = await testPhoto()
  await page.getByRole("button", { name: /^体态打卡/ }).click()
  await panel.getByLabel("用相机拍照").setInputFiles(file)
  await expect(panel).toContainText("存储图像")
  await frame(page, info, "photo-save")
  await page.evaluate(() => (window.mode = "cancel"))
  await button(panel, "保存照片").click()
  await expect(page.locator(".toast")).toContainText("已存入 GymHack，已取消手机存图")
  await expect(page.locator(".photo-tile")).toHaveCount(1)
  await page.locator(".photo-tile").click()
  await expect(button(panel, "存到手机相册")).toBeEnabled()
  await frame(page, info, "photo-view")
  await page.evaluate(() => (window.mode = "error"))
  await button(panel, "存到手机相册").click()
  const download = panel.getByRole("link", { name: "下载图片" })
  await expect(download).toHaveAttribute("download", "GymHack-1.jpg")
  await expect(download).toHaveAttribute("href", /^blob:/)
  await expect(panel).toContainText("长按照片")
  await button(panel, "关闭").click()
  await button(page, "记照片").click()
  await panel.getByLabel("用相机拍照").setInputFiles(file)
  await panel.getByRole("checkbox", { name: /同时存到手机相册/ }).uncheck()
  await button(panel, "保存照片").click()
  await expect(panel).toHaveCount(0)
  await expect(page.locator(".photo-tile")).toHaveCount(2)
  expect(await page.evaluate(() => window.offers.length)).toBe(2)
  for (const [index, mode] of ["unsupported", "error"].entries()) {
    await page.evaluate((mode) => (window.mode = mode), mode)
    await button(page, "记照片").click()
    await panel.getByLabel("用相机拍照").setInputFiles(file)
    await expect(panel.getByRole("checkbox", { name: /同时存到手机相册/ })).toBeChecked()
    await button(panel, "保存照片").click()
    await expect(panel).toHaveAccessibleName("已存入 GymHack")
    await expect(panel.getByAltText("新拍照片 1")).toBeVisible()
    await expect(download).toHaveAttribute("href", /^blob:/)
    await expect(panel).toContainText("长按照片")
    await button(panel, "完成").click()
    await expect(page.locator(".photo-tile")).toHaveCount(3 + index)
  }
  expect(await page.evaluate(() => window.offers.length)).toBe(3)
})

test("weekly recap stays inline and missing nutrition is not zero consumption", async ({ page }, info) => {
  await recordQuick(page, "卧推八十公斤三组八次")
  await expect(page.getByText("已练 3 组")).toBeVisible()
  await button(page, "记饮食").click()
  await dialog(page).getByRole("textbox").first().fill("早餐一个烧麦，一杯大杯星巴克高蛋白馥芮白")
  await button(dialog(page), "保存记录").click()
  await expect(dialog(page)).toHaveCount(0)
  await openTab(page, "健康")
  const review = page.getByRole("region", { name: "每周复盘" })
  await review.locator(".week-lines").click()
  await expect(review).toContainText("胸部")
  await expect(review).toContainText("1920 kg")
  await expect(review).toContainText("三餐均有记录 0 天")
  await review.scrollIntoViewIfNeeded()
  await frame(page, info, "weekly")
  await button(review, "看上周").click()
  await expect(review).toContainText("暂无工作组")
  await expect(button(page, "每日同步")).toBeAttached()
})

test("text preview is cancellable and decimal weight times reps records one set", async ({ page }, info) => {
  const entry = "高位下拉 52.5×10"
  const panel = await quickPreview(page, entry)
  await checkTrainingControls(panel)
  await expect(panel.locator(".quick-result")).toContainText("高位下拉")
  await expect(panel.locator(".quick-result")).toContainText("52.5 kg × 1 组 × 10 次")
  await expect(button(panel, "确认记录")).toBeEnabled()
  await expect(button(panel, "手动填写")).toBeVisible()
  await frame(page, info, "quick-preview")
  await button(panel, "关闭").click()
  await expect(page.locator(".workout-row, .rest-strip")).toHaveCount(0)
  await page.reload()
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  await expect(page.locator(".workout-row, .rest-strip")).toHaveCount(0)

  await quickPreview(page, entry)
  await button(panel, "手动填写").click()
  await expect(panel.getByLabel("重量", { exact: true })).toHaveValue("52.5")
  await expect(panel.getByLabel("组数", { exact: true })).toHaveValue("1")
  await expect(panel.getByLabel("每组次数", { exact: true })).toHaveValue("10")
  await checkTrainingControls(panel)
  await button(panel, "关闭").click()
  await expect(page.locator(".workout-row, .rest-strip")).toHaveCount(0)

  await recordQuick(page, entry)
  const row = page.locator(".workout-row")
  await expect(row).toHaveCount(1)
  await expect(row).toContainText("高位下拉")
  await expect(row).toContainText("1 组 · 最近一组 10 次")
  await expect(row.locator(".row-amount")).toContainText("52.5 kg")
  await expect(page.locator(".volume-tag")).toContainText("525 kg")
  await expect(page.locator(".rest-strip")).toContainText("休息")
  await frame(page, info, "quick-pulldown")
  await page.reload()
  await expect(page.locator(".rest-strip")).toContainText("休息")
  await button(page, "跳过").click()
  await row.click()
  await expect(page.locator(".group-details")).toContainText("52.5 kg × 1 组 × 10 次")
  await checkTrainingControls(page)
  await page
    .locator(".workout-groups .group")
    .evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }))
  await expect(button(page, "再记一组")).toBeInViewport()
  await frame(page, info, "quick-expanded")
  await button(page, "再记一组").click()
  await expect(panel.getByLabel("重量", { exact: true })).toHaveValue("52.5")
  await expect(panel.getByLabel("组数", { exact: true })).toHaveValue("1")
  await expect(panel.getByLabel("每组次数", { exact: true })).toHaveValue("10")
  await checkTrainingControls(panel)
  await frame(page, info, "quick-repeat")
  await button(panel, "保存训练").click()
  await expect(row).toContainText("2 组 · 最近一组 10 次")
  await expect(page.locator(".rest-strip")).toContainText("休息")
  await button(page, "撤销").click()
  await expect(row).toContainText("1 组 · 最近一组 10 次")
  await expect(page.locator(".rest-strip")).toHaveCount(0)
})

test("settings verifies the running build, retries and refreshes only on request", async ({ page }, info) => {
  await openTab(page, "饮食")
  await button(page, "目标与提醒设置").click()
  const version = dialog(page).locator(".app-version")
  const latest = button(version, "已是最新版")
  await expect(latest).toBeInViewport()
  const label = version.locator("span")
  await expect(label).toHaveText(/^GymHack v\d+\.\d+\.\d+ \(\d+\)$/)
  const installed = await label.innerText()
  await frame(page, info, "version")

  // A login page or a lost connection must never masquerade as an update.
  const path = "**/api/version"
  await page.route(path, (r) => r.fulfill({ contentType: "text/html", body: "<h1>Login</h1>" }), { times: 1 })
  await latest.click()
  const retry = button(version, "暂时无法检查 · 重试")
  await expect(retry).toBeVisible()
  await frame(page, info, "version-retry")
  await retry.click()
  await expect(latest).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event("offline")))
  await expect(retry).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event("online")))
  await expect(latest).toBeVisible()

  // A different server build must not replace the current version label.
  const newer = (r) => r.fulfill({ json: { version: "v99.9.9 (999999)" } })
  await page.route(path, newer)
  await latest.click()
  const refresh = button(version, "有新版 · 刷新")
  await expect(refresh).toBeInViewport()
  await expect(label).toHaveText(installed)
  await frame(page, info, "version-update")
  const age = dialog(page).getByRole("textbox", { name: "年龄", exact: true })
  await age.fill("34")
  await expect(version).toContainText("有新版，请先保存")
  await expect(refresh).toHaveCount(0)
  await expect(age).toHaveValue("34")
  await button(page, "关闭").click()
  await button(page, "目标与提醒设置").click()
  await expect(refresh).toBeVisible()
  await page.unroute(path, newer)
  const reload = page.waitForRequest((r) => r.isNavigationRequest() && r.url().includes("settings=version"))
  await refresh.click()
  await reload
  await expect(latest).toBeInViewport()
  await expect(page).toHaveURL(origin + "/#food")
  await expect(label).toHaveText(installed)
  await button(page, "关闭").click()
  await expect(page.getByRole("heading", { name: "饮食记录" })).toBeVisible()
  await page.goto(origin + "/?settings=version")
  await expect(latest).toBeInViewport()
  await expect(page).toHaveURL(origin + "/")
})

test("Chinese dishes, editable portions and a private ChatGPT handoff keep one save step", async ({
  page,
}, info) => {
  const outbound = []
  page.on("request", (r) => {
    if (new URL(r.url()).origin !== origin || r.method() === "POST") outbound.push(new URL(r.url()).pathname)
  })
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value) => {
          window.mealQuestion = value
        },
      },
    })
  })
  await button(page, "记饮食").click()
  const panel = dialog(page)
  const text = panel.getByRole("textbox").first()
  const paste = async (value) =>
    text.evaluate((el, raw) => {
      const event = new Event("paste", { cancelable: true, bubbles: true })
      Object.defineProperty(event, "clipboardData", { value: { getData: () => raw } })
      el.dispatchEvent(event)
    }, value)
  const save = button(panel, "保存记录")
  const beef = panel.getByLabel("小炒黄牛肉克数", { exact: true })
  await text.fill("小炒黄牛肉，鸡肉")
  await expect(beef).toHaveValue("200")
  await expect(panel.getByLabel("熟鸡肉（去皮）克数")).toHaveValue("100")
  await expect(panel.locator(".sum-line")).toContainText("551 千卡")
  await expect(panel.locator(".sum-line")).toContainText("蛋白质 62.9 g")
  await expect(panel.getByText("复制提问给 ChatGPT")).toHaveCount(0)
  await expect(save).toBeEnabled()
  await frame(page, info, "dishes")
  await text.fill("半盘香菜爆炒黄牛肉，鸡肉150克")
  await expect(panel.getByText(/参考.*黄牛肉/)).toBeVisible()
  await expect(panel.getByLabel("香菜爆炒黄牛肉克数")).toHaveValue("100")
  await text.fill("半盘小炒黄牛肉，半份阿婆私房菜")
  await beef.fill("80")
  await expect(save).toBeDisabled()
  await button(panel, "复制提问给 ChatGPT").click()
  await expect(panel.getByRole("link", { name: /打开 ChatGPT/ })).toHaveAttribute(
    "href",
    "https://chatgpt.com/",
  )
  const copied = await page.evaluate(() => window.mealQuestion)
  expect(copied).toContain("半份阿婆私房菜")
  expect(copied).not.toContain("小炒黄牛肉")
  await panel.locator(".missing-food").scrollIntoViewIfNeeded()
  await frame(page, info, "meal-copy")
  await paste("GH|坏格式|200g|0|22|25|18|3")
  await expect(panel.getByText(/营养明细不完整/)).toBeVisible()
  await expect(beef).toHaveValue("80")
  await expect(save).toBeDisabled()
  await paste("GH|小炒黄牛肉|200g|350|22|25|18|3")
  await expect(panel.getByText(/避免重复记录/)).toBeVisible()
  await paste("GH|阿婆私房菜|200g|350|22|25|18|3")
  await expect(beef).toHaveValue("80")
  await expect(panel.getByLabel("阿婆私房菜克数")).toHaveValue("200")
  await expect(panel.locator(".sum-line")).toContainText("494 千卡")
  await expect(panel.getByText(/未计入/)).toHaveCount(0)
  await expect(text).toHaveValue("")
  await expect(save).toBeEnabled()
  expect(outbound).toEqual([])
  await save.click()
  await expect(panel).toHaveCount(0)
  await openTab(page, "饮食")
  await expect(page.locator(".meal-entry")).toHaveCount(2)
  await page.reload()
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  await button(page, "记饮食").click()
  await text.fill("半份阿婆私房菜")
  await expect(panel.locator(".sum-line")).toContainText("350 千卡")
  await text.fill("100克阿婆私房菜")
  await expect(panel.locator(".sum-line")).toContainText("175 千卡")
  await expect(panel.getByText(/未计入/)).toHaveCount(0)
  await text.fill("一瓶无糖可乐")
  await expect(panel.locator(".sum-line")).toContainText("0 千卡")
  await save.click()
  await expect(panel).toHaveCount(0)
})

test("copy failure shows selectable text and permits a manual estimate paste", async ({ page }) => {
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined }),
  )
  await button(page, "记饮食").click()
  const panel = dialog(page)
  const text = panel.getByRole("textbox").first()
  await text.fill("阿婆私房菜")
  await button(panel, "复制提问给 ChatGPT").click()
  await expect(panel.getByLabel("长按复制提问")).toHaveValue(/阿婆私房菜/)
  await text.fill("GH|阿婆私房菜|200g|350|22|25|18|3")
  await expect(panel.locator(".sum-line")).toContainText("350 千卡")
  await expect(button(panel, "保存记录")).toBeEnabled()
  await button(panel, "关闭").click()
  await openTab(page, "饮食")
  await expect(page.locator(".meal-entry")).toHaveCount(0)
})

test("personal records open in one tap, reconcile prior weights, filter and restore on undo", async ({
  page,
  journal: worker,
}, info) => {
  const header = button(page, "个人纪录")
  await expect(header).toBeInViewport({ ratio: 0.95 })
  await header.click()
  await expect(page.locator("#best-list")).toContainText("第一组负重训练")
  await header.click()
  const db = await worker.getD1Database("DB")
  const owner = createHash("sha256").update("gymhack:synthetic-owner").digest("hex")
  const date = (ago) => new Date(Date.now() - ago * 86400000).toISOString().slice(0, 10)
  const items = [
    { name: "卧推", kg: 72.5, date: date(17) },
    { name: "哑铃卧推", kg: 16.5, date: date(2), perHand: true },
    { name: "辅助引体", kg: 27, date: date(3), assisted: true },
    { name: "坐姿腿弯举", kg: 23.25, date: date(4) },
    { name: "史密斯上斜卧推", kg: 62.5, date: date(5) },
    { name: "宽距高位下拉", kg: 54, date: date(6) },
    { name: "窄距高位下拉", kg: 47.5, date: date(7) },
    { name: "固定器械练习架（左侧上肢）", kg: 15, date: date(8) },
    { name: "腿举", kg: 177.5, date: date(402) },
  ]
  const save = (e) =>
    db
      .prepare("INSERT INTO entries(owner,id,rev,payload) VALUES (?,?,?,?)")
      .bind(owner, e.id, Date.now() + "-" + randomUUID(), JSON.stringify({ created: Date.now(), ...e }))
  await db.batch([
    save({ id: "benchmarks", kind: "benchmarks", source: "Dot", date: date(2), items }),
    ...[
      [12, 70, 9],
      [9, 75, 5],
      [7, 67.5, 8],
      [1, 77.5, 4],
    ].map(([ago, kg, reps]) =>
      save({
        id: randomUUID(),
        kind: "workout",
        date: date(ago),
        name: "平板卧推",
        kg,
        reps,
        sets: 3,
        unit: "次",
      }),
    ),
  ])
  await page.reload()
  await expect(header).toContainText("9 个动作")
  await expect(header).toBeInViewport({ ratio: 0.95 })
  await frame(page, info, "record-home")
  const name = header.locator(".best-feature > span")
  const weight = header.locator(".best-feature b")
  await expect(name).toHaveText("卧推")
  await expect(weight).toContainText("77.5 kg")
  const label = await name.boundingBox()
  const value = await weight.boundingBox()
  const gap = value.x - (label.x + label.width)
  expect(gap).toBeGreaterThanOrEqual(0)
  expect(gap).toBeLessThanOrEqual(16)
  expect(Math.abs(label.y + label.height / 2 - (value.y + value.height / 2))).toBeLessThan(6)
  await header.click()
  const rows = page.locator(".best-row")
  await expect(rows).toHaveCount(9)
  await expect(rows.first()).toContainText("77.5 kg × 4")
  await expect(rows.nth(1)).toContainText("单只")
  await expect(rows.nth(2)).toContainText("辅助越少越好")
  await expect(rows.first()).toBeInViewport()
  await frame(page, info, "records")
  const opened = await header.boundingBox()
  await rows.first().click()
  const details = page.locator(".best-details")
  await expect(details).toContainText("最佳组 77.5 kg × 4 次")
  await expect(details).toContainText("Dot 旧纪录")
  await expect(details).toContainText("预估 1RM")
  await expect(details.locator("circle")).toHaveCount(5)
  await frame(page, info, "record-curve")
  await rows.nth(2).click()
  await expect(details).toContainText("原表只记录了重量和日期")
  await expect(details).not.toContainText("1RM")
  await expect(details.locator(".best-chart svg")).toHaveCount(0)
  const search = page.getByLabel("搜索动作", { exact: true })
  await search.fill("宽握")
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText("宽距高位下拉")
  await search.fill("找不到的项目")
  await expect(page.locator("#best-list")).toContainText("没有匹配")
  await button(page, "清空搜索").click()
  await expect(rows).toHaveCount(9)
  // Force the header to stick even when all nine rows fit on a tall screen.
  await page
    .locator(".personal-bests")
    .evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top + 120))
  await expect(header).toBeInViewport({ ratio: 0.99 })
  const pinned = await frame(page, info, "records-sticky")
  const box = await header.boundingBox()
  expect(box.y).toBeLessThanOrEqual(opened.y + 1)
  // Both rounded corners must mask the list's scrolling side borders and paper.
  const { data, info: image } = await sharp(pinned).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const pixel = (x, y) => {
    const offset = (y * image.width + x) * image.channels
    return data.subarray(offset, offset + image.channels)
  }
  const left = Math.round(box.x)
  const right = Math.round(box.x + box.width) - 1
  const y = Math.round(box.y) + 2
  for (let i = 0; i < 3; i++) {
    expect(pixel(left + i, y)).toEqual(pixel(left - 6, y))
    expect(pixel(right - i, y)).toEqual(pixel(right + 6, y))
  }
  await rows.last().scrollIntoViewIfNeeded()
  await expect(header).toBeInViewport()
  await header.click()
  await expect(header).toHaveAttribute("aria-expanded", "false")
  await expect(button(page, "文字快记")).toBeInViewport()
  await recordQuick(page, "卧推八十五公斤两组六次")
  await expect(page.getByText("已练 2 组")).toBeVisible()
  await expect(page.locator(".workout-row")).toContainText("新高")
  await header.click()
  await expect(rows.first()).toContainText("85 kg × 6")
  await button(page, "撤销").click()
  await expect(rows.first()).toContainText("77.5 kg × 4")
  await header.click()
  await openTab(page, "健康")
  await page.goto(origin + "/#records")
  await expect(header).toHaveAttribute("aria-expanded", "true")
  await expect(rows.first()).toBeInViewport()
  await page.reload()
  await expect(rows).toHaveCount(9)
  await expect(rows.first()).toBeInViewport()
  await header.click()
  await expect(page).toHaveURL(/#today$/)
})

test("alpine dashboard keeps plan progress, real records and daily targets in reach", async ({
  page,
  journal: worker,
}, info) => {
  const header = button(page, "个人纪录")
  await expect(header.locator(".best-feature")).toHaveCount(0)
  const db = await worker.getD1Database("DB")
  const owner = createHash("sha256").update("gymhack:synthetic-owner").digest("hex")
  const today = await page.evaluate(() => new Date().toLocaleDateString("sv-SE"))
  const date = (ago) => new Date(Date.parse(today) - ago * 86400000).toISOString().slice(0, 10)
  const fixture = (data) => {
    const row = { created: Date.now(), id: randomUUID(), date: today, ...data }
    return db
      .prepare("INSERT INTO entries(owner,id,rev,payload) VALUES (?,?,?,?)")
      .bind(owner, row.id, Date.now() + "-" + randomUUID(), JSON.stringify(row))
  }
  const exercises = [
    ["杠铃卧推", 82.5, "8次"],
    ["坐姿划船", 60, "10次"],
    ["哑铃推肩", 17.5, "8次"],
    ["高位下拉", 52.5, "10次"],
  ].map(([name, load, reps]) => ({ id: randomUUID(), name, load, reps, sets: 4, note: "" }))
  const day = { id: "upper", title: "上肢力量", weekday: null, note: "", exercises }
  const workout = { kind: "workout", name: "杠铃卧推", unit: "次", sets: 4, reps: 8 }
  await db.batch([
    fixture({ kind: "plan", id: "plan", days: [day] }),
    fixture({ kind: "session", id: "session:" + today, day: day.id }),
    ...[44.2, 44.1, 44.6, 44.7, 45.1, 44.9, 45.3, 45.9, 45.7, 46.3, 46.1, 46.8].map((value, i) => {
      const day = date((11 - i) * 2)
      return fixture({
        kind: "health",
        id: "health:" + day + ":vo2",
        metric: "vo2",
        date: day,
        value,
        source: "手动",
      })
    }),
    fixture({
      kind: "health",
      id: "health:" + today + ":rhr",
      metric: "rhr",
      date: today,
      value: 56,
      source: "手动",
    }),
    ...[70, 72.5, 75, 72.5, 77.5, 80, 82.5].map((kg, i) =>
      fixture({ ...workout, date: date((6 - i) * 3), kg }),
    ),
    fixture({ ...workout, name: "坐姿划船", kg: 60, sets: 3, reps: 10 }),
    fixture({
      kind: "preferences",
      id: "preferences",
      goalMode: "manual",
      kcal: 2600,
      protein: 130,
      fiber: 36,
      fat: 72,
      carbs: 358,
      times: { protein: "20:00", creatine: "09:00", fish: "12:30", vitamin: "09:00" },
      doses: { creatine: "5 g", fish: "1 粒", vitamin: "1 片" },
    }),
    fixture({
      kind: "food",
      name: "鸡肉饭",
      meal: "午餐",
      portion: "一碗",
      kcal: 910,
      protein: 67,
      fiber: 8,
      fat: 22,
      carbs: 111,
    }),
    fixture({
      kind: "food",
      name: "鸡蛋燕麦",
      meal: "早餐",
      portion: "一份",
      kcal: 730,
      protein: 29,
      fiber: 11,
      fat: 24,
      carbs: 99,
    }),
  ])
  await page.reload()
  await expect(page.locator(".hero-report")).toContainText("7 / 16 组")
  await expect(page.locator(".set-track .filled")).toHaveCount(7)
  await expect(header).toContainText("82.5 kg")
  await expect(header.locator(".best-spark")).toHaveCount(0)
  const next = button(page, "记录下一组 坐姿划船")
  await expect(next).toContainText("60 kg × 10")
  const calories = page.locator(".summary-meter.kcal")
  await expect(calories).toContainText("1640")
  await expect(page.locator(".summary-meter.protein")).toContainText("96")
  await expect(page.locator(".summary-fiber")).toContainText("19")
  for (const action of [
    button(page, "文字快记"),
    button(page, "手动记录"),
    header,
    next,
    button(page, "记饮食"),
  ]) {
    await expect(action).toBeInViewport({ ratio: 0.98 })
  }
  await expect.poll(() => page.locator(".brand img").evaluate((img) => img.naturalWidth)).toBeGreaterThan(0)
  await frame(page, info, "alpine")
  if (info.project.name === "iphone") {
    await page.setViewportSize({ width: 390, height: 844 })
    await frame(page, info, "alpine-full")
  }
  await next.click()
  await expect(page.getByLabel("重量", { exact: true })).toHaveValue("60")
  await button(page, "保存训练").click()
  await expect(page.locator(".hero-report")).toContainText("8 / 16 组")
  await expect(button(page, "记录下一组 哑铃推肩")).toContainText("17.5 kg")
  await button(page, "撤销").click()
  await expect(next).toBeVisible()
  await button(page, "收起提示").click()
  await openTab(page, "计划")
  await expect(page.locator(".report-row")).toContainText("7 / 16 组")
  await frame(page, info, "alpine-plan")
  await openTab(page, "今日")
  await button(page, "上一周").click()
  await expect(button(page, "回到今天")).toBeVisible()
  await button(page, "回到今天").click()
  await expect(next).toBeVisible()
  await button(page, "查看饮食记录").click()
  await expect(page.locator(".energy-total")).toContainText("1640 / 2600 千卡")
  await expect(page.locator(".energy-left strong")).toHaveText("960")
  await frame(page, info, "alpine-food")
  await openTab(page, "健康")
  await expect(button(page, "每日同步")).toBeInViewport()
  const metrics = page.locator(".metric-select")
  await expect(metrics.locator(".metric-spark")).toHaveCount(1)
  await expect(page.locator(".reading-line b")).toHaveText("46.8")
  await frame(page, info, "alpine-health")
  // Keep every target in view before clicking, so Playwright itself doesn't scroll the page.
  await metrics.evaluate((el) => el.scrollIntoView({ block: "center" }))
  const position = () => metrics.evaluate((el) => [window.scrollY, el.getBoundingClientRect().top])
  const before = await position()
  if (info.project.name !== "desktop") {
    await expect(page.locator(".reading-line")).not.toBeInViewport()
    await frame(page, info, "health-list-before")
  }
  const selectMetric = async (name) => {
    const target = metrics.getByRole("button", { name })
    await expect(target).toBeInViewport({ ratio: 1 })
    await target.click()
    await expect(target).toHaveAttribute("aria-pressed", "true")
    expect(await position()).toEqual(before)
  }
  await selectMetric(/静息心率/)
  await expect(page.locator(".reading-line b")).toHaveText("56")
  if (info.project.name !== "desktop") await frame(page, info, "health-list-after")
  await selectMetric(/心率变异性/)
  await expect(page.locator(".health-chart")).toContainText("还没有心率变异性数据")
  await selectMetric(/体重/)
  await selectMetric(/体脂率/)
  await selectMetric(/VO₂ max/)
  await expect(page.locator(".reading-line b")).toHaveText("46.8")
  await selectMetric(/VO₂ max/)
})

test("failed attempts and undo requests never add a set, and correcting a grouped entry stays reversible", async ({
  page,
}, info) => {
  const panel = await quickPreview(page, "卧推100公斤没上去")
  await expect(panel.locator(".quick-result")).toContainText("未计入")
  await expect(button(panel, "确认记录")).toBeDisabled()
  await frame(page, info, "quick-rejected")
  await button(panel, "关闭").click()
  await expect(page.locator(".workout-row")).toHaveCount(0)
  await recordQuick(page, "卧推八十公斤八个，歇两分钟")
  await expect(page.getByText("已练 1 组")).toBeVisible()
  await expect(page.locator(".rest-strip")).toContainText(/02:00|01:5/)
  await page.locator(".workout-row").click()
  await checkTrainingControls(page)
  await quickPreview(page, "撤销卧推85公斤8次")
  await expect(button(panel, "确认撤销")).toBeDisabled()
  await button(panel, "关闭").click()
  await quickPreview(page, "撤销卧推80公斤8次")
  await expect(button(panel, "确认撤销")).toBeEnabled()
  await expect(page.locator(".workout-row")).toHaveCount(1)
  await confirmQuick(page, "确认撤销")
  await expect(page.locator(".workout-row")).toHaveCount(0)
  await expect(page.locator(".rest-strip")).toHaveCount(0)
  await quickPreview(page, "卧推80公斤3组10次")
  await expect(panel.locator(".quick-result")).toContainText("80 kg × 3 组 × 10 次")
  const input = panel.getByRole("textbox", { name: "训练内容", exact: true })
  await input.fill("卧推 ")
  await input.pressSequentially("80×3×10")
  await expect(panel.locator(".quick-result")).toContainText("80 kg × 3 组 × 10 次")
  await expect(page.locator(".workout-row")).toHaveCount(0)
  await frame(page, info, "quick-grouped")
  await confirmQuick(page)
  await expect(page.locator(".workout-row")).toContainText("3 组 · 最近一组 10 次")
  await expect(page.locator(".rest-strip")).toHaveCount(0)
  await quickPreview(page, "上一组改成七次")
  await expect(panel.locator(".quick-result")).toContainText("只修改最后一组")
  await button(panel, "手动填写").click()
  await expect(panel.getByLabel("每组次数", { exact: true })).toHaveValue("7")
  await expect(panel.getByLabel("组数", { exact: true })).toHaveCount(0)
  await button(panel, "保存修改").click()
  await expect(page.getByText("已练 3 组")).toBeVisible()
  await expect(page.locator(".workout-row")).toContainText("7 次")
  await expect(page.locator(".rest-strip")).toHaveCount(0)
  await button(page, "撤销").click()
  await expect(page.locator(".workout-row")).toContainText("最近一组 10 次")
  await expect(page.getByText("已练 3 组")).toBeVisible()
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
})

test("the plan text entry asks before leaving warmup or switching lifts", async ({ page }, info) => {
  const panel = dialog(page)
  const report = page.locator(".report-row")
  await openTab(page, "计划")
  await button(page, "粘贴计划").click()
  await page.getByLabel("训练计划文本").fill("Day 1 - 上肢\n卧推 1组×8次\n坐姿划船 3组×10次")
  await panel.getByRole("button", { name: /保存训练计划/ }).click()
  await button(page, "安排到这天").click()
  await expect(button(page, "文字快记")).toBeVisible()
  await checkTrainingControls(page)
  await frame(page, info, "quick-plan")
  await quickPreview(page, "卧推80公斤8次，最后一个有人帮")
  await expect(panel.locator(".quick-result")).toContainText("实际完成")
  await button(panel, "关闭").click()
  await quickPreview(page, "热身卧推40公斤10次")
  await expect(panel.locator(".quick-result")).toContainText("热身")
  await frame(page, info, "quick-warmup")
  await confirmQuick(page)
  await expect(report).toContainText("0 / 4 组")
  await expect(page.locator(".rest-strip")).toHaveCount(0)
  await quickPreview(page, "再来1组")
  await expect(button(panel, "确认记为正式组")).toBeEnabled()
  await expect(panel.locator(".quick-result")).toContainText("上一组是热身")
  await confirmQuick(page, "确认记为正式组")
  await expect(report).toContainText("1 / 4 组")
  await button(page, "撤销").click()
  await expect(report).toContainText("0 / 4 组")
  await recordQuick(page, "卧推80公斤8次")
  await expect(report).toContainText("1 / 4 组")
  await recordQuick(page, "歇两分钟", "开始休息")
  await expect(page.locator(".rest-strip")).toContainText(/02:00|01:5/)
  await quickPreview(page, "七个")
  await expect(button(panel, "继续卧推")).toBeEnabled()
  await frame(page, info, "quick-switch")
  await button(panel, "改记坐姿划船").click()
  await expect(panel.getByLabel("重量", { exact: true })).toHaveValue("")
  await expect(panel.getByLabel("每组次数", { exact: true })).toHaveValue("7")
  await button(panel, "关闭").click()
  await expect(report).toContainText("1 / 4 组")
})

test("short entries and explicit corrections preserve the previous rest deadline on undo", async ({
  page,
}, info) => {
  const deadline = () =>
    page.evaluate(() => {
      const key = Object.keys(sessionStorage).find((k) => k.startsWith("gymhack-rest-"))
      return key ? JSON.parse(sessionStorage.getItem(key)).end : null
    })
  await recordQuick(page, "卧推80公斤8次，歇两分钟")
  const original = await deadline()
  expect(original).toBeGreaterThan(0)
  const panel = await quickPreview(page, "七个")
  await expect(panel.locator(".quick-result")).toContainText("80 kg × 1 组 × 7 次")
  expect(await deadline()).toBe(original)
  await confirmQuick(page)
  await expect(page.getByText("已练 2 组")).toBeVisible()
  const second = await deadline()
  expect(second).toBeLessThan(original)
  await quickPreview(page, "上一组改为六次")
  await expect(panel.locator(".quick-result")).toContainText("80 kg × 1 组 × 6 次")
  await frame(page, info, "quick-correction")
  await confirmQuick(page, "修改上一组")
  await expect(page.locator(".workout-row")).toContainText("最近一组 6 次")
  expect(await deadline()).toBe(second)
  await button(page, "撤销").click()
  await expect(page.locator(".workout-row")).toContainText("最近一组 7 次")
  expect(await deadline()).toBe(second)
  await recordQuick(page, "这组七次，歇两分钟")
  await expect(page.getByText("已练 3 组")).toBeVisible()
  await expect.poll(deadline).not.toBe(second)
  // The quick-entry undo remains available after the notification is dismissed.
  await button(page, "收起提示").click()
  await quickPreview(page, "撤销上一组")
  await expect(button(panel, "确认撤销")).toBeEnabled()
  await confirmQuick(page, "确认撤销")
  expect(await deadline()).toBe(second)
  await expect(page.getByText("已练 2 组")).toBeVisible()
  await expect(page.locator(".workout-row")).toContainText("最近一组 7 次")
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
})

test("food quantity prompts preserve the rest of the meal and allow counts or grams", async ({
  page,
}, info) => {
  await button(page, "记饮食").click()
  const panel = dialog(page)
  const text = panel.getByRole("textbox").first()
  const save = button(panel, "保存记录")
  await text.fill("两三个鸡蛋，一碗米饭，三四个饺子")
  await expect(save).toBeDisabled()
  await expect(panel.locator(".quantity-review")).toHaveCount(2)
  await expect(panel.locator(".meal-preview p")).toContainText("2 项待确认份量")
  const rice = panel.getByLabel("米饭克数", { exact: true })
  await rice.fill("120")
  await frame(page, info, "food-count")
  await button(panel, "2 个").click()
  await expect(save).toBeDisabled()
  await expect(panel.locator(".meal-preview p")).toContainText("1 项待确认份量")
  await expect(panel.getByLabel("水煮蛋克数")).toHaveValue("100")
  await button(panel, "4 个").click()
  await expect(panel.getByLabel("猪肉水饺克数")).toHaveValue("80")
  await expect(rice).toHaveValue("120")
  await expect(save).toBeEnabled()
  await text.fill("一份饺子")
  await expect(save).toBeDisabled()
  await panel.getByLabel("猪肉水饺数量").fill("12")
  await button(panel, "按个").click()
  await expect(panel.getByLabel("猪肉水饺克数")).toHaveValue("240")
  await text.fill("三四个饺子")
  await button(panel, "自填").click()
  await panel.getByLabel("猪肉水饺数量").fill("115")
  await button(panel, "按克").click()
  await expect(panel.getByLabel("猪肉水饺克数")).toHaveValue("115")
  await save.click()
  await expect(panel).toHaveCount(0)
  await openTab(page, "饮食")
  await expect(page.locator(".meal-entry")).toHaveCount(1)
})

test("recent foods rescale all fields and only an explicit label changes the next estimate", async ({
  page,
}, info) => {
  const panel = dialog(page)
  const save = button(panel, "保存记录")
  const log = async () => button(page, "记饮食").click()
  const field = (name) => panel.getByLabel(name, { exact: true })
  const text = panel.getByRole("textbox").first()
  const total = panel.locator(".sum-line")
  const recent = panel
    .locator(".stack.tight")
    .filter({ hasText: "最近吃过" })
    .getByRole("button", { name: "熟鸡胸肉", exact: true })
  await log()
  await text.fill("150克熟鸡胸肉")
  await expect(total).toContainText("248 千卡")
  await save.click()
  await expect(panel).toHaveCount(0)
  await log()
  await recent.click()
  await expect(field("热量")).toHaveValue("247.5")
  await field("份量").fill("1碗")
  await expect(save).toBeDisabled()
  await expect(panel.getByText(/无法自动换算/)).toBeVisible()
  await field("份量").fill("75g")
  await expect(field("热量")).toHaveValue("123.75")
  await expect(field("蛋白质")).toHaveValue("23.25")
  await expect(field("碳水")).toHaveValue("0")
  await expect(field("脂肪")).toHaveValue("2.7")
  await expect(field("纤维")).toHaveValue("0")
  await expect(total).toContainText("124 千卡")
  await frame(page, info, "food-rescale")
  await save.click()
  await expect(panel).toHaveCount(0)
  await page.reload()
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  await log()
  await text.fill("150克熟鸡胸肉")
  await expect(total).toContainText("248 千卡")
  await expect(total).toContainText("46.5 g")
  await button(panel, "关闭").click()
  await log()
  await recent.click()
  await expect(field("热量")).toHaveValue("123.75")
  await field("热量").fill("110")
  const remember = panel.getByLabel(/记为个人营养标签/)
  await expect(remember).not.toBeChecked()
  await remember.check()
  await save.click()
  await expect(panel).toHaveCount(0)
  await log()
  await text.fill("150克熟鸡胸肉")
  await expect(total).toContainText("220 千卡")
})

test("manual best leaves workouts intact, yields to a later set and restores automatic history", async ({
  page,
}, info) => {
  await recordQuick(page, "卧推 90×6")
  const header = button(page, "个人纪录")
  const row = page.locator(".best-row")
  const editor = button(page, "编辑个人纪录")
  const save = button(dialog(page), "保存纪录")
  const weight = dialog(page).getByLabel("重量", { exact: true })
  await header.click()
  await expect(row).toContainText("90 kg × 6")
  await row.click()
  await editor.click()
  await expect(save).toBeDisabled()
  await weight.fill("0")
  await save.click()
  await expect(dialog(page).getByRole("alert")).toContainText("大于 0")
  await weight.fill("80")
  await dialog(page).getByLabel("次数", { exact: true }).fill("8")
  await save.click()
  await expect(row).toContainText("80 kg × 8")
  await expect(page.locator(".best-details")).toContainText("手动修正")
  await expect(page.locator(".volume-tag")).toHaveText("540 kg")
  await button(page, "收起提示").click()
  await frame(page, info, "manual-best")
  await editor.click()
  await expect(dialog(page)).toContainText("历史最佳 90 kg")
  await frame(page, info, "best-editor")
  await button(dialog(page), "关闭").click()
  await header.click()
  await recordQuick(page, "卧推 85×5")
  await expect(page.locator(".workout-row")).toContainText("新高")
  await expect(page.locator(".volume-tag")).toHaveText("965 kg")
  await header.click()
  await expect(row).toContainText("85 kg × 5")
  await row.click()
  await editor.click()
  await button(dialog(page), "恢复自动计算").click()
  await expect(row).toContainText("90 kg × 6")
  await button(page, "撤销").click()
  await expect(row).toContainText("85 kg × 5")
  await expect(page.locator(".volume-tag")).toHaveText("965 kg")
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
})

test("quick delete by swipe and long press respects group size, undo and rest deadline", async ({
  page,
}, info) => {
  await recordQuick(page, "卧推 60×3×8")
  await button(page, "收起提示").click()
  const group = page.locator(".workout-row")
  await group.click()
  const entry = page.locator(".workout-entry").first()
  const line = entry.locator(".line-button")
  const shown = () => expect(entry).toHaveAttribute("data-open", "true")
  const hidden = () => expect(entry).toHaveAttribute("data-open", "false")
  const gesture = async (dx, dy = 0) => {
    await entry.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }))
    const box = await entry.boundingBox()
    const x = box.x + (dx < 0 ? 0.8 : 0.15) * box.width,
      y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    if (dx || dy) await page.mouse.move(x + dx, y + dy, { steps: 6 })
    else await shown()
    await page.mouse.up()
  }
  await gesture(-12, 50)
  await hidden()
  await expect(dialog(page)).toHaveCount(0)
  await gesture(-110)
  await shown()
  await frame(page, info, "quick-delete")
  await gesture(80)
  await hidden()
  await gesture(0)
  await button(entry, "删 1 组").click()
  await expect(group).toContainText("2 组")
  await expect(page.locator(".volume-tag")).toHaveText("960 kg")
  await button(page, "撤销").click()
  await expect(group).toContainText("3 组")
  await gesture(-110)
  await button(entry, "删整条").click()
  await expect(button(entry, "确认删除 3 组")).toBeVisible()
  await page.locator(".set-stats").click()
  await hidden()
  await expect(group).toContainText("3 组")
  await gesture(0)
  await button(entry, "删整条").click()
  await button(entry, "确认删除 3 组").click()
  await expect(group).toHaveCount(0)
  await button(page, "撤销").click()
  await expect(group).toContainText("3 组")
  await recordQuick(page, "卧推 65×6")
  if ((await group.getAttribute("aria-expanded")) === "false") await group.click()
  await expect(line).toContainText("65 kg")
  await line.click()
  await expect(dialog(page)).toHaveAccessibleName("编辑训练")
  await button(dialog(page), "关闭").click()
  const deadline = () =>
    page.evaluate(() => {
      const key = Object.keys(sessionStorage).find((k) => k.startsWith("gymhack-rest-"))
      return key ? JSON.parse(sessionStorage.getItem(key)).end : null
    })
  const original = await deadline()
  expect(original).toBeGreaterThan(0)
  await gesture(-110)
  await frame(page, info, "delete-one")
  await button(entry, "删除").click()
  await expect(group).toContainText("3 组")
  await expect.poll(deadline).toBeNull()
  await button(page, "撤销").click()
  await expect(group).toContainText("4 组")
  await expect.poll(deadline).toBe(original)
  await expect(page.locator(".rest-strip")).toBeVisible()
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
})

test("health shortcut runs from the tab and waits for a new receipt", async ({ page }, info) => {
  await openTab(page, "健康")
  await button(page, "连接 Apple 健康").click()
  const paired = page.waitForResponse(
    (r) => r.url().endsWith("/api/shortcut") && r.request().method() === "POST",
  )
  await button(dialog(page), "生成配对密钥").click()
  const { key } = await (await paired).json()
  await expect(button(dialog(page), "复制配对密钥").first()).toBeVisible()
  await button(dialog(page), "关闭").click()
  const run = page.locator(".health-sync-run")
  const status = page.locator(".health-sync-status")
  const submit = (kg) =>
    page.evaluate(
      async ({ key, kg }) => {
        const date = new Date(Date.now() - 86400000).toLocaleDateString("sv-SE")
        const res = await fetch("/api/shortcut/submit", {
          method: "POST",
          headers: { "X-GymHack-Key": key, "Content-Type": "application/json" },
          body: JSON.stringify({
            bodyMass: kg + "|kg|" + date + (kg === 75 ? " 01:00 +0800" : " 02:00 +0800"),
            rhr: "55|次/分钟|" + date + " 01:00 +0800",
            vo2: "41|mL/kg/min|" + date + " 01:00 +0800",
          }),
        })
        return res.status
      },
      { key, kg },
    )
  const resume = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")))
  await expect(run).toHaveAttribute(
    "href",
    "shortcuts://run-shortcut?name=" + encodeURIComponent("GymHack 健康同步"),
  )
  await expect(run).toHaveText("立即同步")
  expect(await submit(75)).toBe(200)
  await resume()
  await expect(status).toContainText("上次同步")
  await expect(page.locator(".metric-select")).toContainText("75")
  await frame(page, info, "health-run")
  if (info.project.name === "desktop") {
    await run.click()
    await expect(dialog(page)).toContainText("iPhone")
    return
  }
  // Stop at the OS boundary. Let the production Worker process test submissions.
  await page.evaluate(() =>
    document.addEventListener("click", (e) => {
      if (e.target.closest(".health-sync-run")) e.preventDefault()
    }),
  )
  await run.click()
  await expect(status).toHaveAttribute("data-phase", "waiting")
  const oldReceipt = page.waitForResponse((r) => r.url().endsWith("/api/shortcut"))
  await resume()
  await oldReceipt
  await expect(run).toHaveAttribute("aria-disabled", "true")
  await expect(status).toContainText("等待")
  expect(await submit(76)).toBe(200)
  await resume()
  await expect(status).toHaveAttribute("data-phase", "updated")
  await expect(run).toHaveText("立即同步")
  await frame(page, info, "health-receipt")
  await run.click()
  expect(await submit(76)).toBe(200)
  await resume()
  await expect(status).toHaveAttribute("data-phase", "unchanged")
  await run.click()
  await page.clock.setFixedTime(new Date(Date.now() + 20000))
  await resume()
  await expect(status).toHaveAttribute("data-phase", "timeout")
  await expect(run).toHaveText("立即同步")
})

test("quick draft swaps order and fixes a group-only entry without saving or losing rest", async ({
  page,
}, info) => {
  const panel = await quickPreview(page, "卧推 60 8 3")
  const input = panel.getByLabel("训练内容", { exact: true })
  const preview = panel.locator(".quick-result")
  const correction = button(panel, "改为 3 组 × 8 次")
  await expect(preview).toContainText("60 kg × 8 组 × 3 次")
  await expect(correction).toBeVisible()
  await frame(page, info, "quick-order")
  // A normal click auto-scrolls off-screen controls into view. Check the
  // initial layout with only the space above the software keyboard available.
  if (info.project.name !== "desktop") {
    const available = info.project.name === "compact" ? 272 : 380
    await page.evaluate((height) => {
      Object.defineProperty(window.visualViewport, "height", { configurable: true, value: height })
      window.visualViewport.dispatchEvent(new Event("resize"))
    }, available)
    const boxes = await panel.evaluate((el) => {
      const bounds = (selector) => el.querySelector(selector).getBoundingClientRect().toJSON()
      return {
        field: bounds("textarea"),
        head: bounds(".panel-head"),
        action: bounds(".quick-choice button"),
        footer: bounds(".panel-actions"),
        submit: bounds(".panel-actions .primary"),
      }
    })
    expect(boxes.field.top).toBeGreaterThanOrEqual(boxes.head.bottom - 1)
    expect(boxes.action.top).toBeGreaterThanOrEqual(boxes.field.bottom)
    expect(boxes.action.height).toBeGreaterThanOrEqual(44)
    expect(boxes.action.bottom).toBeLessThanOrEqual(boxes.footer.top + 1)
    expect(boxes.submit.height).toBeGreaterThanOrEqual(44)
    expect(boxes.submit.bottom).toBeLessThanOrEqual(available)
    await page.evaluate(() => {
      delete window.visualViewport.height
      window.visualViewport.dispatchEvent(new Event("resize"))
    })
  }
  await correction.click()
  await expect(input).toHaveValue("卧推 60×3×8")
  await expect(preview).toContainText("60 kg × 3 组 × 8 次")
  await expect(page.locator(".workout-row")).toHaveCount(0)
  await button(panel, "还原输入").click()
  await expect(input).toHaveValue("卧推 60 8 3")
  await correction.click()
  await input.fill("卧推 60kg 8组3次")
  await expect(preview).toContainText("60 kg × 8 组 × 3 次")
  await expect(button(panel, "还原输入")).toHaveCount(0)
  await expect(correction).toHaveCount(0)
  await input.fill("补记器械卧推 60 3 8")
  await expect(preview).toContainText("器械卧推")
  await expect(preview).toContainText("60 kg × 3 组 × 8 次")
  await expect(page.locator(".workout-row")).toHaveCount(0)
  await input.fill("高位下拉 52.5kg×10组，休息两分钟")
  await expect(preview).toContainText("52.5 kg × 10 组")
  await frame(page, info, "quick-groups-only")
  await button(panel, "改为 1 组 × 10 次").click()
  await expect(preview).toContainText("52.5 kg × 1 组 × 10 次")
  await expect(page.locator(".workout-row,.rest-strip")).toHaveCount(0)
  await frame(page, info, "quick-adjusted")
  await confirmQuick(page)
  await expect(page.locator(".workout-row")).toContainText("1 组 · 最近一组 10 次")
  await expect(page.locator(".volume-tag")).toHaveText("525 kg")
  await expect(page.locator(".rest-strip")).toContainText(/02:00|01:5/)
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
})

test("quick draft separates mixed loads and different counts, rejects partial writes, and undoes the batch", async ({
  page,
}, info) => {
  const panel = await quickPreview(page, "卧推 60kg×8，65×7")
  const preview = panel.locator(".quick-result")
  const input = panel.getByLabel("训练内容", { exact: true })
  await expect(preview).toContainText("共 2 组")
  await expect(preview.locator(".line")).toHaveCount(2)
  await expect(preview).toContainText("60 kg × 1 组 × 8 次")
  await expect(preview).toContainText("65 kg × 1 组 × 7 次")
  await frame(page, info, "quick-mixed")
  for (const invalid of [
    "卧推 60kg×8，65×7.5",
    "卧推 60×8，65×7-9",
    "卧推 60×8，65×",
    "卧推 60 8 8 7",
    "卧推60公斤4组 8/8/7",
  ]) {
    await input.fill(invalid)
    await expect(button(panel, "确认记录")).toBeDisabled()
    await expect(preview.locator(".line")).toHaveCount(0)
    await expect(preview.locator(".quick-choice")).toHaveCount(0)
  }
  await expect(page.locator(".workout-row")).toHaveCount(0)
  await input.fill("卧推60kg 8/8/7")
  await expect(preview).toContainText("共 3 组")
  await expect(preview.locator(".line")).toHaveCount(3)
  await frame(page, info, "quick-counts")
  await confirmQuick(page)
  await expect(page.locator(".workout-row")).toContainText("3 组 · 最近一组 7 次")
  await expect(page.locator(".volume-tag")).toHaveText("1380 kg")
  await expect(page.locator(".rest-strip")).toHaveCount(0)
  await button(page, "撤销").click()
  await expect(page.locator(".workout-row")).toHaveCount(0)
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
})

test("quick draft asks for the missing unit, edits only the last set and keeps follow-ups separate", async ({
  page,
}, info) => {
  await recordQuick(page, "卧推 60×3×8")
  const panel = await quickPreview(page, "上一组改成7")
  const preview = panel.locator(".quick-result")
  await expect(button(panel, "修改上一组")).toBeDisabled()
  await expect(button(panel, "7 次")).toBeVisible()
  await expect(button(panel, "7 kg")).toBeVisible()
  await frame(page, info, "quick-choose-unit")
  await button(panel, "7 kg").click()
  await expect(preview).toContainText("7 kg × 1 组 × 8 次")
  await button(panel, "还原输入").click()
  await button(panel, "7 次").click()
  await expect(preview).toContainText("60 kg × 1 组 × 7 次")
  await expect(preview).toContainText("只修改最后一组")
  await expect(page.locator(".volume-tag")).toHaveText("1440 kg")
  await confirmQuick(page, "修改上一组")
  await expect(page.locator(".workout-row")).toContainText("3 组 · 最近一组 7 次")
  await expect(page.locator(".volume-tag")).toHaveText("1380 kg")
  await expect(page.locator(".rest-strip")).toHaveCount(0)
  await quickPreview(page, "上一组重量改成62.5")
  await expect(preview).toContainText("62.5 kg × 1 组 × 7 次")
  await button(panel, "关闭").click()
  await quickPreview(page, "6")
  await expect(button(panel, "确认记录")).toBeDisabled()
  await button(panel, "6 次").click()
  await expect(preview).toContainText("60 kg × 1 组 × 6 次")
  await confirmQuick(page)
  await expect(page.locator(".workout-row")).toContainText("4 组 · 最近一组 6 次")
  await expect(page.locator(".rest-strip")).toBeVisible()
  await quickPreview(page, "60 8，65 7")
  await expect(preview).toContainText("共 2 组")
  await expect(preview.locator(".line").last()).toContainText("卧推")
  await expect(preview.locator(".line").last()).toContainText("65 kg × 1 组 × 7 次")
  await button(panel, "关闭").click()
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
})
test("food aliases and portions persist across reloads while explicit measures win", async ({
  page,
}, info) => {
  const panel = dialog(page)
  const text = panel.getByRole("textbox").first()
  const save = button(panel, "保存记录")
  const log = () => button(page, "记饮食").click()
  const synced = async () => {
    await expect(panel).toHaveCount(0)
    await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  }
  await log()
  await text.fill("瑞幸生椰拿铁")
  await expect(panel.locator(".sum-line")).toContainText("179 千卡")
  await button(panel, "瑞幸生椰拿铁（大杯）按标签修改").click()
  const apply = button(panel, "使用标签数值")
  await panel.getByLabel("热量", { exact: true }).fill("196")
  const aliases = panel.getByLabel("别名（选填）")
  await aliases.fill("2杯")
  await expect(apply).toBeDisabled()
  await aliases.fill("早咖、我的生椰")
  await apply.scrollIntoViewIfNeeded()
  await frame(page, info, "food-alias")
  await apply.click()
  await text.fill("一个鸡蛋")
  await expect(panel.locator(".sum-line")).toContainText("274 千卡")
  await expect(panel.locator(".portion")).toHaveCount(2)
  await text.fill("")
  await expect(panel.locator(".sum-line")).toContainText("196 千卡")
  await save.click()
  await synced()
  await page.reload()
  await synced()
  await log()
  await text.fill("半杯早咖")
  await expect(panel.locator(".sum-line")).toContainText("98 千卡")
  await expect(panel.locator(".serving-memory")).toHaveText("个人标签")
  await text.fill("早咖，185克鸡胸肉")
  await expect(panel.locator(".portion")).toHaveCount(2)
  await save.click()
  await synced()
  await log()
  await text.fill("185g熟鸡胸肉")
  await save.click()
  await synced()
  await page.reload()
  await synced()
  await log()
  await expect(panel.locator(".food-favorites").getByRole("button").first()).toContainText("熟鸡胸肉")
  await frame(page, info, "food-habits")
  await text.fill("鸡胸肉，半杯我的生椰")
  await expect(panel.getByLabel("熟鸡胸肉克数")).toHaveValue("185")
  await expect(panel.getByLabel("瑞幸生椰拿铁（大杯）毫升")).toHaveValue("236.5")
  await expect(panel.locator(".sum-line")).toContainText("403 千卡")
  await expect(panel.locator(".serving-memory").first()).toHaveText("常用份量")
  await frame(page, info, "food-learned")
  await text.fill("75克鸡胸肉")
  await expect(panel.getByLabel("熟鸡胸肉克数")).toHaveValue("75")
  await text.fill("")
  await panel.locator(".food-favorites").getByRole("button").first().click()
  await expect(panel.getByLabel("熟鸡胸肉克数")).toHaveValue("185")
  await text.fill("两杯早咖")
  await expect(panel.getByLabel("瑞幸生椰拿铁（大杯）毫升")).toHaveValue("946")
  await expect(panel.locator(".sum-line")).toContainText("697 千卡")
  await button(panel, "关闭").click()
})

test("chain menus support mixed orders, additional picks and incomplete combos", async ({ page }, info) => {
  const panel = dialog(page)
  const text = panel.getByRole("textbox").first()
  const save = button(panel, "保存记录")
  const requests = []
  page.on("request", (r) => {
    if (r.method() === "POST" || !r.url().startsWith(origin)) requests.push(r.method())
  })
  await button(page, "记饮食").click()
  await text.fill("肯德基全家桶")
  await expect(panel.getByText(/套餐内容因门店而异/)).toBeVisible()
  await expect(save).toBeDisabled()
  await text.fill("没吃麦当劳巨无霸套餐（中薯+中可）")
  await expect(panel.locator(".portion")).toHaveCount(0)
  await expect(save).toBeDisabled()
  await text.fill("两份肯德基香辣鸡腿堡套餐（中薯＋中可）")
  await expect(panel.locator(".portion")).toHaveCount(3)
  await expect(panel.locator(".sum-line")).toContainText("1958 千卡")
  await expect(save).toBeEnabled()
  await text.fill("麦当劳 巨无霸 两份中薯 一杯零度可乐")
  await expect(panel.locator(".sum-line")).toContainText("1091 千卡")
  await text.fill("肯德基香辣鸡腿堡、两只烤翅、一杯瑞幸生椰拿铁")
  await expect(panel.locator(".portion")).toHaveCount(3)
  await expect(panel.locator(".sum-line")).toContainText("884 千卡")
  await frame(page, info, "food-order")
  await text.fill("海底捞半份肥牛，半份虾滑，一勺麻酱")
  await expect(panel.locator(".sum-line")).toContainText("361 千卡")
  await expect(panel.getByLabel("海底捞肥牛卷克数")).toHaveValue("100")
  await text.fill("一个鸡蛋，麦当劳")
  await expect(save).toBeDisabled()
  await expect(panel.locator(".missing-food")).toHaveCount(0)
  await frame(page, info, "food-menu")
  await button(panel, "添加麦当劳巨无霸").click()
  await expect(panel.getByLabel("水煮蛋克数")).toHaveValue("50")
  await button(panel, "添加麦当劳薯条（中份）").click()
  await expect(panel.locator(".portion")).toHaveCount(3)
  await expect(panel.locator(".sum-line")).toContainText("880 千卡")
  await button(panel, "关闭餐品列表").click()
  await expect(panel.locator(".food-menu")).toHaveCount(0)
  await expect(save).toBeEnabled()
  expect(requests).toEqual([])
  await save.click()
  await expect(panel).toHaveCount(0)
  await openTab(page, "饮食")
  await expect(page.locator(".meal-entry")).toHaveCount(3)
  await button(page, "记饮食").click()
  await button(panel, "霸王茶姬").click()
  await expect(text).toHaveValue("霸王茶姬")
  await expect(button(panel, "添加霸王茶姬伯牙绝弦（中杯）")).toBeVisible()
  await panel.getByRole("button", { name: /换一批/ }).click()
  await expect(button(panel, "添加霸王茶姬伯牙绝弦（中杯）")).toHaveCount(0)
  await text.fill("大杯霸王茶姬伯牙绝弦三分糖，林里鸭屎香半糖")
  await expect(panel.locator(".portion")).toHaveCount(2)
  await frame(page, info, "food-tea")
  await button(panel, "关闭").click()
})

test("nutrition label calculator converts kJ, parses pasted tables, logs meals and reuses personal labels", async ({
  page,
}, info) => {
  const external = []
  const writes = []
  page.on("request", (r) => {
    if (!r.url().startsWith(origin)) external.push(r.url())
    if (r.method() === "POST") writes.push(r.url())
  })

  // 1. One-tap shortcut from Today's NutritionCard jumps straight to the Food page card and focuses energy.
  await button(page, "算热量").click()
  const card = page.locator("#nutrition-label-calculator")
  await expect(card).toBeVisible()
  const energy = card.getByRole("textbox", { name: "包装能量", exact: true })
  await expect(energy).toBeFocused()
  await expect(card).toHaveCSS("scroll-margin-top", "8px")
  await expect(card.locator("textarea")).toHaveCSS("font-size", "16px")
  await frame(page, info, "food-label-empty")

  // 2. Quick kJ -> kcal lookup works immediately without entering name or eaten amount, and clears cleanly.
  await energy.fill("2862")
  await expect(card.locator(".label-energy-readout")).toContainText("≈ 684 大卡")
  await expect(card.locator(".label-energy-readout")).toContainText("每 100 克")
  expect(writes).toEqual([])
  await button(card, "清空").click()
  await expect(energy).toHaveValue("")

  // 3. Column-order 12-row iOS Live Text paste fills all 5 main nutrients and ignores sub-fats/sugars/NRV%.
  const paste = card.getByRole("textbox", { name: "扫描或粘贴成分表", exact: true })
  await paste.fill(
    [
      "营养成分表",
      "项目",
      "能量",
      "蛋白质",
      "脂肪",
      "-饱和脂肪",
      "-ω-3多不饱和脂肪酸",
      "碳水化合物",
      "-糖",
      "膳食纤维",
      "钠",
      "钾",
      "镁",
      "锌",
      "每100克",
      "2862千焦",
      "15.0克",
      "63.4克",
      "5.5克",
      "6860毫克",
      "12.6克",
      "3.7克",
      "5.9克",
      "0毫克",
      "388毫克",
      "190毫克",
      "2.96毫克",
      "NRV%",
      "34%",
      "25%",
      "106%",
      "28%",
      "4%",
      "24%",
      "0%",
      "19%",
      "63%",
      "27%",
    ].join("\n"),
  )
  await expect(card.locator(".label-parse-note.ok")).toContainText("已识别")
  await expect(energy).toHaveValue("2862")
  await expect(card.getByLabel("蛋白质", { exact: true })).toHaveValue("15.0")
  await expect(card.getByLabel("脂肪", { exact: true })).toHaveValue("63.4")
  await expect(card.getByLabel("碳水化合物", { exact: true })).toHaveValue("12.6")
  await expect(card.getByLabel("膳食纤维", { exact: true })).toHaveValue("5.9")

  // 4. Enter food name, eaten 30g, alias, verify scaled preview & daily impact, and save.
  await card.getByLabel("食物名称", { exact: true }).fill("原味核桃仁")
  await button(card, "30g").click()
  await card.getByLabel("标签别名", { exact: true }).fill("罐装核桃")
  await expect(card.locator(".label-preview")).toContainText("本次 30g · 205 大卡")
  await expect(card.locator(".label-preview")).toContainText("蛋白质 4.5 g")
  await expect(card.locator(".label-preview")).toContainText("脂肪 19 g · 碳水 3.8 g · 纤维 1.8 g")
  await frame(page, info, "food-label-filled")

  await button(card, "记入今日饮食").click()
  await expect(page.locator(".toast")).toContainText("已记录 205 千卡")
  await expect(page.locator(".meal-entry")).toContainText("原味核桃仁")
  await expect(page.locator(".meal-entry")).toContainText("205 千卡")
  await expect(energy).toHaveValue("")
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  expect(external).toEqual([])

  // 5. Reload and verify personal label recalls 30g for bare name (never 100g) and scales 100g back to 684 kcal.
  await page.reload()
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  await openTab(page, "饮食")
  await button(page, "记饮食").click()
  const panel = dialog(page)
  const text = panel.getByRole("textbox").first()
  await text.fill("原味核桃仁")
  await expect(panel.getByLabel("原味核桃仁克数")).toHaveValue("30")
  await expect(panel.locator(".sum-line")).toContainText("205 千卡")
  await text.fill("罐装核桃 100克")
  await expect(panel.getByLabel("原味核桃仁克数")).toHaveValue("100")
  await expect(panel.locator(".sum-line")).toContainText("684 千卡")
  await expect(panel.locator(".sum-line")).toContainText("蛋白质 15 g")
  await expect(panel.locator(".sum-line")).toContainText("纤维 5.9 g")
  await button(panel, "关闭").click()

  // 6. Zero-kcal packaged drink saves cleanly and can be undone.
  await button(card, "每100毫升").click()
  await energy.fill("0")
  await card.getByLabel("食物名称", { exact: true }).fill("无糖乌龙茶")
  await card.getByLabel("本次实吃", { exact: true }).fill("500")
  await button(card, "记入今日饮食").click()
  await expect(page.locator(".meal-entry").filter({ hasText: "无糖乌龙茶" })).toContainText("0 千卡")
  await page.locator(".toast").getByRole("button", { name: "撤销", exact: true }).click()
  await expect(page.locator(".meal-entry").filter({ hasText: "无糖乌龙茶" })).toHaveCount(0)

  // 7. Per-serving packaged catalog food (燕麦 30g) honors 1份 / 半份 in quick entry.
  await button(card, "每份").click()
  await card.getByLabel("每份净含量（选填）", { exact: true }).fill("30")
  await energy.fill("480")
  await card.getByLabel("蛋白质", { exact: true }).fill("4")
  await card.getByLabel("脂肪", { exact: true }).fill("2")
  await card.getByLabel("碳水化合物", { exact: true }).fill("19")
  await card.getByLabel("膳食纤维", { exact: true }).fill("3")
  await card.getByLabel("食物名称", { exact: true }).fill("燕麦")
  await button(card, "记入今日饮食").click()
  await expect(page.locator(".meal-entry").filter({ hasText: "燕麦" })).toContainText("115 千卡")

  await button(page, "记饮食").click()
  await text.fill("半份燕麦")
  await expect(panel.getByLabel("燕麦克数")).toHaveValue("15")
  await expect(panel.locator(".sum-line")).toContainText("57 千卡")
  await button(panel, "关闭").click()

  // 8. A different package with units in the headings, weighed by grams.
  await paste.fill("每份(30克)\n能量（千卡）120\n蛋白质(mg) 1,500")
  await expect(card.locator(".label-energy-readout")).toContainText("≈ 120 大卡")
  await expect(card.getByLabel("蛋白质", { exact: true })).toHaveValue("1.5")
  await card.getByLabel("食物名称", { exact: true }).fill("手作坚果仁")
  await button(card.getByRole("group", { name: "实吃单位" }), "g").click()
  await card.getByLabel("本次实吃", { exact: true }).fill("15")
  await expect(card.locator(".label-preview")).toContainText("本次 15g · 60 大卡")
  await button(card, "记入今日饮食").click()
  await expect(page.locator(".meal-entry").filter({ hasText: "手作坚果仁" })).toContainText("60 千卡")
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  await page.reload()
  await expect(page.getByText("已同步", { exact: true })).toBeAttached()
  await openTab(page, "饮食")
  await button(page, "记饮食").click()
  await text.fill("手作坚果仁")
  await expect(panel.getByLabel("手作坚果仁克数")).toHaveValue("15")
  await text.fill("手作坚果仁 1份")
  await expect(panel.getByLabel("手作坚果仁克数")).toHaveValue("30")
  await expect(panel.locator(".sum-line")).toContainText("120 千卡")
  await button(panel, "关闭").click()
  expect(external).toEqual([])
})

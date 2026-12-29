import "../scripts/sites-env.mjs"
import { test as base, expect } from "@playwright/test"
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
  ".webmanifest": "application/manifest+json",
  ".shortcut": "application/octet-stream",
}
const button = (page, name) => page.getByRole("button", { name, exact: true })
const dialog = (page) => page.getByRole("dialog")
async function frame(page, info, name) {
  await page.evaluate(() => document.fonts.ready)
  await mkdir("outputs/ui", { recursive: true })
  await page.screenshot({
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
test("personal training, speech, meals and progress", async ({ page }, info) => {
  await frame(page, info, "today")
  await button(page, "手动记录").click()
  await expect(dialog(page)).toBeVisible()
  await frame(page, info, "workout")
  await button(page, "关闭").click()
  await page.evaluate(() => {
    window.SpeechRecognition = class {
      start() {
        const result = { 0: { transcript: "卧推八十公斤三组八次", confidence: 0.98 }, isFinal: true }
        setTimeout(() => this.onresult({ results: [result] }), 25)
      }
      stop() {
        this.onend()
      }
      abort() {}
    }
  })
  await button(page, "语音记录").click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByText("已练 3 组")).toBeVisible()
  await button(page, "撤销").click()
  await expect(page.getByText("今天练什么？")).toBeVisible()
  await button(page, "语音记录").click()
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
test("failed speech recognition always offers a correction path", async ({ page }, info) => {
  await page.evaluate(() => {
    window.SpeechRecognition = class {
      start() {
        this.onerror({ error: "not-allowed" })
      }
      abort() {}
    }
  })
  await button(page, "语音记录").click()
  await page.getByRole("textbox", { name: "训练口述" }).fill("硬拉一百公斤五次，120公斤3次")
  await frame(page, info, "dictation")
  await button(page, "确认记录").click()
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
  await page.getByRole("button", { name: /鱼油.*待打卡，查看每日打卡/ }).click()
  await expect(page.getByRole("region", { name: "每日打卡" })).toBeInViewport()
  await button(page, "打卡鱼油").click()
  await expect(button(page, "取消打卡鱼油")).toContainText("1 粒")
  await button(page, "收起提示").click()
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

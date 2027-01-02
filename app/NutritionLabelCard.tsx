"use client"
import { useEffect, useMemo, useRef, useState } from "react"
import "./nutrition-label.css"
import { pretty, round, validDay } from "../lib/date"
import { aliasIssue } from "../lib/food-portion"
import { base, byKind, mealForNow, mealNames, type Food } from "../lib/model"
import { mealPreview, remainingKcal } from "../lib/nutrition"
import {
  applyParsedLabel,
  buildLabelLog,
  calculateLabel,
  emptyLabelDraft,
  energyUnits,
  labelBases,
  parseNutritionLabel,
  quickAmountsFor,
  servingUnits,
  switchLabelBasis,
  type EatenUnit,
  type LabelDraft,
  type ServingUnit,
} from "../lib/nutrition-label"
import { goalsForDay } from "../lib/targets"
import { ErrorMsg, Numeric, SectionTitle, Tabs, useApp } from "./shared"

export function NutritionLabelCard() {
  const { date, today, entries, prefs, save, busy, labelFocus, clearLabelFocus } = useApp()
  const [draft, setDraft] = useState<LabelDraft>(emptyLabelDraft)
  const [pasteText, setPasteText] = useState("")
  const [parseMatched, setParseMatched] = useState<string[]>([])
  const [meal, setMeal] = useState<Food["meal"]>(() => mealForNow())
  const [remember, setRemember] = useState(true)
  const [aliasText, setAliasText] = useState("")
  const [submitError, setSubmitError] = useState("")
  const cardRef = useRef<HTMLElement>(null)
  const energyRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!labelFocus) return
    const frame = window.requestAnimationFrame(() => {
      cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
      energyRef.current?.focus({ preventScroll: true })
      clearLabelFocus()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [labelFocus, clearLabelFocus])

  const allFoods = useMemo(() => byKind(entries, "food"), [entries])
  const calc = useMemo(() => calculateLabel(draft), [draft])
  const goal = useMemo(() => goalsForDay(prefs, date), [prefs, date])
  const projected = useMemo(
    () => (calc.eatenItem ? mealPreview(allFoods, date, [calc.eatenItem]) : undefined),
    [allFoods, date, calc.eatenItem],
  )
  const left = projected ? remainingKcal(goal.kcal, projected.kcal) : 0
  const need = projected ? round(goal.protein - round(projected.protein)) : 0
  const aliasError = remember ? aliasIssue(aliasText) : ""
  const quickAmounts = useMemo(() => quickAmountsFor(draft), [draft])
  const hasServingNetWeight = draft.basis === "每份" && Number(draft.servingSize) > 0

  const hasAnyInput = !!(
    pasteText.trim() ||
    draft.name ||
    draft.energy ||
    draft.protein ||
    draft.fat ||
    draft.carbs ||
    draft.fiber ||
    draft.servingSize ||
    draft.eaten ||
    aliasText
  )

  function patch(next: Partial<LabelDraft>) {
    setSubmitError("")
    setDraft((prev) => ({ ...prev, ...next }))
  }

  function reset() {
    setDraft(emptyLabelDraft())
    setPasteText("")
    setParseMatched([])
    setAliasText("")
    setRemember(true)
    setMeal(mealForNow())
    setSubmitError("")
  }

  function onPasteChange(raw: string) {
    setPasteText(raw)
    setSubmitError("")
    if (!raw.trim()) {
      setParseMatched([])
      return
    }
    const parsed = parseNutritionLabel(raw)
    setParseMatched(parsed.matched)
    if (parsed.matched.length) setDraft((prev) => applyParsedLabel(prev, parsed))
  }

  function onServingSizeChange(v: string) {
    setSubmitError("")
    setDraft((prev) => {
      const next: LabelDraft = { ...prev, servingSize: v }
      if (!(Number(v) > 0) && prev.basis === "每份" && prev.eatenUnit !== "份") {
        next.eatenUnit = "份"
        next.eaten = "1"
      }
      return next
    })
  }

  function onServingUnitChange(unit: ServingUnit) {
    setSubmitError("")
    setDraft((prev) => ({
      ...prev,
      servingUnit: unit,
      eatenUnit: prev.eatenUnit !== "份" ? unit : prev.eatenUnit,
    }))
  }

  function onEatenUnitChange(unit: EatenUnit) {
    setSubmitError("")
    setDraft((prev) => ({
      ...prev,
      eatenUnit: unit,
      eaten: unit === "份" ? "1" : "",
    }))
  }

  async function submit() {
    if (busy) return
    if (!validDay(date) || date > today) {
      setSubmitError("请选择今天或之前的日期")
      return
    }
    const built = buildLabelLog(draft, remember, aliasText)
    if (!built.item) {
      setSubmitError(built.issue || "请检查输入内容")
      return
    }
    const entry: Food = {
      ...base(date),
      date,
      kind: "food",
      meal,
      ...built.item,
    }
    if (
      await save(
        [{ entry }],
        `已记录 ${pretty(entry.kcal, 0)} 千卡 · 蛋白质 ${pretty(entry.protein)} g`,
        true,
      )
    ) {
      reset()
    }
  }

  return (
    <section
      id="nutrition-label-calculator"
      ref={cardRef}
      className="surface label-calc-card"
      aria-label="营养表算热量"
    >
      <SectionTitle
        action={
          hasAnyInput ? (
            <button type="button" className="text-btn" onClick={reset}>
              清空
            </button>
          ) : undefined
        }
      >
        营养表算热量
      </SectionTitle>
      <div className="stack tight">
        <label className="field label-scan-field">
          <span>扫描或粘贴成分表（选填）</span>
          <textarea
            aria-label="扫描或粘贴成分表"
            rows={2}
            maxLength={4000}
            value={pasteText}
            placeholder="粘贴成分表文字，或在 iPhone 上点此选「扫描文本」"
            onChange={(e) => onPasteChange(e.target.value)}
          />
        </label>
        {!!pasteText.trim() && (
          <div className={"label-parse-note " + (parseMatched.length ? "ok" : "warn")} role="status">
            {parseMatched.length
              ? `已识别：${parseMatched.join(" · ")}（可在下方核对修改）`
              : "未识别到成分表数值，可直接在下方手动填写。"}
          </div>
        )}

        <Tabs
          options={labelBases}
          value={draft.basis}
          set={(basis) => {
            setSubmitError("")
            setDraft((prev) => switchLabelBasis(prev, basis))
          }}
          label="标签基准"
        />

        {draft.basis === "每份" && (
          <div className="label-inline-unit">
            <Numeric
              label="每份净含量（选填）"
              value={draft.servingSize}
              set={onServingSizeChange}
              placeholder="如 30"
            />
            <Tabs
              options={servingUnits}
              value={draft.servingUnit}
              set={onServingUnitChange}
              label="净含量单位"
            />
          </div>
        )}

        <div className="label-energy-row">
          <div className="field">
            <span>包装能量</span>
            <div className="number-field">
              <input
                ref={energyRef}
                type="text"
                aria-label="包装能量"
                inputMode="decimal"
                value={draft.energy}
                placeholder={draft.energyUnit === "千焦" ? "如 2862" : "如 684"}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const raw = e.target.value.normalize("NFKC").replace(",", ".")
                  if (/^\d{0,6}(?:\.\d{0,2})?$/.test(raw)) patch({ energy: raw })
                }}
              />
              <span>{draft.energyUnit}</span>
            </div>
          </div>
          <Tabs
            options={energyUnits}
            value={draft.energyUnit}
            set={(energyUnit) => patch({ energyUnit })}
            label="能量单位"
          />
        </div>

        {calc.basisKcal !== undefined && (
          <div className="label-energy-readout" role="status">
            <strong>≈ {pretty(calc.basisKcal, 0)} 大卡</strong>
            <span>
              / {calc.basisCaption}
              {calc.basisSource === "macros" ? "（按三大营养素估算）" : ""}
            </span>
          </div>
        )}

        <div className="fields pair">
          <Numeric
            label="蛋白质"
            suffix="g"
            value={draft.protein}
            placeholder="0"
            set={(v) => patch({ protein: v })}
          />
          <Numeric
            label="脂肪"
            suffix="g"
            value={draft.fat}
            placeholder="选填"
            set={(v) => patch({ fat: v })}
          />
        </div>
        <div className="fields pair">
          <Numeric
            label="碳水化合物"
            suffix="g"
            value={draft.carbs}
            placeholder="选填"
            set={(v) => patch({ carbs: v })}
          />
          <Numeric
            label="膳食纤维"
            suffix="g"
            value={draft.fiber}
            placeholder="0"
            set={(v) => patch({ fiber: v })}
          />
        </div>

        <div className="label-log-section">
          <div className="fields pair">
            <label className="field">
              <span>食物名称</span>
              <input
                aria-label="食物名称"
                placeholder="如：核桃仁"
                value={draft.name}
                maxLength={80}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <Numeric
              label="本次实吃"
              suffix={draft.eatenUnit}
              value={draft.eaten}
              placeholder={draft.eatenUnit === "份" ? "1" : "填实吃量"}
              set={(v) => patch({ eaten: v })}
            />
          </div>

          {hasServingNetWeight && (
            <Tabs
              options={["份", draft.servingUnit] as const}
              value={draft.eatenUnit}
              set={onEatenUnitChange}
              label="实吃单位"
            />
          )}

          <div className="chips label-quick-amounts" role="group" aria-label="快捷份量">
            {quickAmounts.map((opt) => (
              <button
                type="button"
                key={opt.label}
                className={"chip" + (draft.eaten === opt.value ? " active" : "")}
                onClick={() => patch({ eaten: opt.value })}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <Tabs options={mealNames} value={meal} set={setMeal} label="记录餐次" />

          <label className="checkbox">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => {
                setRemember(e.target.checked)
                setSubmitError("")
              }}
            />
            记为个人营养标签，下次同名食物沿用
          </label>

          {remember && (
            <label className="field">
              <span>别名（选填）</span>
              <input
                aria-label="标签别名"
                value={aliasText}
                maxLength={124}
                autoComplete="off"
                placeholder="如：罐装核桃、早间坚果"
                onChange={(e) => {
                  setAliasText(e.target.value)
                  setSubmitError("")
                }}
              />
            </label>
          )}
          {aliasError && (
            <small className="alias-error" role="status">
              {aliasError}
            </small>
          )}

          {calc.eatenItem && (
            <div className="meal-preview label-preview" role="status">
              <div className="sum-line">
                <strong>
                  本次 {calc.eatenItem.portion} · {pretty(calc.eatenItem.kcal, 0)} 大卡
                </strong>
                <span>蛋白质 {pretty(calc.eatenItem.protein)} g</span>
              </div>
              <small className="label-macro-line">
                脂肪 {calc.eatenItem.fat === undefined ? "未填" : pretty(calc.eatenItem.fat) + " g"} · 碳水{" "}
                {calc.eatenItem.carbs === undefined ? "未填" : pretty(calc.eatenItem.carbs) + " g"} · 纤维{" "}
                {pretty(calc.eatenItem.fiber)} g
              </small>
              {validDay(date) && date <= today && (
                <p>
                  记入后 · {left < 0 ? "超出" : "还剩"} {Math.abs(left)} 千卡 ·{" "}
                  {need > 0 ? "蛋白质还差 " + pretty(need) + " g" : "蛋白质已达标"}
                </p>
              )}
            </div>
          )}

          <ErrorMsg message={submitError || calc.issue} />

          <button type="button" className="btn primary large fill" disabled={busy} onClick={submit}>
            {date === today ? "记入今日饮食" : "记入当日饮食"}
          </button>
          <small className="subtle">
            按 1 大卡 = 4.184 千焦换算。碳水和脂肪留空记为未填，蛋白质和纤维留空按 0 计。
          </small>
        </div>
      </div>
    </section>
  )
}

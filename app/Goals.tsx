"use client"
import { useMemo, useState } from "react"
import { CalendarPlus, Check, ChevronDown, Scale } from "lucide-react"
import { base, byKind, supplementNames, type Preferences } from "../lib/model"
import { dayKey } from "../lib/date"
import { newestWeight } from "../lib/weight-goals"
import {
  activityLevels,
  directions,
  estimateTargets,
  goalNames,
  goalsSchema,
  nutrients,
  previousGoals,
  type Estimate,
  type Goals,
  type Profile,
} from "../lib/targets"
import { calendar, reminderKeys } from "../lib/reminders"
import { AppVersion } from "./AppVersion"
import { DeleteButton, ErrorMsg, Numeric, Panel, Submit, Tabs, useApp } from "./shared"

const sections = ["自动计算", "手动设置", "提醒设置"] as const
type Section = (typeof sections)[number]
type Draft = {
  age: string
  height: string
  weight: string
  sex: Profile["sex"] | ""
  activity: Profile["activity"] | ""
  goal: Profile["goal"]
}
function profileDraft(profile?: Profile): Draft {
  return {
    age: profile?.age.toString() ?? "",
    height: profile?.height.toString() ?? "",
    weight: profile?.weight.toString() ?? "",
    sex: profile?.sex || "",
    activity: profile?.activity || "",
    goal: profile?.goal || "maintain",
  }
}

function EstimateCard({ result, adjust }: { result: Extract<Estimate, { ok: true }>; adjust: () => void }) {
  const { goals, resting, maintenance, profile } = result
  const change = directions[profile.goal].percent
  return (
    <div className="estimate-card">
      <div className="estimated-energy">
        <div>
          <span>每日目标 · {directions[profile.goal].name}</span>
          <div>
            <b>{goals.kcal}</b> 千卡
          </div>
        </div>
        <button onClick={adjust}>手动微调</button>
      </div>
      <div className="estimated-macros">
        {nutrients.map((key) => (
          <div key={key}>
            <span>{goalNames[key]}</span>
            <strong>
              {goals[key]} <small>g</small>
            </strong>
          </div>
        ))}
      </div>
      <p>
        静息 {resting} · 维持 {maintenance} 千卡
        {change ? " · " + (change > 0 ? "+" : "−") + Math.abs(change) + "%" : ""}
      </p>
    </div>
  )
}

function ProfileEditor({
  draft,
  set,
  result,
  adjust,
  follow,
  onFollow,
}: {
  draft: Draft
  set: (v: Draft) => void
  result: Estimate
  adjust: () => void
  follow: boolean
  onFollow: (value: boolean) => void
}) {
  const { entries, today } = useApp()
  const weight = useMemo(() => newestWeight(byKind(entries, "health"), today), [entries, today])
  const complete = Object.values(draft).every(Boolean)
  return (
    <div className="profile-form">
      <div className="sex-row">
        <span>生理性别</span>
        <div className="segmented" role="group" aria-label="生理性别">
          {(["male", "female"] as const).map((k) => (
            <button key={k} aria-pressed={draft.sex === k} onClick={() => set({ ...draft, sex: k })}>
              {k === "male" ? "男" : "女"}
            </button>
          ))}
        </div>
      </div>
      <div className="fields three profile-measures">
        <Numeric
          label="年龄"
          integer
          value={draft.age}
          suffix="岁"
          placeholder="–"
          set={(age) => set({ ...draft, age })}
        />
        <Numeric
          label="身高"
          value={draft.height}
          suffix="cm"
          placeholder="–"
          set={(height) => set({ ...draft, height })}
        />
        <Numeric
          label="体重"
          value={draft.weight}
          suffix="kg"
          placeholder="–"
          set={(weight) => set({ ...draft, weight })}
        />
      </div>
      {weight && weight.value !== Number(draft.weight) && (
        <button
          className="text-btn recent-weight"
          onClick={() => set({ ...draft, weight: String(weight.value) })}
        >
          <Scale size={16} /> 使用健康记录 · {weight.date} · {weight.value} kg
        </button>
      )}
      <label className="field">
        <span>
          日常活动量 <small>含工作和训练</small>
        </span>
        <select
          aria-label="日常活动量"
          value={draft.activity}
          onChange={(e) => set({ ...draft, activity: e.target.value as Draft["activity"] })}
        >
          <option value="" disabled>
            选择最接近平时的一项
          </option>
          {Object.entries(activityLevels).map(([key, level]) => (
            <option key={key} value={key}>
              {level.name}
            </option>
          ))}
        </select>
      </label>
      <div className="field direction-row">
        <span>训练目标</span>
        <div className="segmented" role="group" aria-label="训练目标">
          {(Object.keys(directions) as Profile["goal"][]).map((key) => (
            <button key={key} aria-pressed={draft.goal === key} onClick={() => set({ ...draft, goal: key })}>
              {directions[key].name}
            </button>
          ))}
        </div>
      </div>
      <div aria-live="polite" aria-atomic="true">
        {result.ok ? (
          <EstimateCard result={result} adjust={adjust} />
        ) : complete ? (
          <div className="soft-note warning">{result.reason}</div>
        ) : (
          <p className="subtle">填完资料即可预览每日热量、蛋白质、碳水、脂肪和膳食纤维目标。</p>
        )}
      </div>
      <label className="weight-follow">
        <input type="checkbox" checked={follow} onChange={(e) => onFollow(e.target.checked)} />
        <span>
          按最新体重自动更新营养目标
          <small>只使用新记录。单次变化超过 10% 时保留原目标，等你核对。</small>
        </span>
      </label>
      <div className="profile-info">
        <p>适用于 19–78 岁健康成年人。孕期、哺乳期或需特殊饮食时，请按专业建议手动设置。</p>
        <details>
          <summary>
            计算依据与数据使用 <ChevronDown size={16} />
          </summary>
          <p>
            用 Mifflin–St Jeor 公式估算静息能量，再乘活动系数
            {draft.activity ? " " + activityLevels[draft.activity].factor : "（1.2–1.725）"}
            得到维持热量。减脂下调 10%，增肌上调 5%，结果取整到十位。训练消耗已包含在内。
          </p>
          <p>
            蛋白质按每公斤体重 {result.ok ? result.proteinRate : "1.2–1.6"} g 估算，最多占热量的 30%。
            {result.ok && result.proteinCapped && "本次已按 30% 调整。"}脂肪约占
            25%，剩余热量分配给碳水。纤维按每 1000 千卡 14 g 估算，至少 25 g，建议逐步增加。
          </p>
          <p>
            这些是起始估算。可结合几周的体重和训练表现调整。预览在本机计算，应用后随私人账号同步。只读取已导入的体重，不会回写
            Apple 健康。
          </p>
        </details>
      </div>
    </div>
  )
}

export function PreferencesPanel({ reminders, calculate }: { reminders?: boolean; calculate?: boolean }) {
  const { prefs, close, save, setError } = useApp()
  const [tab, setTab] = useState<Section>(
    reminders ? "提醒设置" : calculate || prefs.goalMode !== "manual" ? "自动计算" : "手动设置",
  )
  const [draft, change] = useState<Preferences>(prefs)
  const [profile, setProfile] = useState(() => profileDraft(prefs.profile))
  const [follow, setFollow] = useState(prefs.followWeight ?? true)
  const [manual, setManual] = useState<Goals>(() => goalsSchema.parse(prefs))
  const [adjustedProfile, setAdjustedProfile] = useState<Profile>()
  const [downloaded, download] = useState(false)
  const [message, warn] = useState("")
  const [reset, resetOffset] = useState(false)
  // Keep a refresh from discarding edits on any of the three tabs.
  const [initial] = useState(() => ({ draft, profile, follow, manual }))
  const edited =
    reset ||
    initial.draft !== draft ||
    initial.profile !== profile ||
    initial.follow !== follow ||
    initial.manual !== manual
  const calibration =
    !reset &&
    prefs.profile?.goal === profile.goal &&
    prefs.profile.activity === profile.activity &&
    prefs.profile.sex === profile.sex
      ? prefs.calibration
      : undefined
  const estimate = estimateTargets(
    {
      ...profile,
      age: Number(profile.age),
      weight: Number(profile.weight),
      height: Number(profile.height),
    },
    calibration?.offset,
  )
  const auto = tab === "自动计算"
  const timeValid = reminderKeys.every((k) => /^([01]\d|2[0-3]):[0-5]\d$/.test(draft.times[k]))
  const show = (name: Section) => {
    setError("")
    warn("")
    setTab(name)
  }
  const persist = async () => {
    const today = dayKey()
    // Saving reminder times alone never applies an unconfirmed estimate.
    let next: Preferences = { ...prefs, ...base(today, "preferences") }
    let note = "设置已保存"
    if (tab === "提醒设置") {
      if (!timeValid) return warn("请检查提醒时间")
      next = {
        ...next,
        times: draft.times,
        doses: draft.doses,
        weightDate: prefs.weightDate ?? (prefs.profile ? prefs.date : undefined),
      }
    } else {
      if (auto && !estimate.ok) return warn(estimate.reason)
      const values = goalsSchema.safeParse(auto && estimate.ok ? estimate.goals : manual)
      if (!values.success) return warn("请检查目标数值。热量、蛋白质和膳食纤维须填写正整数。")
      next = {
        ...next,
        ...values.data,
        goalMode: auto ? "auto" : "manual",
        calibration: auto ? calibration : undefined,
        followWeight: auto ? follow : prefs.followWeight,
        weightDate: auto ? today : prefs.weightDate,
        profile: auto && estimate.ok ? estimate.profile : (adjustedProfile ?? prefs.profile),
        goalHistory: previousGoals(prefs, values.data, today),
      }
      note = "今日起使用新目标 · " + next.kcal + " 千卡"
    }
    if (await save([{ entry: next }], note)) close()
  }
  async function clearProfile() {
    const entry: Preferences = {
      ...prefs,
      ...base(dayKey(), "preferences"),
      goalMode: "manual",
      profile: undefined,
      calibration: undefined,
      weightDate: undefined,
      followWeight: undefined,
    }
    if (await save([{ entry }], "个人资料已清除，保留当前目标")) close()
  }
  function exportCalendar() {
    if (!timeValid) {
      warn("请检查提醒时间")
      return
    }
    const file = new Blob([calendar(draft)], { type: "text/calendar;charset=utf-8" })
    const url = URL.createObjectURL(file)
    const el = document.createElement("a")
    el.href = url
    el.download = "GymHack-每日提醒.ics"
    document.body.appendChild(el)
    el.click()
    el.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    download(true)
  }
  return (
    <Panel
      title="营养目标与提醒"
      subtitle={<AppVersion edited={edited} />}
      footer={
        <>
          <ErrorMsg message={message} />
          <Submit disabled={auto && !estimate.ok} onClick={persist}>
            {auto ? (
              estimate.ok ? (
                <>
                  <Check size={18} /> 应用目标 · {estimate.goals.kcal} 千卡
                </>
              ) : (
                "应用营养目标"
              )
            ) : tab === "手动设置" ? (
              "保存手动目标"
            ) : (
              "保存设置"
            )}
          </Submit>
        </>
      }
    >
      <div className="stack goal-editor">
        <Tabs options={sections} value={tab} set={show} label="设置内容" />
        {auto && !!calibration?.offset && (
          <div className="inline-actions set-advice">
            <span>
              含周复盘校准 {calibration.offset > 0 ? "+" : ""}
              {calibration.offset} 千卡
            </span>
            <button className="text-btn" onClick={() => resetOffset(true)}>
              恢复公式值
            </button>
          </div>
        )}
        {auto ? (
          <ProfileEditor
            draft={profile}
            set={setProfile}
            follow={follow}
            onFollow={setFollow}
            result={estimate}
            adjust={() => {
              if (!estimate.ok) return
              setManual(estimate.goals)
              setAdjustedProfile(estimate.profile)
              show("手动设置")
            }}
          />
        ) : tab === "手动设置" ? (
          <div className="stack">
            <p className="muted">
              {adjustedProfile
                ? "已带入估算值。保存时会一并保存这次的个人资料。"
                : "按你的饮食安排填写。保存后从今天开始使用，之前的目标不变。"}
            </p>
            <Numeric
              adjust
              integer
              value={String(manual.kcal || "")}
              label="热量"
              suffix="千卡"
              step={50}
              min={1}
              max={30000}
              set={(v) => setManual({ ...manual, kcal: Number(v) })}
            />
            <div className="fields pair">
              {nutrients.map((key) => (
                <Numeric
                  key={key}
                  integer
                  value={String(manual[key] || "")}
                  label={goalNames[key]}
                  suffix="g"
                  placeholder={key === "carbs" || key === "fat" ? "选填" : "必填"}
                  set={(s) => {
                    warn("")
                    setManual({
                      ...manual,
                      [key]: !s && (key === "carbs" || key === "fat") ? undefined : Number(s),
                    })
                  }}
                />
              ))}
            </div>
            {!!(manual.protein && manual.carbs && manual.fat && manual.kcal) && (
              <div className="soft-note">
                <span>
                  按三大营养素折算约 {manual.protein * 4 + manual.carbs * 4 + manual.fat * 9} 千卡。
                </span>
                {Math.abs(manual.protein * 4 + manual.carbs * 4 + manual.fat * 9 - manual.kcal) >
                  manual.kcal * 0.05 && <span>与热量目标相差超过 5%，请核对克数。</span>}
              </div>
            )}
            {prefs.profile && (
              <div className="clear-profile">
                <p className="subtle">清除个人资料会保留已保存的营养目标、历史记录和提醒。</p>
                <DeleteButton label="清除个人资料" onClick={clearProfile} />
              </div>
            )}
          </div>
        ) : (
          <>
            <p className="muted">
              到点还没记的项目会标橙。点「今日」或「饮食」右上角的「待打卡」就能记录。补剂用量可留空，或按自己的产品说明填写。
            </p>
            {reminderKeys.map((key) => (
              <div key={key} className="reminder-input">
                <strong>{supplementNames[key]}</strong>
                {key !== "protein" ? (
                  <input
                    aria-label={supplementNames[key] + "用量"}
                    maxLength={32}
                    value={draft.doses[key]}
                    placeholder="用量（选填）"
                    onChange={(e) => change({ ...draft, doses: { ...draft.doses, [key]: e.target.value } })}
                  />
                ) : (
                  <small>目标 {draft.protein} g</small>
                )}
                <input
                  aria-label={supplementNames[key] + "提醒时间"}
                  type="time"
                  step={60}
                  value={draft.times[key]}
                  onChange={(e) => {
                    download(false)
                    change({ ...draft, times: { ...draft.times, [key]: e.target.value.slice(0, 5) } })
                  }}
                />
              </div>
            ))}
            <div className="soft-note">
              <strong>网页关闭后也提醒</strong>
              <span>
                下载日历文件后，在系统日历中添加全部 4
                项并允许日历通知。打卡不会取消日历通知，更新时间后请先移除旧的重复日程。
              </span>
              <button className="btn light" onClick={exportCalendar}>
                <CalendarPlus size={18} />
                下载每日提醒 .ics
              </button>
              {downloaded && (
                <small>
                  若 Safari 没有打开日历，可从「文件」中打开，或把附件发送到自己的 Apple 邮件后点开添加。
                </small>
              )}
            </div>
          </>
        )}
      </div>
    </Panel>
  )
}

export type Guide = { name: string; group: string; aliases: string[]; cue: string; body?: boolean }
const g = (name: string, group: string, aliases: string, cue: string, body = false): Guide => ({
  name,
  group,
  aliases: [name, ...aliases.split("|")],
  cue,
  body,
})
export const guides: Guide[] = [
  g(
    "卧推",
    "胸部",
    "杠铃卧推|平板卧推|平板杠铃卧推|杠铃平板卧推|我推|握推|卧推举|barbell bench press|bench press|bench",
    "双脚踩稳，肩胛轻收下沉。杠铃受控落向胸部中下方，前臂接近垂直，再推回肩关节上方。大重量时用保护杆或请人保护。",
  ),
  g(
    "哑铃卧推",
    "胸部",
    "平板哑铃卧推|哑铃平板卧推|dumbbell bench press|db bench press",
    "双脚稳固，手腕和肘部对齐。缓慢下放到肩部舒适的位置，再沿弧线推起，顶端不用碰铃。",
  ),
  g(
    "上斜卧推",
    "胸部",
    "上斜杠铃卧推|杠铃上斜卧推|上斜推胸|incline bench press|incline bench",
    "凳面调到约 15–30°，保持肩胛稳定。杠铃下落至上胸附近，推起时避免耸肩。",
  ),
  g(
    "上斜哑铃卧推",
    "胸部",
    "哑铃上斜卧推|上斜哑铃推胸|incline dumbbell press|incline dumbbell bench press",
    "上背贴凳，脚踩地面。让肘部略靠近身体，慢慢下放，向上推起时手腕保持中立。",
  ),
  g(
    "史密斯卧推",
    "胸部",
    "史密斯机卧推|史密斯平板卧推|smith bench press",
    "调好限位，先用轻重量确认杠杆路径。肩胛贴稳靠垫，前臂尽量竖直。",
  ),
  g(
    "史密斯上斜卧推",
    "胸部",
    "上斜史密斯卧推|史密斯机上斜卧推|史密斯上斜推胸|smith incline press",
    "调好靠背和保护限位，让杠杆下放时靠近上胸。双脚踩实，避免耸肩。",
  ),
  g(
    "窄距卧推",
    "手臂",
    "窄握卧推|close grip bench press",
    "双手约肩宽，前臂垂直，不要刻意握得过窄。手肘自然贴近躯干，平稳下放后推起。",
  ),
  g(
    "器械推胸",
    "胸部",
    "器械坐姿推胸|坐姿器械推胸|坐姿推胸|固定器械推胸|推胸机|推胸|chest press",
    "座位调至把手与胸部平齐。背部贴垫，肩膀远离耳朵，推起后慢慢收回。",
  ),
  g("飞鸟", "胸部", "平板飞鸟|chest fly", "肘部保持微曲，肩胛稳定，在肩部舒适的范围内合拢再慢慢打开。"),
  g(
    "哑铃飞鸟",
    "胸部",
    "平板哑铃飞鸟|dumbbell fly",
    "肘关节保持微曲，双臂沿弧线打开至舒适位置。用胸肌发力合拢，不要过度拉伸肩部。",
  ),
  g(
    "绳索夹胸",
    "胸部",
    "龙门架夹胸|拉索夹胸|绳索飞鸟|cable fly|cable crossover",
    "错步站稳，肘部保持微弯。向胸前合拢双手，再缓慢打开，躯干别前后晃动。",
  ),
  g(
    "蝴蝶机夹胸",
    "胸部",
    "夹胸|器械夹胸|pec deck",
    "把手对准胸中部，肩胛贴稳靠背。合拢时短暂停顿，打开时在舒适范围内控制重量。",
  ),
  g(
    "俯卧撑",
    "胸部",
    "俯卧挺身|伏地挺身|push up|push-up|pushup",
    "身体从头到脚保持一条直线。肘部斜向后，胸口向双手之间下沉，推起时避免塌腰。",
    true,
  ),
  g(
    "双杠臂屈伸",
    "手臂",
    "双杠屈伸|双杠撑|dips|chest dip",
    "握稳双杠，保持肩膀下沉。下放到肩前侧舒适的位置，再压回支撑位，不要借惯性。",
    true,
  ),
  g(
    "深蹲",
    "腿部",
    "杠铃深蹲|杠铃后蹲|后蹲|蹲举|深尊|深敦|barbell squat|back squat|squat",
    "双脚全脚掌踩稳，腹部收紧。髋膝同时弯曲，膝盖沿脚尖方向移动，保持躯干稳定再站起。",
  ),
  g(
    "前蹲",
    "腿部",
    "杠铃前蹲|颈前深蹲|front squat",
    "杠铃架在肩前，抬肘稳定。保持躯干直立，在脚跟不抬起的深度内下蹲再起身。",
  ),
  g(
    "高脚杯深蹲",
    "腿部",
    "哑铃深蹲|壶铃深蹲|高脚杯蹲|goblet squat",
    "将重量贴近胸口，全脚掌踩地。双膝和脚尖方向一致，蹲到可以保持平衡的位置再站起。",
  ),
  g(
    "哈克深蹲",
    "腿部",
    "哈克蹲|hack squat",
    "肩背和臀部贴垫，全脚掌压稳踏板。屈膝下放时保持脚跟稳定，起身时避免猛锁膝盖。",
  ),
  g(
    "史密斯深蹲",
    "腿部",
    "史密斯蹲|smith machine squat",
    "先设好保护高度，找到重心稳定的站距。稳定腹压下蹲，膝盖跟随脚尖，站起时髋膝同步伸展。",
  ),
  g(
    "保加利亚分腿蹲",
    "腿部",
    "保加利亚蹲|保加利亚深蹲|保加利亚箭步蹲|分腿蹲|bulgarian split squat",
    "后脚轻放在凳面，重心留在前脚。前膝沿脚尖方向弯曲，前脚踩稳站起，左右两边分别完成。",
  ),
  g(
    "箭步蹲",
    "腿部",
    "弓步蹲|行走箭步蹲|弓箭步|lunge",
    "前后脚留出横向间距。身体竖直下沉，前脚全掌着地发力回到站姿。",
  ),
  g(
    "腿举",
    "腿部",
    "倒蹬|腿推|蹬腿|坐姿腿举|leg press",
    "臀部贴紧座垫，膝盖对准脚尖。下放到腰背仍贴垫的深度，推起时留一点膝关节活动度。",
  ),
  g(
    "腿屈伸",
    "腿部",
    "坐姿腿屈伸|腿伸展|leg extension",
    "膝关节对准器械转轴，滚垫靠近脚踝上方。伸直后稍停，缓慢屈膝，避免借力甩动。",
  ),
  g(
    "腿弯举",
    "腿部",
    "腿部弯举|leg curl",
    "调好膝盖与转轴位置，骨盆压稳。用大腿后侧拉动滚垫，回程缓慢，不要抬髋。",
  ),
  g(
    "卧姿腿弯举",
    "腿部",
    "俯卧腿弯举|卧式腿弯举|lying leg curl",
    "让膝盖对准器械轴心，髋部贴垫。缓慢屈膝收起脚跟，回放时控制住滚垫。",
  ),
  g(
    "坐姿腿弯举",
    "腿部",
    "坐式腿弯举|seated leg curl",
    "让膝盖对准器械轴心，固定大腿，腰背贴垫。把脚跟往下拉，再缓慢回位。",
  ),
  g(
    "提踵",
    "小腿",
    "站姿提踵|坐姿提踵|calf raise",
    "前脚掌压稳踏板，脚踝自然上下活动。顶端稍停，底部缓慢拉长，避免弹震。",
  ),
  g(
    "臀推",
    "臀部",
    "杠铃臀推|hip thrust",
    "上背支撑在凳边，脚掌踩实。收下巴并稳定肋骨，伸髋至躯干和大腿接近直线，避免腰部代偿。",
  ),
  g("臀桥", "臀部", "glute bridge", "仰卧屈膝，收紧腹部。由臀肌带动抬髋，肩髋膝成线后慢慢落下。", true),
  g(
    "硬拉",
    "背部",
    "传统硬拉|杠铃硬拉|硬啦|硬啦啦|硬拉起|deadlift",
    "杠铃放在脚中部上方，屈髋握杠。收紧背部和腹部，蹬地让杠贴腿上升，站直即可，避免向后仰。",
  ),
  g(
    "罗马尼亚硬拉",
    "臀腿",
    "直腿硬拉|罗马硬拉|罗马尼亚拉|罗马尼亚式硬拉|rdl|romanian deadlift",
    "膝盖微弯，向后送髋，重量贴近腿。大腿后侧有牵拉且背部仍稳定时停止下放，伸髋站直。",
  ),
  g(
    "相扑硬拉",
    "臀腿",
    "宽距硬拉|sumo deadlift",
    "双脚宽站，脚尖略外展，双手在膝内握杠。膝盖沿脚尖方向打开，蹬地推髋站起。",
  ),
  g(
    "引体向上",
    "背部",
    "引体|引体上升|pull up|pull-up|pullup",
    "握稳横杠，先将肩膀远离耳朵，再让肘部向身体两侧下拉。平稳下降，避免摆动。",
    true,
  ),
  g(
    "辅助引体",
    "背部",
    "辅助引体向上|器械辅助引体向上|器械辅助引体|辅助式引体向上|助力引体向上|助力引体|assisted pull up|assisted pull-up",
    "记录器械提供的辅助重量。沉肩后上拉，控制下降，在动作稳定后逐步减少辅助。",
  ),
  g(
    "反手引体向上",
    "背部",
    "反手引体|chin up|chin-up",
    "掌心朝向自己，握距约肩宽。保持躯干稳定，屈肘向上拉，控制回程。",
    true,
  ),
  g(
    "高位下拉",
    "背部",
    "高位拉背|拉背|lat pulldown|lat pull down",
    "固定大腿，胸口略抬。肘部向下靠近肋骨，把手拉向上胸，回程别耸肩或甩腰。",
  ),
  g(
    "宽距高位下拉",
    "背部",
    "宽握高位下拉|宽握距高位下拉|宽距下拉|宽握下拉|wide grip lat pulldown",
    "握距略宽于肩，稳定躯干。向下收肘至上胸附近，回程控制伸展。",
  ),
  g(
    "窄距高位下拉",
    "背部",
    "窄握高位下拉|窄握距高位下拉|窄距下拉|窄握下拉|对握高位下拉|close grip lat pulldown",
    "握把靠近身体中线，肘部向下靠近躯干。避免大幅后仰借力。",
  ),
  g(
    "直臂下压",
    "背部",
    "绳索直臂下压|直臂下拉|straight arm pulldown",
    "略微屈髋，双肘保持微弯。用背部带动把手压向大腿两侧，控制抬起。",
  ),
  g(
    "杠铃划船",
    "背部",
    "俯身杠铃划船|杠铃俯身划船|俯身划船|划船|划船杠铃|barbell row|bent over row",
    "屈髋保持脊柱稳定，杠铃朝腹部拉近。肘部向后送，慢慢下放，不靠躯干甩动借力。",
  ),
  g(
    "哑铃划船",
    "背部",
    "单臂哑铃划船|单手哑铃划船|单臂划船|dumbbell row",
    "支撑手压稳，肩髋朝向地面。肘部向后朝髋部拉，避免身体旋转。",
  ),
  g(
    "坐姿划船",
    "背部",
    "坐姿绳索划船|绳索划船|器械划船|水平划船|seated row|cable row",
    "胸口抬起，膝盖微弯。肘部向后拉向腹部两侧，缓慢伸臂，减少前后摆动。",
  ),
  g(
    "面拉",
    "肩部",
    "绳索面拉|龙门架面拉|face pull",
    "绳索调至眼睛附近高度，向眉眼方向拉开两端，前臂随动作外旋，肩膀不要耸起。",
  ),
  g(
    "推举",
    "肩部",
    "杠铃推举|站姿推举|站姿杠铃推举|肩推|推肩|军姿推举|overhead press|military press|ohp",
    "手腕在肘部上方，收紧腹部和臀部。向头顶推起，让头自然回到双臂之间，避免过度挺腰。",
  ),
  g(
    "器械推肩",
    "肩部",
    "器械肩推|固定器械推肩|坐姿器械推肩|器械坐姿推肩|推肩机|machine shoulder press",
    "调好座椅，使把手起始位置在肩部附近。背部贴垫，推起时避免耸肩。",
  ),
  g(
    "哑铃推肩",
    "肩部",
    "坐姿哑铃推举|哑铃推举|哑铃肩推|坐姿哑铃推肩|哑铃推胸肩|dumbbell shoulder press|shoulder press",
    "双肘略在身体前方，前臂接近垂直。向上推起后缓慢回到耳朵两侧，保持腰背稳定。",
  ),
  g(
    "侧平举",
    "肩部",
    "哑铃侧平举|绳索侧平举|侧平举哑铃|侧平局|lateral raise",
    "用轻重量，肘部微弯，双臂在身体略前方向两侧抬起。到肩部附近停止，缓慢落下。",
  ),
  g(
    "反向飞鸟",
    "肩部",
    "俯身飞鸟|蝴蝶机反向飞鸟|reverse fly",
    "胸部保持稳定，手肘略弯。双臂向外展开并控制回程，避免过度挺腰。",
  ),
  g(
    "弯举",
    "手臂",
    "杠铃弯举|二头弯举|肱二头肌弯举|腕举|biceps curl|barbell curl",
    "上臂贴近身体，肘部位置稳定。弯曲手肘抬起重量，再控制还原，不靠惯性晃动。",
  ),
  g(
    "哑铃弯举",
    "手臂",
    "哑铃交替弯举|交替弯举|dumbbell curl",
    "上臂稳定，抬起时手掌逐渐朝上，控制下降。不耸肩，不要靠后仰借力。",
  ),
  g(
    "锤式弯举",
    "手臂",
    "哑铃锤式弯举|锤弯举|锤式弯举哑铃|hammer curl",
    "掌心相对，手腕中立。肘部保持在躯干两侧，平稳屈伸。",
  ),
  g(
    "绳索下压",
    "手臂",
    "三头下压|肱三头肌下压|直杆下压|绳索臂屈伸|triceps pushdown",
    "固定上臂，肘部靠近身体。向下伸肘，底部轻微分开绳端，控制回程。",
  ),
  g(
    "臂屈伸",
    "手臂",
    "颈后臂屈伸|仰卧臂屈伸|triceps extension",
    "肩关节保持稳定，双肘自然朝前，缓慢弯曲和伸直手肘。使用可控重量。",
  ),
  g(
    "卷腹",
    "核心",
    "腹部卷腹|crunch",
    "保持下背贴地，呼气时肋骨向骨盆靠近，肩胛略抬离地面，避免拉扯颈部。",
    true,
  ),
  g(
    "平板支撑",
    "核心",
    "平板撑|plank",
    "双肘在肩膀正下方，腹部和臀部同时收紧。自然呼吸，身体成直线，动作变形前结束。",
    true,
  ),
  g(
    "悬垂举腿",
    "核心",
    "悬垂抬腿|hanging leg raise",
    "握稳横杠，肩膀下沉。先收紧下腹，屈膝或直腿抬起，缓慢放下，不要摆动。",
    true,
  ),
  g(
    "跑步",
    "有氧",
    "慢跑|跑步机|running|jogging",
    "从轻松步速开始，上身放松。用能连续说短句的速度热身，根据感受逐渐加速。",
    true,
  ),
]
const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\s_-]/g, "")
    .replace(/s$/, "")
const dict = new Map(guides.flatMap((g) => g.aliases.map((a) => [normalize(a), g] as const)))
export function guideFor(name: string): Guide | undefined {
  return dict.get(normalize(name.replace(/^(?:自重|负重|徒手)/, "")))
}
export const canonical = (name: string) => guideFor(name)?.name || name.trim()
// Keep the old identity for history, plan matching and manual PR ids. Older
// quick entries lost the spelling 倒蹬, but Dot and hand-entered sets can retain it.
const displayAliases = new Map([["腿举", "倒蹬"]])
type NameSource = string | readonly { name: string }[]
export function preferredName(name: string, ...sources: NameSource[]) {
  const alias = displayAliases.get(name)
  if (!alias) return name
  return sources.some((source) =>
    typeof source === "string" ? source === alias : source.some((r) => r.name === alias),
  )
    ? alias
    : name
}
export function exerciseLabel(name: string, ...sources: NameSource[]) {
  return preferredName(canonical(name), name.trim(), ...sources)
}
export const exerciseKey = (name: string) => {
  const key = canonical(name.normalize("NFKC").trim()).toLowerCase()
  return key.replace(/[\s_-]/g, "") || key
}
export function similar(a: string, b: string) {
  return exerciseKey(a) === exerciseKey(b)
}
export const assistedLift = (name: string) => canonical(name) === "辅助引体"
const aliases = guides.flatMap((g) => g.aliases)
const literal = (a: string) => a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
export function exerciseNames(personal: string[] = []) {
  const names = [...new Set([...aliases, ...personal.filter((s) => s.trim().length >= 2)])]
  return new RegExp(
    names
      .sort((a, b) => b.length - a.length)
      .map((a) => {
        const escaped = literal(a)
        return /^[a-z]/i.test(a) ? "\\b" + escaped.replaceAll(" ", "\\s*") + "s?\\b" : escaped
      })
      .join("|"),
    "gi",
  )
}

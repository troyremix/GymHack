"""Build a credential-free Apple Shortcut for signing with Apple's macOS CLI.

The import question populates action zero on the owner's iPhone. No personal
automation is installed here. Pick a trigger in Shortcuts after the first run.
"""
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5
import json
import plistlib
import sys

ENDPOINT = "https://gymhack-health-in.vernalbarge4.chatgpt.site/sync"
TYPES = json.loads(Path(__file__).with_name("health-types.json").read_text(encoding="utf-8"))


def identity(tag):
    return str(uuid5(NAMESPACE_URL, ENDPOINT + "/" + tag)).upper()


def token(kind, value):
    return {"WFSerializationType": kind, "Value": value}


def text(*parts):
    string, variables = "", {}
    for part in parts:
        if isinstance(part, dict):
            position = len(string.encode("utf-16-le")) // 2
            variables["{%d, 1}" % position] = part
            string += "\ufffc"
        else:
            string += part
    return token("WFTextTokenString", {"string": string, "attachmentsByRange": variables})


def attachment(reference):
    return token("WFTextTokenAttachment", reference)


def build():
    steps = []

    def action(identifier, label="", **params):
        uid = identity(str(len(steps)) + "/" + identifier)
        if label:
            params["UUID"] = uid
        steps.append({
            "WFWorkflowActionIdentifier": "is.workflow.actions." + identifier,
            "WFWorkflowActionParameters": params,
        })
        return {"Type": "ActionOutput", "OutputName": label, "OutputUUID": uid}

    key = action("gettext", "Text", WFTextActionText="")
    action("comment", WFCommentActionText=(
        "GymHack · 第 2 版。只读取体重、静息心率和心肺适能。若系统询问步数权限，请勿授权。"
        "先在本机核对样本类型，再发送三项指标的类型、数值、单位和测量时间。"
        "首项文本是配对密钥，请勿分享设置后的指令。"
    ))
    body = ["{"]
    for name, spec in TYPES.items():
        # Match the two bounded rows in an iPhone Find Health Samples export.
        # A Type-only filter may reopen as the default Steps query. Break
        # implicit input chaining before each independent Health lookup.
        action("nothing", "Nothing")
        filter_type = {
            "Bounded": True, "Removable": False, "Operator": 4, "Property": "Type",
            "Values": {"Enumeration": token("WFStringSubstitutableState", spec["filter"])},
        }
        filter_date = {
            "Bounded": True, "Removable": False, "Operator": 1001, "Property": "Start Date",
            "Values": {"Number": "3650", "Unit": 16},
        }
        sample = action(
            "filter.health.quantity", "Health Samples",
            WFContentItemFilter=token("WFContentPredicateTableTemplate", {
                "WFActionParameterFilterPrefix": 1, "WFContentPredicateBoundedDate": False,
                "WFActionParameterFilterTemplates": [filter_type, filter_date],
            }),
            WFContentItemLimitEnabled=True, WFContentItemLimitNumber=1,
            WFContentItemSortProperty="Start Date", WFContentItemSortOrder="Latest First",
            **({"WFHKSampleFilteringUnit": spec["unit"]} if "unit" in spec else {}),
        )
        group = identity("found-" + name)
        action("conditional", WFControlFlowMode=0, GroupingIdentifier=group, WFCondition=100,
               WFInput={"Type": "Variable", "Variable": attachment(sample)})
        actual = action("properties.health.quantity", "Type",
                        WFContentItemPropertyName="Type", WFInput=attachment(sample))
        checked = action("text.match", "Matches", text=text(actual),
                         WFMatchTextPattern="(?i)^\\s*" + spec["pattern"] + "\\s*$",
                         WFMatchTextCaseSensitive=False)
        guard = identity("valid-" + name)
        action("conditional", WFControlFlowMode=0, GroupingIdentifier=guard, WFCondition=100,
               WFInput={"Type": "Variable", "Variable": attachment(checked)})
        value, unit, start = [
            action("properties.health.quantity", attr,
                   WFContentItemPropertyName=attr, WFInput=attachment(sample))
            for attr in ("Value", "Unit", "Start Date")
        ]
        stamp = action("format.date", "Formatted Date", WFDate=text(start),
                       WFDateFormatStyle="Custom", WFTimeFormatStyle="None",
                       WFDateFormat="yyyy-MM-dd HH:mm:ss Z")
        action("gettext", "Text", WFTextActionText=text(value, "|", unit, "|", stamp, "|", actual))
        action("conditional", WFControlFlowMode=1, GroupingIdentifier=guard)
        # Never send a mismatched sample's type, number, unit or date.
        action("gettext", "Text", WFTextActionText="!type")
        action("conditional", "If Result", WFControlFlowMode=2, GroupingIdentifier=guard)
        action("conditional", WFControlFlowMode=1, GroupingIdentifier=group)
        action("gettext", "Text", WFTextActionText="")
        line = action("conditional", "If Result", WFControlFlowMode=2, GroupingIdentifier=group)
        if len(body) > 1:
            body.append(",")
        body.extend(['"' + name + '":"', line, '"'])
    payload = action("gettext", "Text", WFTextActionText=text(*body, "}"))
    headers = token("WFDictionaryFieldValue", {"WFDictionaryFieldValueItems": [
        {"WFItemType": 0, "WFKey": text(name), "WFValue": text(val)}
        for name, val in (("Content-Type", "application/json"), ("X-GymHack-Key", key))
    ]})
    action("downloadurl", "Contents of URL", WFURL=ENDPOINT, WFHTTPMethod="POST",
           ShowHeaders=True, WFHTTPHeaders=headers, WFHTTPBodyType="File",
           WFRequestVariable=attachment(payload))
    return {
        "WFWorkflowName": "GymHack 健康同步",
        "WFWorkflowMinimumClientVersion": 1106, "WFWorkflowMinimumClientVersionString": "1106",
        "WFWorkflowClientVersion": "5114.0.8.3",
        "WFWorkflowHasOutputFallback": False, "WFWorkflowHasShortcutInputVariables": False,
        "WFWorkflowIcon": {"WFWorkflowIconGlyphNumber": 59437, "WFWorkflowIconStartColor": 4292093695},
        "WFWorkflowImportQuestions": [{
            "ActionIndex": 0, "ParameterKey": "WFTextActionText", "Category": "Parameter",
            "Text": "请粘贴 GymHack「健康 → 每日同步」中生成的配对密钥。请勿分享已配对的指令。",
            "DefaultValue": "",
        }],
        "WFWorkflowTypes": [], "WFWorkflowInputContentItemClasses": [],
        "WFWorkflowOutputContentItemClasses": [], "WFQuickActionSurfaces": [],
        "WFWorkflowActions": steps,
    }


if __name__ == "__main__":
    target = Path(sys.argv[1])
    target.parent.mkdir(parents=True, exist_ok=True)
    manifest = build()
    content = plistlib.dumps(manifest, fmt=plistlib.FMT_BINARY, sort_keys=True)
    assert plistlib.loads(content) == manifest
    assert len([s for s in manifest["WFWorkflowActions"] if s["WFWorkflowActionIdentifier"].endswith(".downloadurl")]) == 1
    assert manifest["WFWorkflowActions"][0]["WFWorkflowActionParameters"]["WFTextActionText"] == ""
    target.write_bytes(content)

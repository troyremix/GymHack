"""Check the pinned, public Apple Shortcuts download against the reviewed source.

The optional --inspect step reads the unencrypted Apple Archive payload of this
release using the lzfse package. iOS validates Apple's signature when importing.
This tool never edits a signed file or handles a real pairing key.
"""

import argparse
import hashlib
import json
import pathlib
import plistlib
import re

HERE = pathlib.Path(__file__).resolve().parent
SOURCE = HERE / "GymHack-template.plist"
SIGNED = HERE.parents[1] / "public" / "GymHack 健康同步.shortcut"
SOURCE_SHA256 = "e191bf84a632eece7e826f71ca44e6127632112c17ae7dd07686472cce8901a4"
SIGNED_SHA256 = "364d02b5f083d1e02c37d332c48af31b5e5dea570fd9779124cb6d555daf8dbb"


def check(condition, message):
    if not condition:
        raise ValueError(message)


def check_manifest(workflow):
    steps = workflow["WFWorkflowActions"]
    params = [step["WFWorkflowActionParameters"] for step in steps]
    ids = [step["WFWorkflowActionIdentifier"].removeprefix("is.workflow.actions.") for step in steps]
    check(ids[0] == "gettext" and params[0]["WFTextActionText"] == "", "Pairing slot must be empty")
    check(not re.search(r"[0-9a-f]{64}", str(workflow), re.I), "Unexpected key-shaped string")
    question, = workflow["WFWorkflowImportQuestions"]
    check(question["ActionIndex"] == 0 and question["ParameterKey"] == "WFTextActionText"
          and question["Category"] == "Parameter" and question["DefaultValue"] == "", "Import question mismatch")
    allowed = {"gettext", "comment", "nothing", "text.match", "filter.health.quantity", "conditional",
               "properties.health.quantity", "format.date", "downloadurl"}
    check(set(ids) == allowed, "Unexpected actions")
    specs = json.loads((HERE / "health-types.json").read_text(encoding="utf-8"))
    check(list(specs) == ["bodyMass", "rhr", "vo2"]
          and [s["filter"] for s in specs.values()] == ["Weight", "Resting Heart Rate", "VO2 Max"],
          "Health permission scope mismatch")
    samples = [i for i, name in enumerate(ids) if name == "filter.health.quantity"]
    check(len(samples) == 3, "Unexpected Health query count")
    for i, spec in zip(samples, specs.values()):
        sample = params[i]
        check(sample["WFContentItemSortProperty"] == "Start Date"
              and sample["WFContentItemSortOrder"] == "Latest First"
              and sample["WFContentItemLimitNumber"] == 1 and sample["WFContentItemLimitEnabled"]
              and not sample.get("WFHKSampleFilteringFillMissing")
              and "WFHKSampleFilteringGroupBy" not in sample, "Only real latest samples are allowed")
        check(ids[i-1] == "nothing" and sample.get("WFHKSampleFilteringUnit") == spec.get("unit"),
              "Each query needs an independent input and the expected unit")
        rule, date = sample["WFContentItemFilter"]["Value"]["WFActionParameterFilterTemplates"]
        check(rule["Property"] == "Type" and rule["Bounded"] and not rule["Removable"]
              and rule["Operator"] == 4 and rule["Values"]["Enumeration"] == {
                  "Value": spec["filter"], "WFSerializationType": "WFStringSubstitutableState"
              }, "Unexpected Health type filter")
        check(date == {"Property": "Start Date", "Operator": 1001, "Bounded": True, "Removable": False,
                       "Values": {"Number": "3650", "Unit": 16}}, "Missing bounded date predicate")
        check([params[i+j]["WFContentItemPropertyName"] for j in (2,5,6,7)] ==
              ["Type","Value","Unit","Start Date"] and
              all(params[i+j]["WFInput"]["Value"]["OutputUUID"] == sample["UUID"] for j in (2,5,6,7)),
              "Health sample properties must have the same source")
        match = params[i+3]
        check(ids[i+3] == "text.match"
              and match["text"]["Value"]["attachmentsByRange"]["{0, 1}"]["OutputUUID"] == params[i+2]["UUID"]
              and params[i+4]["WFInput"]["Variable"]["Value"]["OutputUUID"] == match["UUID"]
              and params[i+4]["WFCondition"] == 100 and params[i+11]["WFTextActionText"] == "!type",
              "A mismatched sample must never enter the request")
        pattern = re.compile(match["WFMatchTextPattern"])
        for name in ["Steps", "Step Count", "步数", "步數", "Active Calories", "Heart Rate", "Body Fat Percentage",
                     "Weight", "Resting Heart Rate", "VO2 Max"]:
            check(bool(pattern.fullmatch(name)) == (name == spec["filter"]), "Unexpected type accepted: " + name)
    check(ids.count("downloadurl") == 1 and ids[-1] == "downloadurl", "Expected exactly one request")
    request = params[-1]
    check(request["WFURL"] == "https://gymhack-health-in.vernalbarge4.chatgpt.site/sync"
          and request["WFHTTPMethod"] == "POST", "Unexpected destination")
    headers = {item["WFKey"]["Value"]["string"]: item["WFValue"]["Value"]
               for item in request["WFHTTPHeaders"]["Value"]["WFDictionaryFieldValueItems"]}
    check(set(headers) == {"X-GymHack-Key", "Content-Type"}
          and headers["Content-Type"]["string"] == "application/json", "Unexpected headers")
    key = headers["X-GymHack-Key"]
    check(key["string"] == "\ufffc" and key["attachmentsByRange"]["{0, 1}"]["OutputUUID"] == params[0]["UUID"]
          and str(params[0]["UUID"]) not in str(params[1:-1]), "Pairing key must be used only in the header")
    check(request["WFRequestVariable"]["Value"]["OutputUUID"] == params[-2]["UUID"], "Unexpected body reference")


def inspect_archive(data, expected):
    import lzfse

    # This particular pinned release has one LZFSE stream and one regular file.
    archive = lzfse.decompress(data[data.index(b"bvx2"):])
    start = archive.index(b"bplist00")
    check(archive.startswith(b"AA01") and b"Shortcut.wflow" in archive[:start], "Unexpected archive layout")
    workflow = plistlib.loads(archive[start:])
    check_manifest(workflow)
    for key in ("WFWorkflowActions", "WFWorkflowImportQuestions", "WFWorkflowIcon",
                "WFWorkflowInputContentItemClasses", "WFWorkflowTypes", "WFQuickActionSurfaces"):
        check(workflow[key] == expected[key], "Signed content differs in " + key)
    print("Embedded action list, import question, icon and input settings match the public template.")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--inspect", action="store_true", help="Also inspect content with lzfse.")
    args = parser.parse_args()
    source, signed = SOURCE.read_bytes(), SIGNED.read_bytes()
    check(hashlib.sha256(source).hexdigest() == SOURCE_SHA256, "Unsigned source does not match signed release")
    check(signed.startswith(b"AEA1") and hashlib.sha256(signed).hexdigest() == SIGNED_SHA256, "Signed release mismatch")
    workflow = plistlib.loads(source)
    check_manifest(workflow)
    if args.inspect:
        inspect_archive(signed, workflow)
    print("Verified blank release, one import question, three Health samples and single GymHack destination.")


if __name__ == "__main__":
    main()

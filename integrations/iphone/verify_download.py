"""Check the pinned, public Apple Shortcuts download against the reviewed source.

The optional --inspect step reads the unencrypted Apple Archive payload of this
release using the lzfse package. iOS validates Apple's signature when importing.
This tool never edits a signed file or handles a real pairing key.
"""

import argparse
import hashlib
import pathlib
import plistlib
import re

HERE = pathlib.Path(__file__).resolve().parent
SOURCE = HERE / "GymHack-template.plist"
SIGNED = HERE.parents[1] / "public" / "GymHack 健康同步.shortcut"
SOURCE_SHA256 = "24efe31ef2e1805b6d08521ff0644d2b43ef054bea7e579ec01fbac37d33dc96"
SIGNED_SHA256 = "01e40d590af47ef89197bc9cc4f1e87e165e1f69bc87711fd7e9d58c12ab636e"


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
    allowed = {"gettext", "comment", "filter.health.quantity", "conditional",
               "properties.health.quantity", "format.date", "downloadurl"}
    check(set(ids) == allowed, "Unexpected actions")
    samples = [p for name, p in zip(ids, params) if name == "filter.health.quantity"]
    types = []
    for sample in samples:
        check(sample["WFContentItemSortProperty"] == "Start Date"
              and sample["WFContentItemSortOrder"] == "Latest First"
              and sample["WFContentItemLimitNumber"] == 1 and sample["WFContentItemLimitEnabled"]
              and not sample["WFHKSampleFilteringFillMissing"], "Only real latest samples are allowed")
        rule, = sample["WFContentItemFilter"]["Value"]["WFActionParameterFilterTemplates"]
        types.append(rule["Values"]["Enumeration"]["Value"])
    check(types == ["Weight", "Resting Heart Rate", "VO2 Max"], "Health permission scope mismatch")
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

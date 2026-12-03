#!/usr/bin/env python3
"""Build the static Pages literature data from the maintained catalog."""

import csv
import json
import re
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
OUTPUT = ROOT / "docs/data/papers.json"
README_ANCHOR = re.compile(r'<a id="(p\d+)"></a>')
README_METADATA = re.compile(r"\((\d{4})(?:,\s*([^\n)]+))?\)")
README_BADGE = re.compile(r"\[!\[(Paper|Code|Project)\]\([^)]*\)\]\((https?://[^)]+)\)")
OFFENSIVE_CODE = re.compile(
    r"\b(attack\w*|backdoor\w*|jailbreak\w*|poison\w*|hijack\w*|exploit\w*|"
    r"inject\w*|rogue|vulnerabilit\w*|penetration|red[- ]team\w*)\b",
    re.IGNORECASE,
)


def read_csv(filename, id_column):
    with (DATA / filename).open(encoding="utf-8-sig", newline="") as file:
        rows = list(csv.DictReader(file))
    indexed = {row[id_column]: row for row in rows}
    if len(indexed) != len(rows) or "" in indexed:
        raise ValueError(f"{filename} contains missing or duplicate IDs")
    return indexed


def readme_metadata(readme):
    metadata = {}
    for line in readme.splitlines():
        if match := README_ANCHOR.search(line):
            badges = dict(README_BADGE.findall(line))
            date = README_METADATA.search(line[: line.index("[![")]) if "[![" in line else None
            record = {"links": {name.lower(): url for name, url in badges.items()}}
            if date:
                record["year"] = int(date.group(1))
                record["venue"] = date.group(2) or ""
            metadata[match.group(1).upper()] = record
    return metadata


def categories(value):
    entries = (entry.strip().split(" ", 1) for entry in value.split("|"))
    return {code.rstrip("."): title.strip() for code, title in entries}


def web_link(value):
    if value and urlsplit(value).scheme in {"https", "http"} and urlsplit(value).hostname:
        return value
    return ""


def build():
    papers = read_csv("papers_detailed.csv", "No.")
    links = read_csv("paper_links_full.csv", "编号")
    if papers.keys() != links.keys():
        raise ValueError("The two CSV catalogs must contain the same paper IDs")

    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    metadata = readme_metadata(readme)
    group_names = dict(re.findall(r"^### (\d+\.\d+) (.+)$", readme, re.MULTILINE))
    layer_names = {}
    grouped = defaultdict(dict)
    records = []
    for identifier, paper in papers.items():
        link = links[identifier]
        if link["论文"] != paper["Title"]:
            raise ValueError(f"{identifier}: inconsistent title across the two catalogs")
        layer_names.update(categories(paper["Category"]))
        topics = categories(paper["Subtopic"])
        for code, title in topics.items():
            grouped[code.split(".")[0]][code] = title

        supplement = metadata.get(identifier, {})
        badges = supplement.get("links", {})
        resources = {
            "paper": web_link(link["摘要页"] or badges.get("paper")),
            "pdf": web_link(link["PDF直链"]),
        }
        # Retain citations for all works. Link runnable code for general-purpose tools.
        if not OFFENSIVE_CODE.search(f'{paper["Title"]} {paper["Stage"]}'):
            resources["code"] = web_link(badges.get("code"))
            resources["project"] = web_link(badges.get("project"))
        if not resources["paper"]:
            raise ValueError(f"{identifier}: catalog has no paper URL")
        records.append(
            {
                "id": identifier,
                "title": paper["Title"],
                "year": supplement.get("year"),
                "venue": supplement.get("venue", ""),
                "stage": paper["Stage"],
                "tags": [tag.strip() for tag in paper["Tags"].split("|") if tag.strip()],
                "topics": list(topics),
                "links": {name: url for name, url in resources.items() if url},
            }
        )

    taxonomy = []
    for layer_id, layer_title in sorted(layer_names.items(), key=lambda item: int(item[0])):
        groups = {}
        for key, title in sorted(grouped[layer_id].items(), key=lambda item: tuple(map(int, item[0].split(".")))):
            index = ".".join(key.split(".")[:2])
            name = group_names.get(index, title)
            group = groups.setdefault(index, {"id": index, "title": name, "children": []})
            if key != index:
                group["children"].append({"id": key, "title": title})
        taxonomy.append({"id": layer_id, "title": layer_title, "groups": list(groups.values())})

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    content = {"taxonomy": taxonomy, "papers": records}
    OUTPUT.write_text(json.dumps(content, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(records)} records in {len(taxonomy)} categories to {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    build()

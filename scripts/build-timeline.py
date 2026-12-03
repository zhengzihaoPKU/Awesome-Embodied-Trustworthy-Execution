#!/usr/bin/env python3
"""Build the full four-layer timeline from the site's literature catalog."""

import html
import json
import re
from collections import Counter
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "docs/data"
LAYERS = {"1", "2", "3", "4"}
README_NAME = re.compile(r'<a id="(p\d+)"></a>\*\*(.+?)\*\*:')

# Display excerpts for work whose README entry does not name a method separately.
DISPLAY_TITLES = {
    "P015": "Hijacking Robots with a Piece of Paper",
    "P016": "GoBA",
    "P021": "One-Step Observation Perturbations",
    "P022": "Vision Transformer Dependability",
    "P028": "Sentinel Prompt Screening",
    "P031": "Vision–Language Models under Uncertain Inputs",
    "P035": "Error-Resilient Transformers",
    "P036": "Certifiably Quantisation-Robust Training",
    "P037": "VLA Instruction Grounding",
    "P038": "VLA Confidence Calibration",
    "P053": "CyDronE",
    "P061": "ROS2 End-to-End Timing Analysis",
    "P062": "RTI Connext QoS Guide",
    "P072": "Latency-Tolerant Cloud–Edge VLA",
    "P074": "Bit-Flip Attacks on VLAs",
    "P079": "AMD Versal AI Edge Gen 2",
    "P080": "VLA Characterization across XPUs",
    "P081": "π0.5 on Intel Core Ultra Series 3",
    "P083": "VLA-Perf",
    "P099": "Self-Adaptive VLA",
    "P103": "Sentinel Progress Monitoring",
    "P104": "Don't Drop the BATON",
    "P107": "Perception Attack Detection via Visual Odometry",
    "P108": "Attacking the Trusted Imagination",
    "P111": "Active Defense against False Data Injection",
    "P120": "Hide-and-Seek in Trajectories",
    "P131": "Failing Gracefully",
}


def main():
    catalog = json.loads((DATA / "papers.json").read_text(encoding="utf-8"))
    featured = json.loads((DATA / "timeline.json").read_text(encoding="utf-8"))
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    aliases = {identifier.upper(): html.unescape(label) for identifier, label in README_NAME.findall(readme)}
    featured_names = {node["id"]: node["label"] for node in featured}

    nodes = []
    undated = []
    context = []
    for paper in catalog["papers"]:
        identifier = paper["id"]
        layers = {topic.split(".")[0] for topic in paper["topics"]} & LAYERS
        if not layers:
            context.append(identifier)
            continue

        year = paper.get("year")
        if not isinstance(year, int):
            undated.append(identifier)
            continue

        label = (
            featured_names.get(identifier)
            or DISPLAY_TITLES.get(identifier)
            or aliases.get(identifier)
            or paper["title"]
        )
        for layer in sorted(layers):
            nodes.append({"id": identifier, "label": label, "year": year, "layer": layer})

    nodes.sort(key=lambda node: (node["layer"], node["year"], node["label"].casefold(), node["id"]))
    placements = {(node["id"], node["layer"], node["year"]) for node in nodes}
    if len(placements) != len(nodes):
        raise ValueError("The timeline contains duplicate placements in a layer")
    missing_featured = [
        node["id"] for node in featured if (node["id"], node["layer"], node["year"]) not in placements
    ]
    if missing_featured:
        raise ValueError(f"Featured timeline placements no longer match the source catalog: {missing_featured}")

    output = DATA / "timeline-full.json"
    output.write_text(json.dumps(nodes, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    unique_papers = len({node["id"] for node in nodes})
    counts = dict(sorted(Counter(node["layer"] for node in nodes).items()))
    print(f"Wrote {len(nodes)} layer placements for {unique_papers} works to {output.relative_to(ROOT)}")
    print(f"Layer counts: {counts}")
    print(f"Context-only works: {len(context)}. Layer works without a year: {', '.join(undated) or 'none'}.")


if __name__ == "__main__":
    main()

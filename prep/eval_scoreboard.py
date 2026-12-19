"""Fixed-eval scoreboard for ByWhen's deterministic validator layer (no model, no network).

Reads prep/eval_set.json, runs the validator functions in validator_spike.py on every
synthetic bill line, and reports per-field accuracy. A later shipped version writes the
same JSON shape to its own file, so /ship-log can show real progress on one fixed set.

Usage:
  python prep/eval_scoreboard.py [--label vX] [--json] [--out prep/score-vX.json]

The fixtures are synthetic watermarked examples, not real user bills. Scores here are
field accuracy on this 12-case fixture set only; they are not real-user metrics.
"""
import datetime
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import validator_spike as validator  # noqa: E402

EVAL_SET = HERE / "eval_set.json"
DISCLAIMER = (
    "Synthetic watermarked fixtures only; per-field accuracy on this fixed 12-case set, "
    "not real user bills or production metrics."
)


def evaluate_case(case, today):
    line = case["source_line"]
    amount = validator.parse_amount(line)
    due = validator.parse_due(line, today)
    due_iso = due.isoformat() if due is not None else None
    source_match = amount is not None and validator.amount_in_source(amount, line)
    window_ok = due is not None and validator.due_in_window(due, today)
    trusted = amount is not None and due is not None and source_match and window_ok
    checks = {
        "amount": amount == case["expected_amount"],
        "due": due_iso == case["expected_due"],
        "amount_in_source": source_match == (case["expected_amount"] is not None),
        "window": window_ok == case["expected_window"],
        "trusted": trusted == case["expected_trusted"],
    }
    return {
        "id": case["id"],
        "lang": case["lang"],
        "predicted_amount": amount,
        "predicted_due": due_iso,
        "predicted_trusted": trusted,
        "checks": checks,
        "fully_correct": all(checks.values()),
    }


def build_report(cases, label, today):
    rows = [evaluate_case(case, today) for case in cases]
    fields = ("amount", "due", "amount_in_source", "window", "trusted")
    field_scores = {
        field: {
            "correct": sum(1 for row in rows if row["checks"][field]),
            "total": len(rows),
        }
        for field in fields
    }
    return {
        "label": label,
        "pinned_today": today.isoformat(),
        "evaluated_on": datetime.date.today().isoformat(),
        "n": len(rows),
        "fully_correct": sum(1 for row in rows if row["fully_correct"]),
        "field_scores": field_scores,
        "disclaimer": DISCLAIMER,
        "cases": rows,
    }


def render_markdown(report):
    lines = [
        f"# ByWhen validator eval scoreboard: {report['label']}",
        "",
        f"- Fixture set: `prep/eval_set.json` ({report['n']} synthetic cases)",
        f"- Date pinned for due-window checks: {report['pinned_today']}",
        f"- Fully correct cases: {report['fully_correct']}/{report['n']}",
        "",
        "| Field | Correct | Accuracy |",
        "|---|---|---|",
    ]
    for field, score in report["field_scores"].items():
        pct = 100.0 * score["correct"] / score["total"] if score["total"] else 0.0
        lines.append(f"| {field} | {score['correct']}/{score['total']} | {pct:.1f}% |")
    lines += ["", "| Case | Lang | Amount | Due | Trusted | Fully correct |", "|---|---|---|---|---|---|"]
    for row in report["cases"]:
        amount = row["predicted_amount"] if row["predicted_amount"] is not None else "-"
        due = row["predicted_due"] or "-"
        lines.append(
            f"| {row['id']} | {row['lang']} | {amount} | {due} "
            f"| {'yes' if row['predicted_trusted'] else 'no'} "
            f"| {'yes' if row['fully_correct'] else 'NO'} |"
        )
    lines += ["", f"Note: {report['disclaimer']}"]
    return "\n".join(lines) + "\n"


def main(argv):
    label = "current"
    as_json = False
    out_path = None
    index = 0
    while index < len(argv):
        arg = argv[index]
        if arg == "--json":
            as_json = True
        elif arg == "--label" and index + 1 < len(argv):
            label = argv[index + 1]
            index += 1
        elif arg == "--out" and index + 1 < len(argv):
            out_path = pathlib.Path(argv[index + 1])
            index += 1
        else:
            print(__doc__)
            return 2
        index += 1
    cases = json.loads(EVAL_SET.read_text(encoding="utf-8"))
    report = build_report(cases, label, validator.TODAY)
    text = json.dumps(report, indent=2) + "\n"
    if out_path is not None:
        out_path.write_text(text, encoding="utf-8")
    if as_json:
        sys.stdout.write(text)
    else:
        sys.stdout.write(render_markdown(report))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

"""Build the deployable ByWhen static bundle.

Copies the shared engine and the public UI into a self-contained folder that can
be uploaded to any static host (no Node server needed). A tiny static JSON file
at api/health tells the page it is in static mode without making a failing
request. Usage: python app/build_static.py [--out app/dist]
"""
import argparse
import json
import pathlib
import shutil
import sys

APP = pathlib.Path(__file__).resolve().parent
DEFAULT_OUT = APP / "dist"
STATIC_HEALTH = {"status": "static", "service": "bywhen-static", "stores_bill_text": False}


def build(out=None):
    out = pathlib.Path(out) if out is not None else DEFAULT_OUT
    if out.exists():
        shutil.rmtree(out)
    (out / "api").mkdir(parents=True)
    shutil.copy2(APP / "public" / "index.html", out / "index.html")
    shutil.copy2(APP / "public" / "app.js", out / "app.js")
    shutil.copy2(APP / "public" / "styles.css", out / "styles.css")
    shutil.copy2(APP / "engine.js", out / "engine.js")
    (out / "api" / "health").write_text(json.dumps(STATIC_HEALTH) + "\n", encoding="utf-8")
    # GitHub Pages serves this folder; without .nojekyll it runs Jekyll over the files.
    (out / ".nojekyll").write_bytes(b"")
    return out


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default=str(DEFAULT_OUT))
    args = parser.parse_args(argv)
    out = build(args.out)
    files = sorted(str(p.relative_to(out)).replace("\\", "/") for p in out.rglob("*") if p.is_file())
    print(f"static bundle: {out}")
    for name in files:
        print(f"- {name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

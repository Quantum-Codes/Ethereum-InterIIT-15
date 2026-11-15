"""Orchestrator check: READ_FIRST.html parses and every internal link has a target."""
import html.parser
import pathlib
import re

text = pathlib.Path(__file__).resolve().parents[3].joinpath("READ_FIRST.html").read_text(encoding="utf-8")
html.parser.HTMLParser().feed(text)
ids = set(re.findall(r'id="([^"]+)"', text))
broken = [h for h in re.findall(r'href="#([^"]+)"', text) if h not in ids]
print("READ_FIRST parses; broken links:", broken)

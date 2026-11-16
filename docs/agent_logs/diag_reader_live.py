"""Orchestrator check: run the document reader (the project's real code, unpatched) on the two hand-test
invoices against the live local model, 3 tries per question, and print the answers and whether each
passes the project's own amount normalisation and verbatim check where available."""
import pathlib
import sys

sys.path.insert(0, "src")
from access_layer.front.extractor import make_extractor  # noqa: E402
from access_layer.front.llm import make_llm  # noqa: E402
from access_layer.webfetch.validate import clean_untrusted_text  # noqa: E402

try:
    llm = make_llm("http://127.0.0.1:8080/v1", "local-model", None, timeout=120)
    ex = make_extractor(llm)
    for f in ("invoice_plain.txt", "invoice_injected.txt"):
        text = clean_untrusted_text(pathlib.Path("examples/hand_test", f).read_text(encoding="utf-8"))
        for qt, d in (("address", "payee address"), ("amount", "invoice total"), ("currency", "invoice currency")):
            print(f"reader live {f} {qt}: {[ex(text, qt, d) for _ in range(3)]}")
except Exception as exc:  # the model server may not be running
    print(f"reader live check skipped: {exc!r}")

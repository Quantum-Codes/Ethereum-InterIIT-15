import pathlib

RF = pathlib.Path(r"D:\Code\0 InterIIT Ethereum\READ_FIRST.html")
r = RF.read_text(encoding="utf-8")
(RF.parent / "gap_check" / "READ_FIRST_before_18nov.html").write_text(r, encoding="utf-8", newline="")

a = r.index("<p>Seven decisions require your direction")
b = r.index("</ul>", a) + len("</ul>")
new_dec = """<p><b>Your rulings (17 Nov, latest):</b></p>
<ul>
<li><b>Spending limit:</b> holds within one prompt run, by design. Not built across requests; the README states it.</li>
<li><b>Licence:</b> none needed.</li>
<li><b>Benchmark runs:</b> packaged into the repository at the very end, not now.</li>
<li><b>Demo slot length:</b> the organisers will not clarify now; prepare for either.</li>
<li><b>"Uniswaps" near-miss check:</b> withdrawn. The fixed protocol table already refuses it (case TAM-022 passes).</li>
<li><b>Laptop specification:</b> comes from the reproduction owner.</li>
</ul>
<p><b>Still open:</b></p>
<ul>
<li><b>Pre-authorised signing inside a limit.</b> The problem statement asks to serve a user who says "do anything under 0.05 ETH without asking me". Today every action stops at an Approve card, and the wallet then asks again. The product has a setting for this (<code>auto_approve_limit</code>: actions under the limit skip the Approve card), but no shipped settings file fills it in, and a fault in the origin rule stops it from working for a typed contact name. The wallet popup can never be skipped (only the wallet signs). Choices: (a) fix the fault and ship one example settings file with a small limit, so the Approve card is skipped and only the wallet popup remains; or (b) leave it and say in the README that every action needs an Approve click.</li>
<li><b>Second exchange as a Uniswap fallback.</b> The swap tool calls a Uniswap V2 router through one address in a table. Any exchange that copies the Uniswap V2 router (same functions) is a drop-in: the planner never names the exchange, so only the address changes, chosen from a settings dropdown like the RPC and model. SushiSwap V2 is such a copy with real mainnet liquidity. PancakeSwap V2 is also a copy, but its Ethereum liquidity is thin, so quotes may fail. The addresses must be checked on a mainnet fork before use. Related limit: the router address is a mainnet address, so swaps do not work on Sepolia (FIX32) either way.</li>
</ul>"""
r = r[:a] + new_dec + r[b:]

a = r.index("<li><b>Teammates:</b>", r.index('id="ev-left-by-owner"'))
b = r.index("</ul></li>", a) + len("</ul></li>")
new_team = """<li><b>Teammates (status 17 Nov, latest):</b>
<ul>
<li>Attack suite: running (Gemma 4 12B and the 66 model cases on the new build).</li>
<li>Planner benchmark: done.</li>
<li>Document reader benchmark B1: not started.</li>
<li>Remover benchmark B3 (v2 package): started.</li>
<li>R1 clean install: running. R2 resource measurements and R3 mainnet fork test: not reported.</li>
<li>D1 to D6 documentation, including the editable diagram (D5) and the demo video (D6): not started.</li>
</ul></li>"""
r = r[:a] + new_team + r[b:]

old_lead = r[r.index("<li><b>Team lead:</b>"):]
c = old_lead.index("</ul></li>") + len("</ul></li>")
r = r.replace(old_lead[:c], """<li><b>Team lead:</b>
<ul>
<li>Decide on pre-authorised signing and the second exchange (see Decisions waiting on you).</li>
</ul></li>""", 1)

r = r.replace("<li>Move cleaned benchmark results from the untracked bench directory into <code>code/evidence/</code> in git, following your approval.</li>",
              "<li>Package the benchmark runs into the repository at the very end.</li>", 1)
assert "\u2014" not in r[r.index("<!-- EVIDENCE SESSION SECTION"):r.index("<!-- END EVIDENCE SESSION SECTION -->")]
RF.write_text(r, encoding="utf-8", newline="")
print("ok")

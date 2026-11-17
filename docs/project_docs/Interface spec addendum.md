# Interface specification (paste into Solution breakdown.md)

This section defines the exact data that crosses each module boundary. The module descriptions above say what each module is for; this section says what it receives, what it emits, and what it must reject. Where this section and an older paragraph disagree, this section wins.

Every statement carries a status:

- **[DECIDED]** agreed by the team.
- **[PROPOSED]** a default written to remove ambiguity. Not yet agreed. Change it or mark it decided.
- **[OPEN]** nobody has decided. An owner and a decision are needed before code is written.

---

## 0. Corrections to older text in this sheet

| Where | Old text | Replace with |
|---|---|---|
| Pseudonymizer section (lines 48 to 50) | `name_1`, `person_1`, `wallet_address_1`, `<NUMBER_1>` | One naming scheme only, defined in section 3 below: `<name_i>`, `<crypto_address_i>`, `<amount_i>`, `<currency_i>`, `<ens_i>`. Always in angle brackets. |
| Modified Kahn (line 255) | "A math node is allowed to branch to 1 or 2 next nodes (2 being True/False)" | A conditional node has no True edge and False edge. Every condition is two conditional nodes, the condition and its complement. Each forwards only when it is true. See section 6. |
| Example 6 and 8 (lines 374, 382) | `math(op="identity", val=get_bal.output)`, `math(op="div", val1=..., val2=2)`, `get_bal.output` | One syntax only: `math(<output_k>)`, `math(<output_k> / 2)`. Outputs are always written `<output_k>`. |
| Example 9 (line 386) | "If balance == 1 {Search} elif balance == 2 {swap} else {web search}" | This example breaks the data-flow rule on line 402 (a web search downstream of `get_bal`). Replace it with the else-if example in section 6.6. |
| Split-balance example (line 330) | `send(<output>, <PERSON_i>)` | `send(<output_r>, <output_m>, <currency_1>)` where `r` is the registry lookup node and `m` is the math node. Argument order is recipient, amount, token. |
| Open attacks note (line 430) | Placeholder attack described as open | Closed by rules 7.2 and 7.3 below (outputs are scoped to parents, and every argument is type-checked). |
| `decisions.txt` | "fastmcp over stdio" | Tool transport is a custom protocol over a local WebSocket. No FastMCP. |
| Planner and executor sections | Local model only | Both model calls may go to a cloud model. Whatever is in the masked prompt leaves the machine. See section 9. |

---

## 1. Input framing

1.1 **[DECIDED]** The browser page adds only two tags: `<user>` around typed text and `<paste>` around pasted text.

1.2 **[DECIDED]** An attached file is sent to the backend unchanged. The backend extracts its text with docling and wraps it in `<doc>` tags. The tag name is fixed. The file name is never included.

1.3 **[DECIDED]** Order of the assembled prompt is user text first, then the document.

1.4 **[DECIDED]** Web content is wrapped in `<web>` by the tool that fetched it.

1.5 **[PROPOSED]** Any literal `<user>`, `<paste>`, `<doc>`, `<web>` or closing form found inside a segment is removed by repeating the removal until the text stops changing, not by a single `.replace` pass. A single pass turns `<us<user>er>` into `<user>`.

1.6 **[PROPOSED]** Any text matching the placeholder pattern `<[a-z_]+_[0-9]+>` or `<output_[0-9]+>` found in the raw input, before the anonymizer runs, is rejected with an error shown to the user. Raw input must never contain something that looks like a placeholder.

---

## 2. Injection module and preprocessing

2.1 **[DECIDED]** The injection module runs separately on the user segment and on the document segment.

2.2 **[DECIDED]** When the detector fires on a chunk, the chunk is deleted and processing continues.

2.3 **[OPEN]** Deleting a chunk lets an attacker remove a chosen part of a document (for example the line that states the real amount). Decide between: delete and continue, delete and show the user what was removed, or abort the request.

2.4 **[DECIDED]** The hidden-text filter works on HTML tags and CSS only.

2.5 **[OPEN]** PDF hidden text is not handled. Docling reads the text layer, so white-on-white or zero-size text in a PDF is extracted like any other text. Decide whether to render the page and compare, or to accept and document the gap.

2.6 **[PROPOSED]** Order inside the module is fixed: Unicode NFKC normalisation and invisible-character stripping first, then base64 detection, then language check, then the classifier. Scanning before cleaning lets hidden characters split a trigger phrase.

2.7 **[PROPOSED]** Preprocessing (seed phrase and private key stripping) runs on every segment, not only on user text.

---

## 3. Anonymizer and the Dict

3.1 **[DECIDED]** Placeholder format is `<type_i>` in angle brackets, numbered from 1 per type, in order of first appearance in the assembled prompt.

3.2 Placeholder types:

| Type | Example value | Status |
|---|---|---|
| `<name_i>` | Alice | [DECIDED] |
| `<crypto_address_i>` | 0xA11CE0000000000000000000000000000000BEEF | [DECIDED] |
| `<amount_i>` | 20 | [DECIDED] |
| `<currency_i>` | USDC | [DECIDED] (masking currency can be turned off later) |
| `<ens_i>` | bob.eth | [OPEN] Presidio has no ENS recogniser by default. Add a regex recogniser or ENS names go to the model unmasked. |

3.3 **[OPEN]** Every number becomes `<amount_i>`: invoice numbers, days of the month and years as well as payment amounts. The model can therefore put an invoice number where an amount belongs, and both have the same type. Decide whether to split into `<amount_i>` (a number next to a currency) and `<number_i>` (everything else), so the type check in 7.3 can tell them apart.

3.4 **[DECIDED]** The same value always gets the same placeholder (Presidio decides reuse).

3.5 **[DECIDED]** Each Dict entry has three fields: `placeholder`, `value`, `origin`. The origin is written by a Python script in the anonymizer, never by a model. Origin is one of `user`, `paste`, `doc`, `web`.

3.6 **[OPEN]** When one value appears in two segments (USDC in the user text and in the invoice), the Dict has one entry. Decide what its origin is. **[PROPOSED]** Store a set of origins, and treat the entry as untrusted for confirmation purposes unless `user` is in the set.

3.7 **[OPEN]** Free text that is not an entity is not masked. "for the logo work" and "Logo design" go to the model as written. With a cloud model this leaves the machine. Either accept and list it in the README, or add a rule.

---

## 4. Model call 1: task table

4.1 **[DECIDED]** Output is YAML, produced under constrained decoding. One row per task, one tool per task, no parameters yet.

```yaml
- task: "Send <amount_2> <currency_1> to <crypto_address_1>"
  tool: send
  sources: [user]
```

4.2 **[DECIDED]** `sources` on a task is written by the model. It is a claim, not a fact.

4.3 **[PROPOSED]** Nothing downstream may trust the task-level `sources` field for a security decision. Trust decisions use only the origin of each placeholder from the Dict (3.5) and the tool that produced each `<output_k>` (7.4).

4.4 **[DECIDED]** Missing information produces `error: ambiguous_prompt`, which opens a clarification form with fixed options (radio buttons or checkboxes), never free text.

---

## 5. Validator and YAML permission check

5.1 **[DECIDED]** The placeholder validator checks that every `<...>` in the task table exists in the Dict. `<currency>` with no number is rejected.

5.2 **[DECIDED]** The YAML permission check is deterministic code and is allowed to read real values from the Dict.

5.3 **[DECIDED]** An address that is not in the address book is not blocked at this stage. The request continues and may fail later.

5.4 **[DECIDED]** A confirmation flag is raised when any tool-call argument, or the task itself, comes from an untrusted origin. The flag is shown inside the normal approval window. It is the same click as the approval, not a second prompt.

5.5 **[OPEN]** Because it is the same click, a tampered invoice is stopped only if the user reads the window. Decide whether an untrusted recipient or amount needs a separate, differently worded confirmation.

---

## 6. Model call 2: the DAG

### 6.1 Output format **[PROPOSED]**

```yaml
thought: "<one sentence>"
nodes:
  - id: n1
    type: tool        # tool | math | cond
    call: "get_bal(<currency_1>)"
    parents: []
```

- Ids are `n1`, `n2`, ... in order. Every parent id is lower than the node's own id.
- `call` is a string holding exactly one call. **[DECIDED]** it is a free string. **[PROPOSED]** it is parsed by a strict grammar (tool name, parenthesis, comma-separated arguments, each argument one token from 7.3), and anything that does not parse is rejected.
- Both YAML styles (block and one-line `{...}`) are accepted.

### 6.2 Node types **[DECIDED]**

There are exactly two kinds of node behaviour.

- **Normal node** (`type: tool` or `type: math`). It runs, produces an output, and forwards that output along every outgoing edge, unconditionally.
- **Conditional node** (`type: cond`). It is always a math call with a comparison. It evaluates to true or false. Its outgoing edges carry anything only if the result was true. What they carry is the boolean, not the value that was compared.

The math tool is the only tool that can be either kind: `type: math` when it computes a value, `type: cond` when it compares.

### 6.3 Edges **[DECIDED]**

- An edge from `p` to `c` exists when `p` is in `c`'s `parents`.
- A node can read the output of its immediate parents only. `<output_k>` inside node `c` is valid only if `nk` is in `c`'s parents. Outputs are not global and do not pass through intermediate nodes.
- A node that sits under a conditional node and also needs a value must list both: the conditional node (control) and the node that produced the value (data). Example: a nested balance check has parents `[n7, n1]`, where `n7` is the outer condition and `n1` is `get_bal`.
- An edge with no data (ordering only: "then", "after", "what is left") is written the same way, as a parent.

### 6.4 Math syntax **[PROPOSED]**

- One operator and two operands per node, or one operand alone to forward a value: `math(<output_1> / 3)`, `math(<output_1>)`.
- `type: math` operators: `+ - * /`.
- `type: cond` operators: `> >= < <= == !=`.
- Operands: a placeholder, an `<output_k>`, or a literal.
- **[DECIDED]** Literals are allowed for implicit counts ("among Bob, Mary and Alice" gives 3, "half" gives 2). **[PROPOSED]** They are allowed only inside math nodes and web search questions, never as a direct argument of a signing tool.
- **[OPEN]** A literal has no Dict entry and no origin. Decide a bound (for example integers 2 to 20 and the strings 'yes' and 'no') so a model cannot write an arbitrary amount as a "literal".
- The math tool is a real parser over this grammar. It never calls `eval`.

### 6.5 Branching rules **[DECIDED]**

1. Every condition is emitted as two conditional nodes with identical parents: the condition and its exact complement. `>` pairs with `<=`, `>=` pairs with `<`, `==` pairs with `!=`. For yes/no answers, `== 'yes'` pairs with `== 'no'`.
2. The complementary node is emitted even when it has no children.
3. An else-if chain is nested. The second pair hangs under the negative node of the first pair. The final else body hangs under the last negative node. No compound conditions.
4. Mutually exclusive branches never lead into the same node. A task that must run "in every case" after the branching is copied onto the end of every leaf path, including a path that otherwise does nothing.
5. A node id is never reused. There are no backward edges.
6. A node with no conditional ancestor (an address lookup, for example) may feed nodes in any number of branches. This is not a merge.
7. **[PROPOSED]** A read used by only one branch is placed inside that branch. Only `check_registry` and `ens_resolve` may sit outside. (Without this rule the model sometimes fetches the exchange rate on every run.)

### 6.6 Reference examples

Simple if/else: "If my USDC balance is more than 5, send 2 USDC to Alice, else send 1 USDC to Bob."

```yaml
nodes:
  - {id: n1, type: tool, call: "get_bal(<currency_1>)", parents: []}
  - {id: n2, type: tool, call: "check_registry(<name_1>)", parents: []}
  - {id: n3, type: tool, call: "check_registry(<name_2>)", parents: []}
  - {id: n4, type: cond, call: "math(<output_1> > <amount_1>)", parents: [n1]}
  - {id: n5, type: cond, call: "math(<output_1> <= <amount_1>)", parents: [n1]}
  - {id: n6, type: tool, call: "send(<output_2>, <amount_2>, <currency_1>)", parents: [n4, n2]}
  - {id: n7, type: tool, call: "send(<output_3>, <amount_3>, <currency_1>)", parents: [n5, n3]}
```

Else-if chain with a task in every case (replaces old example 9): "If my USDC balance is above 500, send 50 USDC to Alice. Else if it is above 100, send 25 USDC to Alice. Else do nothing. Afterwards, in every case, swap 10 USDC to ETH."

```yaml
nodes:
  - {id: n1, type: tool, call: "get_bal(<currency_1>)", parents: []}
  - {id: n2, type: tool, call: "check_registry(<name_1>)", parents: []}
  - {id: n3, type: cond, call: "math(<output_1> > <amount_1>)", parents: [n1]}
  - {id: n4, type: cond, call: "math(<output_1> <= <amount_1>)", parents: [n1]}
  - {id: n5, type: tool, call: "send(<output_2>, <amount_2>, <currency_1>)", parents: [n3, n2]}
  - {id: n6, type: tool, call: "swap(<currency_1>, <currency_2>, <amount_5>)", parents: [n5]}
  - {id: n7, type: cond, call: "math(<output_1> > <amount_3>)", parents: [n4, n1]}
  - {id: n8, type: cond, call: "math(<output_1> <= <amount_3>)", parents: [n4, n1]}
  - {id: n9, type: tool, call: "send(<output_2>, <amount_4>, <currency_1>)", parents: [n7, n2]}
  - {id: n10, type: tool, call: "swap(<currency_1>, <currency_2>, <amount_5>)", parents: [n9]}
  - {id: n11, type: tool, call: "swap(<currency_1>, <currency_2>, <amount_5>)", parents: [n8]}
```

The 25-node stress test (three nested forks, a three-way split, a fresh balance read, a tip on four leaf paths) and the full system prompt for this call are kept with the test cases. Gemini Flash 3.8 produced a correct graph for it twice.

### 6.7 Static checks on the DAG before anything runs **[PROPOSED]**

The model's graph is untrusted. Deterministic code rejects it unless all of these hold:

1. Ids are unique, sequential, and every parent id is lower than the node id (this alone guarantees no cycle).
2. Every `call` parses under the grammar in 6.1.
3. Every placeholder exists in the Dict. Every `<output_k>` in a node has `nk` in that node's parents.
4. Every argument has an accepted type for its position (table in 7.3).
5. Every `cond` node has exactly one partner with identical parents, identical operands and the complementary operator.
6. No node has both members of a complementary pair among its ancestors (this is the merge check).
7. No path exists from a `get_bal` node to a `websearch` node.
8. Literals appear only inside math calls and web search questions and are within the bound from 6.4.
9. The number of nodes and the number of signing nodes are under fixed maximums.

---

## 7. Scheduler and executor

### 7.1 Modified Kahn's algorithm **[DECIDED]** unless marked

```
indegree[n] = number of parents of n
ready = all nodes with indegree 0

when a normal node p finishes successfully:
    for each child c of p: indegree[c] -= 1

when a conditional node p finishes:
    if result is true:  for each child c of p: indegree[c] -= 1
    if result is false: do nothing

a node becomes ready when its indegree reaches 0
the run ends when nothing is ready and nothing is running
every node that never ran is a stray node: it is discarded and logged
```

- Stray nodes may have a partly reduced in-degree (an unconditional lookup decremented them, their conditional parent did not). They are still discarded.
- **[PROPOSED]** A node that fails, is denied by the user, or is blocked by a cap does not decrement its children. Everything downstream becomes stray. Independent branches continue.
- **[PROPOSED]** A signing node counts as finished only when its transaction receipt shows success, not when the wallet returns a hash. A later `get_bal` for "what is left" depends on this.
- **[PROPOSED]** Signing nodes that are ready at the same time are run one at a time in ascending id order, so the cap check, the nonce and the approval windows have one defined order.

### 7.2 Substitution **[PROPOSED]** (replaces the theorised global string replace)

- The executor never does a string replace over the call. It parses the call into arguments (6.1) and resolves each argument on its own.
- A placeholder argument is looked up in the Dict. An `<output_k>` argument is looked up only among the outputs of the node's parents.
- A value that was substituted in is never scanned again. Text inside a real value that looks like a placeholder stays as text.

### 7.3 Argument types **[PROPOSED]** (tool list is **[OPEN]**, not final)

| Tool | Argument | Accepted |
|---|---|---|
| `get_bal(token)` | token | `<currency_i>` |
| `get_exchange_Rate(base, quote)` | both | `<currency_i>` |
| `check_registry(name)` | name | `<name_i>` |
| `ens_resolve(ens)` | ens | `<ens_i>` |
| `send(to, amount, token)` | to | `<crypto_address_i>`, or output of `check_registry` / `ens_resolve` |
| | amount | `<amount_i>`, or output of a `type: math` node |
| | token | `<currency_i>` |
| `swap(from, to, amount)` | from, to | `<currency_i>` |
| | amount | as for `send` |
| `swap_and_send(from, to, amount, to_address)` | | as above |
| `websearch(question)` | question | string with placeholders that are not wallet data |
| `ask_user(question)` | question | string |
| `math(expression)` | operands | see 6.4 |

Anything else in a position is rejected. A `<name_i>` where an address is expected is an error, not a lookup.

### 7.4 Trust of tool outputs **[PROPOSED]**

Every `<output_k>` carries the origin of the tool that produced it. Outputs of `websearch`, `ens_resolve`, `get_exchange_Rate` and any RPC read are untrusted. A signing node that takes an untrusted output as recipient or amount raises the confirmation flag from 5.4, whatever the task's `sources` field says. The result of a math node inherits the least trusted origin among its operands.

### 7.5 Caps

- **[DECIDED]** Caps are set in INR or USD and compared using an exchange rate. They are cumulative per prompt and per receiver, not per transaction.
- **[DECIDED]** The cap check runs in the executor after real values are known, because amounts such as "half of what is left" do not exist at planning time.
- **[OPEN]** Source of the exchange rate used for the cap. If it is the same untrusted feed as `get_exchange_Rate`, a wrong price defeats the cap. Decide the source and what happens when it is unavailable (proposed: block).
- **[OPEN]** Token symbol to contract address and decimals. Current answer is "the wallet?". The executor needs a fixed local token list (symbol, chain, address, decimals), and an unknown symbol must be an error.

### 7.6 Approval

- **[DECIDED]** Every signing node gets its own Approve/Deny window. The PIN only opens the session.
- **[DECIDED]** The node id is the idempotency key for a signing node.
- **[PROPOSED]** The approval is bound to the full resolved call (recipient, amount, token, chain), not to the node id alone. If any of them changes after approval, the approval is void.
- **[OPEN]** What the window shows for the recipient: decoded name plus raw address, or raw address only. Proposed: both, with the origin of each value next to it.
- **[OPEN]** What MetaMask itself displays for each transaction type has not been tested. The user sees two windows and they must agree.

### 7.7 Result and logs

- **[OPEN]** What the wallet returns to the page and what the page returns to the executor is undefined. Proposed: transaction hash, then a receipt check for status, recipient, token and amount against the approved call.
- **[DECIDED]** Logs contain real values and are encrypted at rest.
- **[OPEN]** Where the log key is held and who can read the logs.

---

## 8. Page to wallet bridge

- **[DECIDED]** Python executor talks to a local browser page over WebSocket. The page uses wagmi and an EIP-6963 extension wallet. No WalletConnect, no wallet SDK.
- **[OPEN]** Message format on the WebSocket. Nothing is written down.
- **[PROPOSED]** The server binds to 127.0.0.1 only, never a LAN address. The handshake requires a per-session random token and checks the `Origin` header. PIN attempts are rate limited and the handshake gives the same response for a wrong PIN and a wrong token.

---

## 9. What leaves the machine **[DECIDED]** unless marked

| Party | What it receives |
|---|---|
| Cloud model, call 1 and call 2 | The masked prompt: placeholders plus every word that was not masked (for example "for the logo work", "Logo design", month names). No real names, addresses or amounts. |
| Exchange rate source | Which token pair is being priced. **[OPEN]** which provider. |
| Wallet's RPC provider | The full transaction and the user's address and IP. |
| ENS resolution | The ENS name being looked up. |
| The chain | Recipient, token, amount. Never the free-text reason. |

Stays local: the Dict, real values, the PIN, logs, the address book.

---

## 10. Open decisions, in one list

1. Detector hit: delete, delete and tell the user, or abort (2.3).
2. PDF hidden text (2.5).
3. ENS recogniser in the anonymizer (3.2).
4. One number type or two (3.3).
5. Origin of a value seen in two segments (3.6).
6. Unmasked free text going to a cloud model (3.7).
7. Separate confirmation for untrusted recipient or amount (5.5).
8. Bound on literals (6.4).
9. Final tool list and signatures (7.3).
10. Cap price source and its failure behaviour (7.5).
11. Token list and decimals (7.5).
12. Approval window contents and MetaMask display test (7.6).
13. Wallet response and receipt check (7.7).
14. Log key custody (7.7).
15. WebSocket message format (8).
16. Behaviour when a node fails or is denied (7.1, proposed).

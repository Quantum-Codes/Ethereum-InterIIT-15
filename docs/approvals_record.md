# Approvals record: why the app keeps its own list of the permissions you gave

## The problem: permissions you forget about

An approval does not end when the request that made it ends.

- An ERC-20 `approve` lets a spender move your tokens until it is spent or revoked, and that can be
  months later.
- An EIP-2612 `permit` and a Permit2 permit are signatures. Anyone holding the signature can use it
  until its deadline.
- A Permit2 allowance stays valid until its expiry.

People approve a router or a contract to get one swap done, then forget about it. A forgotten
permission is still live, and that is exactly the kind a drained wallet usually comes from: an old
approval to a contract that later turned out to be malicious or got hacked, or a permit signature that
leaked. **"I approved it and forgot that I did" is the failure we want to prevent.** The user should
always be able to ask "what did I allow, and to whom?" and get a true answer.

## Why the chain alone cannot answer it

- An ERC-20 allowance is stored as `allowance[owner][spender]`. The token can answer "how much may X
  spend for Y?", but it cannot list every X. Finding them means searching the `Approval` event history
  of every token. On public RPC nodes that is slow and rate-limited, and a full-history scan is not
  practical (see the approvals discussion for the numbers).
- A permit that was signed but never submitted is not on the chain at all. No explorer, indexer or
  RPC node can show it. Only the app that built it knows it exists.

Services such as revoke.cash use indexers to list on-chain approvals. They still cannot see unused
signed permits, and they mostly show approvals you gave, not the context they were given in.

## What the app does

Every spending permission the user gives through this app is written down the moment the wallet
confirms it, in a local file next to `.env`:

- **File:** `approvals_record.json`. It is gitignored, readable only by the owner (mode 0600), and
  written atomically.
- **Recorded:** ERC-20 approvals, approvals for Permit2, EIP-2612 permits, Permit2 permits, Permit2
  allowances, and revokes. Sends and swaps are not recorded, because they are not standing permissions.
  Neither is the automatic reset-to-zero that runs before a USDT-style approve.
- **Each entry holds:** the time, the network, the account, the kind, the token, the spender and its
  name, the amount, the expiry (for permits and Permit2), the transaction hash (or "signed in the
  wallet" for a signature), and whether it was auto-approved under the user's limit.
- **Never stored:** the signature itself, keys, or the prompt text. A stored signature would be a usable
  permission; the record only needs to say that one exists.

## Asking for it

The planner has a read tool, `list_approvals(period, kind, count?)`:

| You type | Plan |
| --- | --- |
| "show the approvals I gave in the last week" | `list_approvals('week', 'all')` |
| "my permits from the last 3 days" | `list_approvals('day', 'permit', <number_1>)` |
| "Permit2 approvals this month" | `list_approvals('month', 'permit2')` |
| "everything I ever approved" | `list_approvals('all', 'all')` |

- **period:** `day`, `week`, `month` (30 days), `year` or `all`.
- **kind:** `all`, `approve` (ERC-20 approve and revoke), `permit` (EIP-2612) or `permit2`.
- **count:** an optional number the user typed.

The answer lists each entry with its time, kind, spender (with its name), amount, expiry ("expires in 3
days" or "expired") and transaction hash. It covers the connected account on the current network.

The tool only reads the local file. It makes no network call, its output is only shown to the user (it
never feeds math, a condition or a signing step), and like the other wallet reads it can never flow into
a web search.

## Limits

- **Only this app:** the record covers permissions given through this app. Approvals made in other apps
  or wallets are not in it; use an indexer-based checker for those.
- **Not a live check:** it records what was given, not what is still unspent. An approval may since have
  been used up or revoked elsewhere. To check one live, ask for its allowance (`allowance` /
  `get_permit2_allowance`). Revokes made through this app are recorded.

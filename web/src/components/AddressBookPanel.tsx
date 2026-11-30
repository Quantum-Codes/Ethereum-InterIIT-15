import { useEffect, useRef, useState, type FormEvent } from "react";
import { chainDisplayName } from "../state";
import type { CloudSetupState } from "../types";

export interface AddressBookPanelProps {
  bridgeReady: boolean;
  runActive: boolean;
  setup: CloudSetupState | null;
  notice: { ok: boolean; message: string } | null;
  /** The wallet's network: the panel shows and saves that network's own address book. */
  chainId: number | null;
  onSaveAddressBook: (addressBook: Record<string, string>, chainId: number | null) => boolean;
}

const ETH_ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
const ENS_LIKE_RE = /\.eth$/i;

function validateEntry(
  rawName: string,
  rawAddr: string,
  existingNames: string[],
  skipName?: string
): { name: string; address: string } | { error: string } {
  const name = rawName.trim();
  const address = rawAddr.trim();
  if (!name) {
    return { error: "Contact name cannot be empty." };
  }
  if (/[\r\n\0]/.test(name) || name.length > 100) {
    return { error: "Contact name must be a single line up to 100 characters." };
  }
  if (name.toLowerCase().startsWith("0x")) {
    return { error: "Contact name cannot be a 0x address." };
  }
  if (ENS_LIKE_RE.test(name)) {
    return { error: "Contact name cannot be an ENS (.eth) name." };
  }
  const low = name.toLowerCase();
  const skipLow = skipName?.trim().toLowerCase();
  if (existingNames.some((n) => n.trim().toLowerCase() === low && n.trim().toLowerCase() !== skipLow)) {
    return { error: `A contact named "${name}" already exists.` };
  }
  if (!ETH_ADDR_RE.test(address)) {
    return { error: "Address must be a 0x wallet address with 40 hex characters." };
  }
  return { name, address };
}

export function AddressBookPanel({
  bridgeReady,
  runActive,
  setup,
  notice,
  chainId,
  onSaveAddressBook,
}: AddressBookPanelProps) {
  // Each network (Anvil, Sepolia) has its own book when the settings list one for it.
  const perNetwork = chainId !== null ? setup?.addressBooks?.[String(chainId)] : undefined;
  const serverBook = perNetwork ?? setup?.addressBook ?? {};
  const networkName = chainId !== null ? chainDisplayName(chainId) : null;
  const entries = Object.entries(serverBook);

  const [newName, setNewName] = useState("");
  const [newAddr, setNewAddr] = useState("");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editAddr, setEditAddr] = useState("");
  const [saving, setSaving] = useState(false);
  const [localNotice, setLocalNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const pendingActionRef = useRef<"add" | "edit" | "remove" | null>(null);

  useEffect(() => {
    if (!notice || !pendingActionRef.current) return;
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    setSaving(false);
    setLocalNotice(notice);
    if (notice.ok) {
      if (action === "add") {
        setNewName("");
        setNewAddr("");
      } else if (action === "edit") {
        setEditingKey(null);
        setEditName("");
        setEditAddr("");
      }
    }
  }, [notice]);

  const submitBook = (nextBook: Record<string, string>, action: "add" | "edit" | "remove") => {
    const sent = onSaveAddressBook(nextBook, chainId);
    if (!sent) {
      setLocalNotice({
        ok: false,
        message:
          "The bridge is not connected, so nothing was saved. Start the access layer and open the URL it prints, then try again.",
      });
      return;
    }
    pendingActionRef.current = action;
    setSaving(true);
    setLocalNotice(null);
  };

  const handleAdd = (event: FormEvent) => {
    event.preventDefault();
    const check = validateEntry(newName, newAddr, Object.keys(serverBook));
    if ("error" in check) {
      setLocalNotice({ ok: false, message: check.error });
      return;
    }
    submitBook({ ...serverBook, [check.name]: check.address }, "add");
  };

  const startEdit = (name: string, address: string) => {
    setEditingKey(name);
    setEditName(name);
    setEditAddr(address);
    setLocalNotice(null);
  };

  const handleSaveEdit = (event: FormEvent, originalName: string) => {
    event.preventDefault();
    const check = validateEntry(editName, editAddr, Object.keys(serverBook), originalName);
    if ("error" in check) {
      setLocalNotice({ ok: false, message: check.error });
      return;
    }
    const nextBook: Record<string, string> = {};
    for (const [k, v] of entries) {
      if (k === originalName) {
        nextBook[check.name] = check.address;
      } else {
        nextBook[k] = v;
      }
    }
    submitBook(nextBook, "edit");
  };

  const handleRemove = (name: string) => {
    const nextBook: Record<string, string> = {};
    for (const [k, v] of entries) {
      if (k !== name) {
        nextBook[k] = v;
      }
    }
    if (editingKey === name) {
      setEditingKey(null);
    }
    submitBook(nextBook, "remove");
  };

  const disabled = !bridgeReady || runActive || saving;

  return (
    <details className="card setup-card" open>
      <summary>Address book{perNetwork && networkName ? ` (${networkName})` : ""}</summary>
      <p className="setup-note">
        Saved contacts let you refer to people by name in your requests. Changes are saved to your
        settings address book file and take effect on the next request.
        {perNetwork && networkName
          ? ` These are your ${networkName} contacts; switch networks to see the other network's book.`
          : networkName
            ? ` ${networkName} uses the shared address book.`
            : " Connect a wallet to see the book for its network."}
      </p>

      <form className="sayit-inline-form sayit-add-token-form" onSubmit={handleAdd} aria-label="Add contact">
        <label className="sayit-inline-field" htmlFor="ab-new-name">
          <span>Contact name</span>
          <input
            id="ab-new-name"
            name="abNewName"
            type="text"
            placeholder="e.g. Alice"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            disabled={disabled}
            maxLength={100}
          />
        </label>
        <label className="sayit-inline-field" htmlFor="ab-new-address">
          <span>Wallet address</span>
          <input
            id="ab-new-address"
            name="abNewAddress"
            type="text"
            className="mono"
            placeholder="0x..."
            value={newAddr}
            onChange={(e) => setNewAddr(e.target.value)}
            disabled={disabled}
            maxLength={66}
          />
        </label>
        <button type="submit" className="btn btn-primary btn-sm sayit-inline-submit" disabled={disabled}>
          Add
        </button>
      </form>

      {entries.length === 0 ? (
        <p className="setup-note">No contacts saved yet.</p>
      ) : (
        <div className="setup-grid" style={{ marginTop: "0.75rem" }}>
          {entries.map(([name, address]) => {
            const isEditing = editingKey === name;
            return (
              <div key={name} className="setup-field">
                {isEditing ? (
                  <form
                    className="sayit-inline-form sayit-add-token-form"
                    onSubmit={(e) => handleSaveEdit(e, name)}
                    aria-label={`Edit contact ${name}`}
                  >
                    <label className="sayit-inline-field">
                      <span>Contact name</span>
                      <input
                        type="text"
                        aria-label="Edit contact name"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        disabled={disabled}
                        maxLength={100}
                      />
                    </label>
                    <label className="sayit-inline-field">
                      <span>Wallet address</span>
                      <input
                        type="text"
                        className="mono"
                        aria-label="Edit contact address"
                        value={editAddr}
                        onChange={(e) => setEditAddr(e.target.value)}
                        disabled={disabled}
                        maxLength={66}
                      />
                    </label>
                    <button type="submit" className="btn btn-primary btn-sm sayit-inline-submit" disabled={disabled}>
                      Save
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm sayit-inline-submit"
                      disabled={disabled}
                      onClick={() => setEditingKey(null)}
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "0.75rem",
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <strong>{name}</strong>
                      <div className="mono" style={{ fontSize: "0.85rem", opacity: 0.85 }}>
                        {address}
                      </div>
                    </div>
                    <div className="setup-actions" style={{ marginTop: 0 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={disabled}
                        onClick={() => startEdit(name, address)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={disabled}
                        onClick={() => handleRemove(name)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {runActive ? (
        <p className="setup-note">Address book cannot be changed while a run is active.</p>
      ) : null}

      {localNotice ? (
        <div
          className={`setup-result ${localNotice.ok ? "ok" : "err"}`}
          role={localNotice.ok ? "status" : "alert"}
          style={{ marginTop: "0.75rem" }}
        >
          {localNotice.message}
        </div>
      ) : null}
    </details>
  );
}

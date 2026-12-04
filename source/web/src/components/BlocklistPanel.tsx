import { forwardRef, useImperativeHandle, useState, type FormEvent } from "react";
import type { SettingsSectionHandle } from "../bridge";
import type { CloudSetupState } from "../types";

export interface BlocklistPanelProps {
  bridgeReady: boolean;
  runActive: boolean;
  setup: CloudSetupState | null;
}

const ETH_ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
const EMBEDDED_HEX_RE = /0x[0-9a-fA-F]+/i;
// Control chars, bidi controls and zero-width/invisible chars (same rule as the address book).
const FORBIDDEN_NAME_CHARS_RE =
  /[\u0000-\u001F\u007F-\u009F­؜​-‏‪-‮⁠-⁯﻿]/;
const MAX_NAME_LEN = 40;

const normalizeKey = (name: string) => name.trim().normalize("NFKC").toLowerCase().replace(/\s+/g, " ");

export function validateBlockEntry(
  rawName: string,
  rawAddr: string,
  existingNames: string[],
  skipName?: string
): { name: string; address: string } | { error: string } {
  const name = rawName.trim();
  const address = rawAddr.trim();
  if (!name) return { error: "Name cannot be empty." };
  if (/[\r\n\0]/.test(name) || name.length > MAX_NAME_LEN) {
    return { error: `Name must be a single line up to ${MAX_NAME_LEN} characters.` };
  }
  if (FORBIDDEN_NAME_CHARS_RE.test(name)) return { error: "Name cannot contain control, bidi, or invisible characters." };
  if (EMBEDDED_HEX_RE.test(name)) return { error: "Name cannot contain a 0x hex string." };
  const norm = normalizeKey(name);
  const skip = skipName ? normalizeKey(skipName) : undefined;
  if (existingNames.some((n) => normalizeKey(n) === norm && normalizeKey(n) !== skip)) {
    return { error: `"${name}" is already on the blocklist.` };
  }
  if (!ETH_ADDR_RE.test(address)) return { error: "Address must be a 0x wallet address with 40 hex characters." };
  return { name, address };
}

function sameList(a: Record<string, string>, b: Record<string, string>): boolean {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => b[k] === a[k]);
}

/** People a request may never name. Edits are a draft until the Save at the bottom of Settings. */
export const BlocklistPanel = forwardRef<SettingsSectionHandle, BlocklistPanelProps>(function BlocklistPanel(
  { bridgeReady, runActive, setup },
  ref
) {
  const savedList = setup?.blocklist ?? {};
  const [draftList, setDraftList] = useState<Record<string, string> | null>(null);
  const serverList = draftList ?? savedList;
  const entries = Object.entries(serverList);

  const [newName, setNewName] = useState("");
  const [newAddr, setNewAddr] = useState("");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editAddr, setEditAddr] = useState("");
  const [localNotice, setLocalNotice] = useState<{ ok: boolean; message: string } | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      collect: () => {
        if (draftList === null || sameList(draftList, savedList)) return { changes: [] };
        const added = Object.keys(draftList).filter((k) => !(k in savedList));
        const removed = Object.keys(savedList).filter((k) => !(k in draftList));
        const edited = Object.keys(draftList).filter((k) => k in savedList && savedList[k] !== draftList[k]);
        const parts = [
          added.length ? `added ${added.join(", ")}` : "",
          edited.length ? `changed ${edited.join(", ")}` : "",
          removed.length ? `removed ${removed.join(", ")}` : "",
        ].filter(Boolean);
        return {
          setup: { blocklist: draftList },
          changes: [`Blocklist: ${parts.join("; ") || "edited"}`],
          // Removing someone lets requests name them again.
          loosened: removed.length > 0,
        };
      },
      reset: () => {
        setDraftList(null);
        setEditingKey(null);
        setLocalNotice(null);
      },
    }),
    [draftList, savedList]
  );

  const submitList = (next: Record<string, string>, action: "add" | "edit" | "remove") => {
    setDraftList(next);
    setLocalNotice(null);
    if (action === "add") {
      setNewName("");
      setNewAddr("");
    } else if (action === "edit") {
      setEditingKey(null);
      setEditName("");
      setEditAddr("");
    }
  };

  const handleAdd = (event: FormEvent) => {
    event.preventDefault();
    const check = validateBlockEntry(newName, newAddr, Object.keys(serverList));
    if ("error" in check) {
      setLocalNotice({ ok: false, message: check.error });
      return;
    }
    submitList({ ...serverList, [check.name]: check.address }, "add");
  };

  const startEdit = (name: string, address: string) => {
    setEditingKey(name);
    setEditName(name);
    setEditAddr(address);
    setLocalNotice(null);
  };

  const handleSaveEdit = (event: FormEvent, originalName: string) => {
    event.preventDefault();
    const check = validateBlockEntry(editName, editAddr, Object.keys(serverList), originalName);
    if ("error" in check) {
      setLocalNotice({ ok: false, message: check.error });
      return;
    }
    const next: Record<string, string> = {};
    for (const [k, v] of entries) {
      if (k === originalName) next[check.name] = check.address;
      else next[k] = v;
    }
    submitList(next, "edit");
  };

  const handleRemove = (name: string) => {
    const next: Record<string, string> = {};
    for (const [k, v] of entries) {
      if (k !== name) next[k] = v;
    }
    if (editingKey === name) setEditingKey(null);
    submitList(next, "remove");
  };

  const disabled = !bridgeReady || runActive;
  const isPending = (name: string) => draftList !== null && savedList[name] !== draftList[name];

  return (
    <section className="card setup-card" aria-label="Blocklist">
      <p className="setup-note">
        People you never want to pay through a request. Before any request runs, Kibo checks what you typed for
        these names and addresses, and stops the request if it finds one. Add, edit or remove entries here, then
        press Save at the bottom of Settings. The blocklist applies on every network.
      </p>

      <form className="kibo-inline-form kibo-add-token-form" onSubmit={handleAdd} aria-label="Add to blocklist">
        <label className="kibo-inline-field" htmlFor="bl-new-name">
          <span>Name</span>
          <input
            id="bl-new-name"
            name="blNewName"
            type="text"
            placeholder="e.g. Mallory"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            disabled={disabled}
            maxLength={40}
          />
        </label>
        <label className="kibo-inline-field" htmlFor="bl-new-address">
          <span>Wallet address</span>
          <input
            id="bl-new-address"
            name="blNewAddress"
            type="text"
            className="mono"
            placeholder="0x..."
            value={newAddr}
            onChange={(e) => setNewAddr(e.target.value)}
            disabled={disabled}
            maxLength={66}
          />
        </label>
        <button type="submit" className="btn btn-primary btn-sm kibo-inline-submit" disabled={disabled}>
          Add
        </button>
      </form>

      {entries.length === 0 ? (
        <p className="setup-note">No one is on the blocklist yet.</p>
      ) : (
        <div className="setup-grid" style={{ marginTop: "0.75rem" }}>
          {entries.map(([name, address]) => {
            const isEditing = editingKey === name;
            return (
              <div key={name} className="setup-field">
                {isEditing ? (
                  <form
                    className="kibo-inline-form kibo-add-token-form"
                    onSubmit={(e) => handleSaveEdit(e, name)}
                    aria-label={`Edit blocklist entry ${name}`}
                  >
                    <label className="kibo-inline-field">
                      <span>Name</span>
                      <input
                        type="text"
                        aria-label="Edit blocked name"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        disabled={disabled}
                        maxLength={40}
                      />
                    </label>
                    <label className="kibo-inline-field">
                      <span>Wallet address</span>
                      <input
                        type="text"
                        className="mono"
                        aria-label="Edit blocked address"
                        value={editAddr}
                        onChange={(e) => setEditAddr(e.target.value)}
                        disabled={disabled}
                        maxLength={66}
                      />
                    </label>
                    <button type="submit" className="btn btn-primary btn-sm kibo-inline-submit" disabled={disabled}>
                      Done
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm kibo-inline-submit"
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
                      {isPending(name) ? <span className="kibo-unsaved-badge">Unsaved</span> : null}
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

      {draftList !== null && !sameList(draftList, savedList) ? (
        <p className="setup-note">Blocklist changes are not saved yet: press Save at the bottom of Settings.</p>
      ) : null}
      {runActive ? <p className="setup-note">The blocklist cannot be changed while a run is active.</p> : null}

      {localNotice ? (
        <div
          className={`setup-result ${localNotice.ok ? "ok" : "err"}`}
          role={localNotice.ok ? "status" : "alert"}
          style={{ marginTop: "0.75rem" }}
        >
          {localNotice.message}
        </div>
      ) : null}
    </section>
  );
});

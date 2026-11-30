import { useState } from "react";
import { getLineProvenanceBadges, renderTimeMarkers, stripLineProvenanceBrackets } from "../state";
import type { PreviewCardState } from "../types";

function friendlyKindLabel(kind: string): string {
  if (kind === "transaction") return "Transaction";
  if (kind === "typed_data") return "Signature request";
  return kind;
}

export interface PreviewCardsProps {
  cards: PreviewCardState[];
  totals: string[];
  isDone: boolean;
}

function PreviewCardItem({ card }: { card: PreviewCardState }) {
  const [showRaw, setShowRaw] = useState(card.summary === null);
  const summary = card.summary;
  const sourceEntries = summary ? Object.entries(summary.sources) : [];
  const anyUntrusted =
    summary !== null &&
    (summary.lines.some((l) => getLineProvenanceBadges(l).isUntrusted) ||
      sourceEntries.some(([, src]) => getLineProvenanceBadges(src).isUntrusted));

  return (
    <li className="preview-card-list-item">
      <section
        className={
          anyUntrusted
            ? "card approval-card preview-card approval-card-alert"
            : "card approval-card preview-card"
        }
        aria-label={`Preview step ${card.step}`}
      >
        <div className="preview-banner" role="note">
          Preview only. Nothing will be signed.
        </div>

        <div className="approval-header">
          <div>
            <span className="approval-kicker">Step {card.step}</span>
            <h3>
              {summary?.title
                ? `${card.step}. ${summary.title}`
                : `${card.step}. ${card.fallbackSummary || card.kind}`}
            </h3>
          </div>
          <span className="badge badge-neutral">{friendlyKindLabel(card.kind)}</span>
        </div>

        {summary ? (
          <>
            <ul className="summary-lines">
              {summary.lines.map((line, idx) => {
                const badges = getLineProvenanceBadges(line);
                const cleanLine = renderTimeMarkers(stripLineProvenanceBrackets(line), card.receivedAt);
                return (
                  <li key={`${idx}-${line}`}>
                    {cleanLine}
                    {badges.badges.map((badge) => (
                      <span
                        key={badge}
                        className={
                          badge === "UNTRUSTED" ? "badge badge-danger" : "badge badge-info"
                        }
                      >
                        {badge}
                      </span>
                    ))}
                  </li>
                );
              })}
            </ul>
            {summary.authorises ? (
              <p className="authorises-box">
                {renderTimeMarkers(summary.authorises, card.receivedAt)}
              </p>
            ) : null}
          </>
        ) : (
          <p>{card.fallbackSummary}</p>
        )}

        {card.walletPreview.length > 0 ? (
          <div className="wallet-preview-block">
            <h4>What your wallet will show</h4>
            <dl className="kv-grid">
              {card.walletPreview.map((item) => {
                const mappedName =
                  /^0x[0-9a-fA-F]{40}$/.test(item.rawValue) && card.displayNames
                    ? card.displayNames[item.rawValue.toLowerCase()]
                    : undefined;
                return (
                  <div key={item.field} className="kv-row">
                    <dt>{item.field}</dt>
                    <dd>
                      {mappedName ? <span>{mappedName} — </span> : null}
                      <code>{item.rawValue}</code>
                      {item.explanation ? (
                        <span className="muted-text"> ({item.explanation})</span>
                      ) : null}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        ) : null}

        <div className="raw-toggle-row">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowRaw((prev) => !prev)}
          >
            {showRaw ? "Hide raw request" : "Show raw request"}
          </button>
        </div>

        {showRaw ? <pre className="raw-json">{card.rawJson}</pre> : null}
      </section>
    </li>
  );
}

export function PreviewCards({ cards, totals, isDone }: PreviewCardsProps) {
  if (cards.length === 0 && !isDone) {
    return null;
  }

  return (
    <div className="preview-cards-stack" aria-label="Preview steps">
      {cards.length > 0 ? (
        <ol className="preview-cards-list">
          {cards.map((card) => (
            <PreviewCardItem key={card.id} card={card} />
          ))}
        </ol>
      ) : null}

      {isDone ? (
        <section className="card preview-totals-card" aria-label="Preview totals">
          <div className="preview-banner" role="note">
            Preview complete. Nothing was signed or sent.
          </div>
          {totals.length > 0 ? (
            <ul className="summary-lines">
              {totals.map((line, idx) => (
                <li key={`${idx}-${line}`}>{line}</li>
              ))}
            </ul>
          ) : (
            <p className="muted-text">No signing steps in this plan.</p>
          )}
        </section>
      ) : null}
    </div>
  );
}

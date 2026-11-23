import { useEffect, useReducer, useRef, useState } from "react";
import { createBridgeController, type BridgeController } from "./bridge";
import { ActivityLog } from "./components/ActivityLog";
import { ApprovalCard } from "./components/ApprovalCard";
import { ComposerPanel } from "./components/ComposerPanel";
import { HeaderBar } from "./components/HeaderBar";
import { SetupPanel } from "./components/SetupPanel";
import { PlanView } from "./components/PlanView";
import { PreviewCards } from "./components/PreviewCards";
import { QuestionCard } from "./components/QuestionCard";
import { ResultPanel } from "./components/ResultPanel";
import { RunTimeline } from "./components/RunTimeline";
import { WhatLeftPanel } from "./components/WhatLeftPanel";
import {
  createInitialState,
  explainRunError,
  formatRunWarning,
  getComposerDisabledReason,
  getNextStepHint,
  reducer,
} from "./state";

export function App() {
  const [state, dispatch] = useReducer(reducer, undefined, createInitialState);
  const [copiedStaleHash, setCopiedStaleHash] = useState<string | null>(null);
  const controllerRef = useRef<BridgeController | null>(null);

  if (controllerRef.current === null) {
    controllerRef.current = createBridgeController(dispatch);
  }

  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    return ctrl.init();
  }, []);

  const ctrl = controllerRef.current;
  const nextStep = getNextStepHint(state);
  const composerDisabledReason = getComposerDisabledReason(state);

  const handleCopyStaleHash = (hash: string) => {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(hash).then(() => {
      setCopiedStaleHash(hash);
      window.setTimeout(() => setCopiedStaleHash(null), 1800);
    });
  };

  return (
    <div className="app-shell">
      <main className="app-main">
        <HeaderBar
          tokenPresent={state.connection.tokenPresent}
          port={state.connection.port}
          bridgeStatus={state.connection.bridgeStatus}
          statusMessage={state.connection.statusMessage}
          connectors={state.wallet.connectors}
          activeConnectorId={state.wallet.activeConnectorId}
          walletName={state.wallet.walletName}
          address={state.wallet.address}
          chainId={state.wallet.chainId}
          connectError={state.wallet.connectError}
          nextStep={nextStep}
          onConnectWallet={(id) => {
            void ctrl.connectWallet(id);
          }}
          onRefreshWallets={() => ctrl.refreshWallets()}
          onReconnectBridge={() => ctrl.reconnectSocket()}
        />

        <SetupPanel
          bridgeReady={state.connection.bridgeStatus === "connected" || state.connection.bridgeStatus === "awaiting_wallet"}
          runActive={state.run.active}
          setup={state.connection.cloudSetup}
          notice={state.connection.setupNotice}
          onSave={(payload) => ctrl.sendSetup(payload)}
        />

        <ComposerPanel
          text={state.composer.text}
          pastes={state.composer.pastes}
          docs={state.composer.docs}
          reader={state.composer.reader}
          preview={state.composer.preview}
          askBeforeEvery={state.composer.askBeforeEvery}
          cloudReaderAvailable={state.connection.cloudReaderAvailable}
          rpcOptions={state.connection.rpcOptions}
          selectedRpc={state.composer.rpc}
          rpcVerify={state.composer.rpcVerify}
          walletChainId={state.wallet.chainId}
          modelOptions={state.connection.modelOptions}
          selectedModel={state.composer.model}
          selectedCloudModel={state.composer.cloudModel}
          exchangeOptions={state.connection.exchangeOptions}
          selectedExchange={state.composer.exchange}
          error={state.composer.error}
          disabledReason={composerDisabledReason}
          runActive={state.run.active}
          canStop={state.run.runId !== null}
          stopRequested={state.run.stopRequested}
          onTextChange={(text) => dispatch({ type: "SET_COMPOSER_TEXT", text })}
          onAcceptPaste={(text, start, end) =>
            dispatch({ type: "ACCEPT_PASTE", text, start, end })
          }
          onRemovePaste={(id) => dispatch({ type: "REMOVE_PASTE", id })}
          onReaderChange={(reader) => dispatch({ type: "SET_COMPOSER_READER", reader })}
          onPreviewChange={(preview) => dispatch({ type: "SET_COMPOSER_PREVIEW", preview })}
          onAskBeforeEveryChange={(askBeforeEvery) =>
            dispatch({ type: "SET_COMPOSER_ASK_BEFORE_EVERY", askBeforeEvery })
          }
          onRpcChange={(rpc) => dispatch({ type: "SET_COMPOSER_RPC", rpc })}
          onRpcVerifyChange={(rpcVerify) =>
            dispatch({ type: "SET_COMPOSER_RPC_VERIFY", rpcVerify })
          }
          onModelChange={(model) => dispatch({ type: "SET_COMPOSER_MODEL", model })}
          onCloudModelChange={(cloudModel) =>
            dispatch({ type: "SET_COMPOSER_CLOUD_MODEL", cloudModel })
          }
          onExchangeChange={(exchange) =>
            dispatch({ type: "SET_COMPOSER_EXCHANGE", exchange })
          }
          onAddDoc={(doc) => dispatch({ type: "ADD_DOC", doc })}
          onRemoveDoc={(id) => dispatch({ type: "REMOVE_DOC", id })}
          onError={(error) => dispatch({ type: "SET_COMPOSER_ERROR", error })}
          onRun={(wireText, attachments, reader, preview, rpc, model, cloudModel, rpcVerify, askBeforeEvery, exchange) =>
            ctrl.sendPrompt(wireText, attachments, reader, preview, rpc, model, cloudModel, rpcVerify, askBeforeEvery, exchange)
          }
          onStop={() => ctrl.sendStop()}
        />

        {state.staleTxNotices.length > 0 ? (
          <section
            className="card notice-card stale-tx-notices"
            role="status"
            aria-live="polite"
            aria-label="Late wallet transactions"
          >
            {state.staleTxNotices.map((hash) => (
              <div key={hash} className="stale-tx-notice-item">
                <div className="section-header">
                  <span className="badge badge-warn">Notice</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => dispatch({ type: "DISMISS_STALE_TX_NOTICE", hash })}
                  >
                    Dismiss
                  </button>
                </div>
                <p className="stale-tx-notice-text">
                  A transaction you approved in the wallet after this run had ended was still sent:{" "}
                  <code className="tx-hash">{hash}</code>. It is not part of any current run.
                </p>
                <div className="tx-hash-row">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => handleCopyStaleHash(hash)}
                  >
                    {copiedStaleHash === hash ? "Copied" : "Copy hash"}
                  </button>
                </div>
              </div>
            ))}
          </section>
        ) : null}

        {state.notice ? (
          <section className="card notice-card" role="alert" aria-live="polite">
            <div className="section-header">
              <h2>Notice</h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => dispatch({ type: "DISMISS_NOTICE" })}
              >
                Dismiss
              </button>
            </div>
            <p className="error-plain">
              {explainRunError(state.notice.module, state.notice.code, state.notice.message)}
            </p>
            <p className="muted-text">
              <code>{state.notice.module}.{state.notice.code}</code>
              {state.notice.message ? `: ${state.notice.message}` : ""}
            </p>
          </section>
        ) : null}

        {state.run.warnings.length > 0 ? (
          <section
            className="card warning-notice-card"
            role="status"
            aria-live="polite"
            aria-label="Run warnings"
          >
            <ul className="warning-notice-list">
              {state.run.warnings.map((code) => (
                <li key={code} className="warning-notice-item">
                  <span className="badge badge-warn">Warning</span>
                  <span className="warning-notice-text">
                    {formatRunWarning(code)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {state.pending.request ? (
          <ApprovalCard
            key={state.pending.request.id}
            request={state.pending.request}
            onApprove={() => ctrl.decideRequest("approved")}
            onDeny={() => ctrl.decideRequest("denied")}
          />
        ) : null}

        <PreviewCards
          cards={state.run.previewCards}
          totals={state.run.previewTotals}
          isDone={state.run.phase === "done" && state.run.preview}
        />

        {state.pending.question ? (
          <QuestionCard
            question={state.pending.question}
            onAnswer={(id, value, text) => ctrl.answerQuestion(id, value, text)}
          />
        ) : null}

        <RunTimeline
          runId={state.run.runId}
          phase={state.run.phase}
          lastActivePhase={state.run.lastActivePhase}
          manifest={state.run.manifest}
          plannerModel={state.run.plannerModel}
          complexity={state.run.complexity}
          waitingForAnswer={Boolean(
            state.pending.question && state.pending.question.input === "text"
          )}
          requestText={state.run.requestText}
          clarifications={state.run.clarifications}
          onStartOver={() => ctrl.resetRun()}
        />

        <PlanView
          plannedNodes={state.run.plannedNodes}
          nodeStatuses={state.run.nodeStatuses}
        />

        <ResultPanel
          phase={state.run.phase}
          doneRows={state.run.doneRows}
          error={state.run.error}
          onStartOver={() => ctrl.resetRun()}
        />

        <WhatLeftPanel
          phase={state.run.phase}
          egress={state.run.egress}
          runRecord={state.run.runRecord}
        />

        <ActivityLog logs={state.logs} />
      </main>
    </div>
  );
}

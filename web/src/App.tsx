import { useEffect, useReducer, useRef } from "react";
import { createBridgeController, type BridgeController } from "./bridge";
import { ActivityLog } from "./components/ActivityLog";
import { ApprovalCard } from "./components/ApprovalCard";
import { ComposerPanel } from "./components/ComposerPanel";
import { HeaderBar } from "./components/HeaderBar";
import { PlanView } from "./components/PlanView";
import { QuestionCard } from "./components/QuestionCard";
import { ResultPanel } from "./components/ResultPanel";
import { RunTimeline } from "./components/RunTimeline";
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

        <ComposerPanel
          text={state.composer.text}
          docs={state.composer.docs}
          reader={state.composer.reader}
          cloudReaderAvailable={state.connection.cloudReaderAvailable}
          error={state.composer.error}
          disabledReason={composerDisabledReason}
          runActive={state.run.active}
          canStop={state.run.runId !== null}
          stopRequested={state.run.stopRequested}
          onTextChange={(text) => dispatch({ type: "SET_COMPOSER_TEXT", text })}
          onReaderChange={(reader) => dispatch({ type: "SET_COMPOSER_READER", reader })}
          onAddDoc={(doc) => dispatch({ type: "ADD_DOC", doc })}
          onRemoveDoc={(id) => dispatch({ type: "REMOVE_DOC", id })}
          onError={(error) => dispatch({ type: "SET_COMPOSER_ERROR", error })}
          onRun={(wireText, attachments, reader) =>
            ctrl.sendPrompt(wireText, attachments, reader)
          }
          onStop={() => ctrl.sendStop()}
        />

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
              {explainRunError(state.notice.module, state.notice.code)}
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

        {state.pending.question ? (
          <QuestionCard
            question={state.pending.question}
            onAnswer={(id, value) => ctrl.answerQuestion(id, value)}
          />
        ) : null}

        <RunTimeline
          runId={state.run.runId}
          phase={state.run.phase}
          lastActivePhase={state.run.lastActivePhase}
          manifest={state.run.manifest}
          plannerModel={state.run.plannerModel}
          complexity={state.run.complexity}
        />

        <PlanView
          plannedNodes={state.run.plannedNodes}
          nodeStatuses={state.run.nodeStatuses}
        />

        <ResultPanel
          phase={state.run.phase}
          doneRows={state.run.doneRows}
          error={state.run.error}
          onStartOver={() => dispatch({ type: "RESET_RUN" })}
        />

        <ActivityLog logs={state.logs} />
      </main>
    </div>
  );
}

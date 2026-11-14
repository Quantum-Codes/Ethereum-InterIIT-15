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
          pastes={state.composer.pastes}
          docs={state.composer.docs}
          nextPasteNum={state.composer.nextPasteNum}
          error={state.composer.error}
          disabledReason={composerDisabledReason}
          runActive={state.run.active}
          canStop={state.run.runId !== null}
          stopRequested={state.run.stopRequested}
          onTextChange={(text) => dispatch({ type: "SET_COMPOSER_TEXT", text })}
          onInsertPaste={(nextText, paste) =>
            dispatch({ type: "INSERT_PASTE", nextText, paste })
          }
          onRemovePaste={(num) => dispatch({ type: "REMOVE_PASTE", num })}
          onAddDoc={(doc) => dispatch({ type: "ADD_DOC", doc })}
          onRemoveDoc={(id) => dispatch({ type: "REMOVE_DOC", id })}
          onError={(error) => dispatch({ type: "SET_COMPOSER_ERROR", error })}
          onRun={(wireText, attachments) => ctrl.sendPrompt(wireText, attachments)}
          onStop={() => ctrl.sendStop()}
        />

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

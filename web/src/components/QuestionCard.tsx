import { renderTimeMarkers } from "../state";
import type { QuestionState } from "../types";

export interface QuestionCardProps {
  question: QuestionState;
  onAnswer: (id: string, value: string) => void;
}

export function QuestionCard({ question, onAnswer }: QuestionCardProps) {
  return (
    <section
      id="question"
      className="card question-card"
      aria-labelledby="question-heading"
      aria-live="polite"
    >
      <h2 id="question-heading">Question</h2>
      <p id="question-text" className="question-text">
        {renderTimeMarkers(question.text, question.receivedAt)}
      </p>
      <div id="question-options" className="question-options">
        {question.options.map((opt) => (
          <button
            key={opt}
            type="button"
            className="btn btn-secondary"
            onClick={() => onAnswer(question.id, opt)}
          >
            {opt}
          </button>
        ))}
      </div>
    </section>
  );
}

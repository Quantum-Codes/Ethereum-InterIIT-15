import { renderTimeMarkers } from "../state";
import type { QuestionState } from "../types";

export interface QuestionCardProps {
  question: QuestionState;
  onAnswer: (id: string, value: string) => void;
}

const CLOUD_PROMPT_PREFIX = "Use the cloud model for this request?\n\n";

export function QuestionCard({ question, onAnswer }: QuestionCardProps) {
  const isCloudPrompt = question.text.startsWith(CLOUD_PROMPT_PREFIX);
  const heading = isCloudPrompt
    ? "Use the cloud model for this request?"
    : "Question";
  const body = isCloudPrompt
    ? question.text.slice(CLOUD_PROMPT_PREFIX.length)
    : question.text;

  return (
    <section
      id="question"
      className="card question-card"
      aria-labelledby="question-heading"
      aria-live="polite"
    >
      <h2 id="question-heading">{heading}</h2>
      <p id="question-text" className="question-text">
        {renderTimeMarkers(body, question.receivedAt)}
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

import { RUBRIC, getRubricLabel, getRubricLevel } from '../../data/production';

export default function TaskFeedback({ feedback, course }) {
  const es = course === 'es';
  return <div className="task-feedback">
    <h3>{es ? 'Feedback de la profe' : 'Feedback da teacher'}</h3>
    <div className="task-feedback-rubric">{RUBRIC.filter(r => feedback[r.key] >= 1 && feedback[r.key] <= 3).map(r => <div key={r.key}>
      <span>{getRubricLabel(r, course)}</span><strong aria-label={`${feedback[r.key]} / 3`}>{'★'.repeat(feedback[r.key])}{'☆'.repeat(3 - feedback[r.key])}</strong><small>{getRubricLevel(feedback[r.key], course)}</small>
    </div>)}</div>
    {feedback.comment && <p>{feedback.comment}</p>}
  </div>;
}

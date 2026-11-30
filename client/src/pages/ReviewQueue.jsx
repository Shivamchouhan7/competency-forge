import { useEffect, useState } from 'react';
import api, { getErrorMessage } from '../api';
import PageHeading from '../components/PageHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/PageState';

const statuses = ['draft', 'flagged', 'approved', 'rejected'];

function QuestionCard({ question, onUpdated }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [stem, setStem] = useState(question.stem);
  const [options, setOptions] = useState(question.options.join('\n'));
  const [correctIndex, setCorrectIndex] = useState(question.correctIndex);
  const [explanation, setExplanation] = useState(question.explanation || '');

  useEffect(() => {
    setStem(question.stem);
    setOptions(question.options.join('\n'));
    setCorrectIndex(question.correctIndex);
    setExplanation(question.explanation || '');
  }, [question.stem, question.options, question.correctIndex, question.explanation]);

  async function updateQuestion(patch) {
    setSaving(true);
    setError('');
    try {
      await api.patch(`/questions/${question._id || question.id}`, patch);
      setEditing(false);
      onUpdated();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit(event) {
    event.preventDefault();
    const optionList = options.split('\n').map((option) => option.trim());
    if (optionList.length !== 4 || optionList.some((option) => !option)) {
      setError('Enter exactly four non-empty options, one per line.');
      return;
    }
    if (new Set(optionList.map((option) => option.toLocaleLowerCase())).size !== 4) {
      setError('Each option must be distinct.');
      return;
    }
    await updateQuestion({
      stem,
      options: optionList,
      correctIndex: Number(correctIndex),
      explanation
    });
  }

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">{question.topicName || 'Topic unavailable'}</span>
          <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">Difficulty {question.difficulty}</span>
        </div>
        <span className="text-xs font-bold uppercase tracking-wide text-slate-400">{question.status}</span>
      </div>

      {editing ? (
        <form onSubmit={saveEdit} className="mt-5 space-y-3 rounded-xl border border-slate-200 p-4">
          <label className="block text-xs font-bold text-slate-600">
            Question stem
            <textarea value={stem} onChange={(event) => setStem(event.target.value)} rows="2" className="form-field mt-1" />
          </label>
          <label className="block text-xs font-bold text-slate-600">
            Four options, one per line
            <textarea value={options} onChange={(event) => setOptions(event.target.value)} rows="4" className="form-field mt-1" />
          </label>
          <label className="block text-xs font-bold text-slate-600">
            Correct option
            <select value={correctIndex} onChange={(event) => setCorrectIndex(event.target.value)} className="form-field mt-1">
              {[0, 1, 2, 3].map((value) => <option key={value} value={value}>{String.fromCharCode(65 + value)}</option>)}
            </select>
          </label>
          <label className="block text-xs font-bold text-slate-600">
            Explanation
            <textarea value={explanation} onChange={(event) => setExplanation(event.target.value)} rows="3" className="form-field mt-1" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button disabled={saving} className="rounded-lg bg-brand px-4 py-2 text-xs font-bold text-white">
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            <button type="button" disabled={saving} onClick={() => setEditing(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <h2 className="mt-4 text-base font-extrabold leading-6">{question.stem}</h2>
          <ol className="mt-4 space-y-2">
            {question.options?.map((option, index) => (
              <li
                key={`${index}-${option}`}
                className={`rounded-lg px-3 py-2 text-sm ${
                  index === question.correctIndex
                    ? 'border border-emerald-300 bg-emerald-50 font-semibold text-emerald-900'
                    : 'bg-slate-50 text-slate-600'
                }`}
              >
                <span className="mr-2 font-bold">{String.fromCharCode(65 + index)}.</span>{option}
                {index === question.correctIndex && <span className="ml-2 text-xs font-extrabold">Correct</span>}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            <span className="font-bold text-slate-800">Explanation: </span>
            {question.explanation || 'No explanation provided.'}
          </p>
        </>
      )}

      <details className="mt-4 rounded-xl bg-slate-50 p-4">
        <summary className="cursor-pointer text-xs font-extrabold text-brand">
          Source chunk{question.chunkHeading ? `: ${question.chunkHeading}` : ''}
        </summary>
        <p className="mt-3 whitespace-pre-wrap text-xs leading-5 text-slate-600">
          {question.chunkText || 'Source text is unavailable.'}
        </p>
      </details>

      {error && <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {!editing && (
        <div className="mt-5 flex flex-wrap gap-2">
          {question.status !== 'approved' && (
            <button disabled={saving} onClick={() => updateQuestion({ status: 'approved' })} className="rounded-lg bg-brand px-3 py-2 text-xs font-bold text-white">
              {saving ? 'Saving…' : 'Approve'}
            </button>
          )}
          {question.status !== 'rejected' && (
            <button disabled={saving} onClick={() => updateQuestion({ status: 'rejected' })} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50">
              {saving ? 'Saving…' : 'Reject'}
            </button>
          )}
          <button disabled={saving} onClick={() => setEditing(true)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">
            Edit
          </button>
        </div>
      )}
    </article>
  );
}

export default function ReviewQueue() {
  const [status, setStatus] = useState('draft');
  const [questions, setQuestions] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.get('/questions', { params: { status } })
      .then(({ data }) => { if (active) setQuestions(data); })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [status, reload]);

  return (
    <div className="page-enter">
      <PageHeading eyebrow="Admin workspace" title="Question review" description="Review generated questions and approve only those ready for learners." />
      <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Question status">
        {statuses.map((item) => (
          <button
            key={item}
            role="tab"
            aria-selected={status === item}
            onClick={() => setStatus(item)}
            className={`rounded-full px-4 py-2 text-xs font-extrabold capitalize ${status === item ? 'bg-ink text-white' : 'bg-white text-slate-500 ring-1 ring-slate-200 hover:text-ink'}`}
          >
            {item}
          </button>
        ))}
      </div>
      {loading ? <LoadingState label={`Loading ${status} questions…`} /> : error ? (
        <ErrorState message={error} onRetry={() => setReload((value) => value + 1)} />
      ) : questions?.length ? (
        <div className="grid gap-4 xl:grid-cols-2">
          {questions.map((question) => (
            <QuestionCard key={question._id || question.id} question={question} onUpdated={() => setReload((value) => value + 1)} />
          ))}
        </div>
      ) : <EmptyState title={`No ${status} questions`} message="Questions generated from learning materials will appear in this queue." />}
    </div>
  );
}

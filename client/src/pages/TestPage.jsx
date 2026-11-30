import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api, { getErrorMessage } from '../api';
import PageHeading from '../components/PageHeading';
import { ErrorState, LoadingState } from '../components/PageState';

function formatTime(milliseconds) {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

export default function TestPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const phase = searchParams.get('phase') === 'retest' ? 'retest' : 'diagnostic';
  const [test, setTest] = useState(null);
  const [index, setIndex] = useState(0);
  const [chosenIndex, setChosenIndex] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [hasStarted, setHasStarted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [error, setError] = useState('');
  const [startFailure, setStartFailure] = useState(null);
  const questionStartedAt = useRef(null);

  const startTest = useCallback(async () => {
    setHasStarted(true);
    setLoading(true);
    setError('');
    setStartFailure(null);
    setTest(null);
    setIndex(0);
    setChosenIndex(null);
    setFeedback(null);
    try {
      const { data } = await api.post('/tests/start', { phase });
      setTest(data);
    } catch (requestError) {
      setStartFailure({
        message: getErrorMessage(requestError),
        status: requestError.response?.status
      });
    } finally {
      setLoading(false);
    }
  }, [phase]);

  useEffect(() => {
    if (!test?.questions?.[index]) return undefined;
    questionStartedAt.current = Date.now();
    setElapsedMs(0);
  }, [test, index]);

  useEffect(() => {
    if (!test?.questions?.[index] || submitting || feedback) return undefined;
    const updateElapsed = () => {
      setElapsedMs(Date.now() - questionStartedAt.current);
    };
    const timer = window.setInterval(updateElapsed, 250);
    document.addEventListener('visibilitychange', updateElapsed);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', updateElapsed);
    };
  }, [test, index, submitting, feedback]);

  async function submitAnswer() {
    if (chosenIndex === null || !test || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const question = test.questions[index];
      const timeMs = Math.max(0, Date.now() - questionStartedAt.current);
      setElapsedMs(timeMs);
      const { data } = await api.post('/tests/answer', {
        testId: test.testId,
        questionId: question.id,
        chosenIndex,
        timeMs
      });
      setFeedback(data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function continueTest() {
    if (!test || finishing) return;
    if (index + 1 < test.questions.length) {
      setIndex((value) => value + 1);
      setChosenIndex(null);
      setFeedback(null);
      setError('');
      return;
    }

    setFinishing(true);
    setError('');
    try {
      const { data } = await api.post('/tests/finish', { testId: test.testId });
      navigate('/results', { state: { summary: data.summary, phase } });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setFinishing(false);
    }
  }

  if (loading) {
    return <LoadingState label={phase === 'retest' ? 'Building your adaptive retest…' : 'Preparing your diagnostic…'} />;
  }
  if (startFailure) {
    if (phase === 'retest' && startFailure.status === 400) {
      return (
        <section className="mx-auto max-w-3xl rounded-2xl border border-amber-200 bg-amber-50 p-6">
          <h1 className="text-xl font-extrabold text-ink">Retest unavailable</h1>
          <p role="alert" className="mt-2 text-sm leading-6 text-amber-900">{startFailure.message}</p>
          <Link to="/results" className="mt-5 inline-flex rounded-xl bg-brand px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800">
            Go to Results
          </Link>
        </section>
      );
    }
    return <ErrorState message={startFailure.message} onRetry={startTest} />;
  }
  if (!hasStarted) {
    const isRetest = phase === 'retest';
    return (
      <div className="page-enter mx-auto max-w-3xl">
        <PageHeading
          eyebrow={isRetest ? 'Adaptive retest' : 'Diagnostic assessment'}
          title={isRetest ? 'Ready for a retest?' : 'Ready to start your test?'}
          description={
            isRetest
              ? 'Review what you have learned with a test tailored to your progress.'
              : 'This diagnostic helps identify your current strengths and learning priorities.'
          }
        />
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-soft sm:p-9">
          <p className="text-sm leading-7 text-slate-600">
            You’ll answer a series of questions and see feedback after each answer. Your progress is saved as you go.
          </p>
          <button
            type="button"
            onClick={startTest}
            className="mt-6 rounded-xl bg-brand px-6 py-3.5 text-sm font-extrabold text-white transition hover:bg-emerald-800"
          >
            {isRetest ? 'Start retest' : 'Start diagnostic test'}
          </button>
        </section>
      </div>
    );
  }
  if (!test?.questions?.length) {
    return <ErrorState message="No questions are available for this test." onRetry={startTest} />;
  }

  const question = test.questions[index];
  const progress = ((index + 1) / test.questions.length) * 100;
  const busy = submitting || finishing;

  return (
    <div className="page-enter mx-auto max-w-4xl">
      <PageHeading
        eyebrow={phase === 'retest' ? 'Adaptive retest' : 'Diagnostic assessment'}
        title={phase === 'retest' ? 'Build on your progress' : 'Let’s find your baseline'}
        description="Take your time. You’ll see feedback after submitting each answer."
        action={
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-white px-3 py-2 text-xs font-bold text-slate-500 shadow-sm">
              {index + 1} of {test.questions.length}
            </span>
            <span role="timer" aria-label="Time on this question" className="rounded-full bg-slate-900 px-3 py-2 text-xs font-bold tabular-nums text-white">
              {formatTime(elapsedMs)}
            </span>
          </div>
        }
      />

      <div
        className="mb-5 h-2 overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={test.questions.length}
        aria-valuenow={index + 1}
        aria-label="Test progress"
      >
        <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${progress}%` }} />
      </div>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft sm:p-9">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-brand">{question.topicName}</span>
        </div>
        <h2 className="mt-6 text-xl font-extrabold leading-8 text-ink sm:text-2xl">{question.stem}</h2>

        <div className="mt-7 space-y-3">
          {question.options.map((option, optionIndex) => {
            const isSelected = chosenIndex === optionIndex;
            const isCorrect = feedback && feedback.correctIndex === optionIndex;
            const isWrongSelection = feedback && isSelected && !feedback.correct;
            return (
              <button
                key={`${optionIndex}-${option}`}
                disabled={Boolean(feedback) || busy}
                onClick={() => setChosenIndex(optionIndex)}
                className={`flex w-full items-start gap-4 rounded-xl border p-4 text-left text-sm transition sm:p-5 ${
                  isCorrect
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                    : isWrongSelection
                      ? 'border-rose-300 bg-rose-50 text-rose-900'
                      : isSelected
                        ? 'border-brand bg-emerald-50/60 text-ink ring-2 ring-emerald-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-current/20 text-xs font-black">
                  {String.fromCharCode(65 + optionIndex)}
                </span>
                <span className="pt-1 font-medium leading-6">{option}</span>
              </button>
            );
          })}
        </div>

        {feedback && (
          <div className={`mt-6 rounded-xl p-4 ${feedback.correct ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`} role="status">
            <p className="font-extrabold">{feedback.correct ? 'Correct answer' : 'Wrong answer'}</p>
            <p className="mt-1 text-sm leading-6">{feedback.explanation}</p>
          </div>
        )}
        {error && <div role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="mt-7 flex flex-col-reverse justify-between gap-3 sm:flex-row">
          <button
            disabled={busy}
            onClick={() => navigate(-1)}
            className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-600 hover:bg-slate-50"
          >
            Exit test
          </button>
          {!feedback ? (
            <button
              onClick={submitAnswer}
              disabled={chosenIndex === null || busy}
              className="rounded-xl bg-brand px-5 py-3 text-sm font-extrabold text-white hover:bg-emerald-800"
            >
              {submitting ? 'Submitting…' : 'Submit'}
            </button>
          ) : (
            <button
              onClick={continueTest}
              disabled={busy}
              className="rounded-xl bg-brand px-5 py-3 text-sm font-extrabold text-white hover:bg-emerald-800"
            >
              {finishing ? 'Finishing…' : 'Next'}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

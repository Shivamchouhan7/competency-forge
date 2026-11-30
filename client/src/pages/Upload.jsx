import { useState } from 'react';
import api, { getErrorMessage } from '../api';
import PageHeading from '../components/PageHeading';

export default function Upload() {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState('');
  const [material, setMaterial] = useState(null);
  const [generatingQuestions, setGeneratingQuestions] = useState(false);
  const [generationError, setGenerationError] = useState('');
  const [generationResult, setGenerationResult] = useState(null);

  async function uploadFile(replace = false) {
    if (!file) {
      setError('Choose a PDF file to upload.');
      return;
    }
    if (file.type !== 'application/pdf') {
      setError('Only PDF files are accepted.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('The PDF must be 15 MB or smaller.');
      return;
    }

    const body = new FormData();
    body.append('file', file);
    setUploading(true);
    setError('');
    setConflict('');
    setMaterial(null);
    setGenerationError('');
    setGenerationResult(null);
    try {
      const { data } = await api.post(`/materials${replace ? '?replace=true' : ''}`, body);
      setMaterial(data);
    } catch (requestError) {
      if (requestError.response?.status === 409) {
        setConflict(getErrorMessage(requestError));
      } else {
        setError(getErrorMessage(requestError));
      }
    } finally {
      setUploading(false);
    }
  }

  async function generateQuestions() {
    if (!material?.materialId) return;

    setGeneratingQuestions(true);
    setGenerationError('');
    setGenerationResult(null);
    try {
      const { data } = await api.post(`/materials/${material.materialId}/generate`);
      setGenerationResult(data);
    } catch (requestError) {
      const responseData = requestError.response?.data;
      if (typeof responseData?.chunksCompleted === 'number') {
        setGenerationResult(responseData);
      }
      setGenerationError(getErrorMessage(requestError));
    } finally {
      setGeneratingQuestions(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    uploadFile();
  }

  return (
    <div className="page-enter">
      <PageHeading eyebrow="Admin workspace" title="Upload learning material" description="Add a text-based PDF to create topic-tagged chunks for the review queue." />
      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-7">
          <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-xl text-brand">↑</div>
          <h2 className="text-lg font-extrabold">Upload a PDF</h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">The server extracts the text and creates topic-tagged chunks. Maximum file size: 15 MB.</p>
          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <label className="block rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-7 text-center transition hover:border-brand">
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                disabled={uploading || generatingQuestions}
                onChange={(event) => {
                  setFile(event.target.files?.[0] || null);
                  setError('');
                  setConflict('');
                  setMaterial(null);
                  setGenerationError('');
                  setGenerationResult(null);
                }}
              />
              <span className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-white text-lg shadow-sm">PDF</span>
              <span className="mt-3 block text-sm font-bold text-ink">{file?.name || 'Choose a PDF from your device'}</span>
              <span className="mt-1 block text-xs text-slate-500">{file ? `${(file.size / (1024 * 1024)).toFixed(2)} MB` : 'PDF files only · up to 15 MB'}</span>
            </label>
            {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
            {conflict && (
              <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p>{conflict}</p>
                <button
                  type="button"
                  disabled={uploading || generatingQuestions}
                  onClick={() => uploadFile(true)}
                  className="mt-3 rounded-lg bg-amber-800 px-4 py-2 text-xs font-extrabold text-white hover:bg-amber-900"
                >
                  {uploading ? 'Replacing…' : 'Replace existing'}
                </button>
              </div>
            )}
            <button disabled={uploading || generatingQuestions} className="w-full rounded-xl bg-brand px-4 py-3.5 text-sm font-extrabold text-white hover:bg-emerald-800">
              {uploading ? 'Uploading and processing…' : 'Upload and process PDF'}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-7">
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-brand">Processing report</p>
          {material ? (
            <>
              <div className="mt-4 flex items-end justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold">{file?.name || 'Material ready'}</h2>
                  <p className="mt-1 text-sm text-slate-500">{material.chunkCount} topic-tagged chunks created</p>
                </div>
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">Ready</span>
              </div>
              <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr><th className="px-4 py-3">Topic</th><th className="px-4 py-3 text-right">Chunks</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {Object.entries(material.chunksPerTopic || {}).map(([topic, count]) => (
                      <tr key={topic}>
                        <td className="px-4 py-3 font-semibold">{topic}</td>
                        <td className="px-4 py-3 text-right font-bold">{count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm leading-6 text-slate-600">
                  Uses LLM quota and processes up to 3 eligible chunks from this PDF per click.
                  Generated questions are saved as drafts or flagged for review; learners cannot
                  see them until they are approved.
                </p>
                <button
                  type="button"
                  disabled={generatingQuestions || uploading || material.chunkCount === 0}
                  onClick={generateQuestions}
                  className="mt-3 rounded-lg bg-brand px-4 py-2.5 text-sm font-extrabold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {generatingQuestions ? 'Generating questions…' : 'Generate questions'}
                </button>
                {generationError && (
                  <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
                    {generationError}
                  </p>
                )}
                {generationResult && (
                  <div role="status" className="mt-3 rounded-lg bg-white px-3 py-2 text-sm text-slate-700">
                    {generationResult.message || `Processed ${generationResult.chunksCompleted} chunk(s).`}
                    <p className="mt-1 text-slate-600">
                      Generated: {generationResult.generated || 0} · Drafts: {generationResult.drafts || 0} · Flagged: {generationResult.flagged || 0}
                    </p>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="mt-6 rounded-xl bg-slate-50 p-5 text-sm leading-6 text-slate-500">
              Your chunk counts will appear here after upload.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

import { useState } from 'react';
import api, { getErrorMessage } from '../api';
import PageHeading from '../components/PageHeading';

export default function Upload() {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [material, setMaterial] = useState(null);
  const [generation, setGeneration] = useState(null);

  async function uploadFile(event) {
    event.preventDefault();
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
    setMaterial(null);
    setGeneration(null);
    try {
      const suffix = replaceExisting ? '?replace=true' : '';
      const { data } = await api.post(`/materials${suffix}`, body);
      setMaterial(data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setUploading(false);
    }
  }

  async function generateQuestions() {
    setGenerating(true);
    setError('');
    try {
      const { data } = await api.post(`/materials/${material.materialId}/generate`);
      setGeneration(data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="page-enter">
      <PageHeading eyebrow="Admin workspace" title="Upload learning material" description="Add a text-based PDF to create topic-tagged chunks for the review queue." />
      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-7">
          <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-xl text-brand">↑</div>
          <h2 className="text-lg font-extrabold">Upload a PDF</h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">The server extracts the text, identifies chapters and creates topic chunks. Maximum file size: 15 MB.</p>
          <form onSubmit={uploadFile} className="mt-6 space-y-5">
            <label className="block rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-7 text-center transition hover:border-brand">
              <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(event) => { setFile(event.target.files?.[0] || null); setError(''); }} />
              <span className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-white text-lg shadow-sm">PDF</span>
              <span className="mt-3 block text-sm font-bold text-ink">{file?.name || 'Choose a PDF from your device'}</span>
              <span className="mt-1 block text-xs text-slate-500">{file ? `${(file.size / (1024 * 1024)).toFixed(2)} MB` : 'PDF files only · up to 15 MB'}</span>
            </label>
            <label className="flex items-start gap-3 text-sm text-slate-600">
              <input type="checkbox" checked={replaceExisting} onChange={(event) => setReplaceExisting(event.target.checked)} className="mt-1 accent-brand" />
              <span>Replace an existing ready material with the same filename.</span>
            </label>
            {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
            <button disabled={uploading} className="w-full rounded-xl bg-brand px-4 py-3.5 text-sm font-extrabold text-white hover:bg-emerald-800">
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
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Topic</th><th className="px-4 py-3 text-right">Chunks</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {Object.entries(material.chunksPerTopic || {}).map(([topic, count]) => (
                      <tr key={topic}><td className="px-4 py-3 font-semibold">{topic}</td><td className="px-4 py-3 text-right font-bold">{count}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button onClick={generateQuestions} disabled={generating} className="mt-5 w-full rounded-xl border border-brand px-4 py-3 text-sm font-extrabold text-brand hover:bg-emerald-50">
                {generating ? 'Generating questions…' : 'Generate questions'}
              </button>
              {generation && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">Generated {generation.generated} questions · Skipped {generation.skipped}</p>}
            </>
          ) : (
            <div className="mt-6 rounded-xl bg-slate-50 p-5 text-sm leading-6 text-slate-500">
              Your chunk counts and generation progress will appear here after upload.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

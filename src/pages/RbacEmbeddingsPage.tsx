import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Lock,
  Sparkles,
  Upload,
  Search,
  CheckCircle2,
  XCircle,
  Database,
} from 'lucide-react';
import { usePractice } from '../context/PracticeContext';

const RBAC_API_BASE = 'http://127.0.0.1:8000';

interface AppRecord {
  id: string;
  title: string;
  min_role: string;
  risk_level: string;
  summary: string;
}

interface PredictionMatch {
  document_id: number;
  similarity: number;
  metadata: Record<string, unknown>;
  text_preview: string;
}

interface PredictionResult {
  role: string;
  query: string;
  total_vectors_searched: number;
  matches: PredictionMatch[];
  insight: {
    prediction: string;
    risk_signal: string;
    confidence: number;
  };
}

interface StoredVectorItem {
  id: string;
  document_id: number;
  metadata: Record<string, unknown>;
  text_preview: string;
  vector_preview: string;
}

export const RbacEmbeddingsPage: React.FC = () => {
  const { rbacRole: ctxRole, rbacToken: ctxToken } = usePractice();
  const [token, setToken] = useState<string | null>(ctxToken);
  const [activeRole, setActiveRole] = useState<string | null>(ctxRole);
  const [activeUsername, setActiveUsername] = useState<string | null>(ctxRole);
  const [authStatus, setAuthStatus] = useState<string>(
    ctxToken
      ? `Synced active FinSight session (role: ${ctxRole}) via ${RBAC_API_BASE}`
      : 'Not logged in to RBAC service'
  );

  useEffect(() => {
    if (ctxToken && ctxRole) {
      setToken(ctxToken);
      setActiveRole(ctxRole);
      setActiveUsername(ctxRole);
      setAuthStatus(`Synced active FinSight session (role: ${ctxRole}) via ${RBAC_API_BASE}`);
      void fetchFinSightRecords(ctxToken);
      void fetchStoredVectors(ctxToken);
    }
  }, [ctxToken, ctxRole]);

  const fetchStoredVectors = async (overrideToken?: string | null) => {
    const activeToken = overrideToken !== undefined ? overrideToken : token;
    if (!activeToken) {
      setStoredVectors([]);
      return;
    }
    try {
      const res = await fetch(`${RBAC_API_BASE}/embeddings?limit=15`, {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setStoredVectors(data.items || []);
      } else {
        setStoredVectors([]);
      }
    } catch {
      setStoredVectors([]);
    }
  };

  const [records, setRecords] = useState<AppRecord[]>([]);
  const [recordsStatus, setRecordsStatus] = useState<string>('Click a role above to load FinSight records via FastAPI RBAC.');
  const [recordsError, setRecordsError] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [ingestResult, setIngestResult] = useState<string>('');

  const [query, setQuery] = useState<string>('GST compliance mismatch audit risk');
  const [prediction, setPrediction] = useState<PredictionResult | null>(null);
  const [predictionError, setPredictionError] = useState<string | null>(null);
  const [storedVectors, setStoredVectors] = useState<StoredVectorItem[]>([]);

  const loginRole = async (username: string, password: string) => {
    setRecordsError(null);
    setPredictionError(null);
    try {
      const body = new URLSearchParams({ username, password });
      const res = await fetch(`${RBAC_API_BASE}/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthStatus(`Login failed (HTTP ${res.status}): ${data.detail}`);
        return;
      }
      setToken(data.access_token);
      setActiveRole(data.role);
      setActiveUsername(username);
      setAuthStatus(`Authenticated via ${RBAC_API_BASE}/token as ${username} (role: ${data.role})`);
      await fetchFinSightRecords(data.access_token);
      await fetchStoredVectors(data.access_token);
    } catch (err) {
      setAuthStatus(`Cannot reach RBAC API at ${RBAC_API_BASE}: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const logoutRole = () => {
    setToken(null);
    setActiveRole(null);
    setActiveUsername(null);
    setRecords([]);
    setPrediction(null);
    setAuthStatus('Logged out (unauthenticated — protected requests return HTTP 401)');
    setRecordsStatus('Unauthenticated');
    setRecordsError('HTTP 401 Not authenticated — sign in with a valid JWT role.');
  };

  const fetchFinSightRecords = async (overrideToken?: string | null) => {
    const activeToken = overrideToken !== undefined ? overrideToken : token;
    setRecordsError(null);
    try {
      const headers: Record<string, string> = activeToken
        ? { Authorization: `Bearer ${activeToken}` }
        : {};
      const res = await fetch(`${RBAC_API_BASE}/apps/records?app_name=finsight`, { headers });
      const data = await res.json();
      if (!res.ok) {
        setRecords([]);
        setRecordsStatus(`Access blocked (HTTP ${res.status})`);
        setRecordsError(`HTTP ${res.status}: ${data.detail}`);
        return;
      }
      setRecords(data.records || []);
      setRecordsStatus(
        `HTTP 200 OK — Role "${data.role}" can view ${data.visible_count} record(s); ${data.restricted_count} confidential record(s) hidden by RBAC.`
      );
    } catch (err) {
      setRecordsError(`Network error calling ${RBAC_API_BASE}: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const ingestFinSightData = async () => {
    setIngestResult('');
    try {
      const formData = new FormData();
      if (selectedFile) {
        formData.append('file', selectedFile);
      } else {
        const practicePayload = [
          'FinSight Practice Record FS-101: Q4 GSTR-3B reconciliation pending for Client A with Rs 48500 ITC mismatch and filing delay risk.',
          'FinSight Partner Audit FS-102: High-value cash ledger anomaly flagged under Section 40A(3) tax audit review.',
          'FinSight TDS Forecast FS-103: 94% on-time TDS return compliance trend with zero projected late fees.',
        ].join('\n\n');
        formData.append(
          'file',
          new Blob([practicePayload], { type: 'text/plain' }),
          'finsight_compliance_data.txt'
        );
      }
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${RBAC_API_BASE}/generate_embeddings`, {
        method: 'POST',
        headers,
        body: formData,
      });
      const data = await res.json();
      setIngestResult(`HTTP ${res.status}: ${JSON.stringify(data, null, 2)}`);
      if (res.ok) await fetchStoredVectors(token);
    } catch (err) {
      setIngestResult(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const runPrediction = async () => {
    setPredictionError(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${RBAC_API_BASE}/query_predictions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ query, top_k: 3 }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPrediction(null);
        setPredictionError(`HTTP ${res.status}: ${data.detail}`);
        return;
      }
      setPrediction(data);
    } catch (err) {
      setPredictionError(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1E2E4E] pb-4">
        <div>
          <h1 className="text-xl font-bold text-white font-display flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-teal-400" />
            FinSight RBAC Access Control &amp; AI Embeddings Engine
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Live cross-app integration connected to FastAPI RBAC service at{' '}
            <code className="text-teal-300">{RBAC_API_BASE}</code>
          </p>
        </div>
        <a
          href={RBAC_API_BASE}
          target="_blank"
          rel="noreferrer"
          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0E1B33] border border-[#24437A] text-teal-300 hover:bg-[#132544]"
        >
          Open RBAC Platform (:8000)
        </a>
      </div>

      {/* Role Switcher */}
      <div className="bg-[#0B1426] border border-[#1E2E4E] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">1. Real-Time JWT Role Access</h2>
            <p className="text-xs text-slate-400">
              Only authorized roles can view sensitive CA audit anomalies or query AI embeddings.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#12264A] text-teal-300 border border-[#24437A]">
            {activeRole ? `${activeUsername} (${activeRole})` : 'Unauthenticated'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => loginRole('guest', 'guest123')}
            className="px-3 py-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-left"
          >
            <div className="text-xs font-bold text-amber-300">Guest (Level 1)</div>
            <div className="text-[11px] text-slate-300">Blocked (403 Forbidden)</div>
          </button>
          <button
            type="button"
            onClick={() => loginRole('user', 'user123')}
            className="px-3 py-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-left"
          >
            <div className="text-xs font-bold text-emerald-300">CA Staff / User (Level 2)</div>
            <div className="text-[11px] text-slate-300">Standard compliance + AI</div>
          </button>
          <button
            type="button"
            onClick={() => loginRole('admin', 'admin123')}
            className="px-3 py-2.5 rounded-lg border border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/20 text-left"
          >
            <div className="text-xs font-bold text-purple-300">Partner / Admin (Level 3)</div>
            <div className="text-[11px] text-slate-300">Full access + Audit alerts</div>
          </button>
          <button
            type="button"
            onClick={logoutRole}
            className="px-3 py-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-left"
          >
            <div className="text-xs font-bold text-rose-300">Logout (Clear JWT)</div>
            <div className="text-[11px] text-slate-300">Test 401 Unauthorized</div>
          </button>
        </div>

        <div className="text-xs bg-[#060C18] border border-[#16233B] rounded-lg px-3 py-2 text-slate-300">
          {authStatus}
        </div>
      </div>

      {/* Protected FinSight Records */}
      <div className="bg-[#0B1426] border border-[#1E2E4E] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-teal-400" />
              2. Role-Filtered FinSight Compliance Data
            </h2>
            <p className="text-xs text-slate-400">{recordsStatus}</p>
          </div>
          <button
            type="button"
            onClick={() => fetchFinSightRecords()}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-teal-600 hover:bg-teal-500 text-white"
          >
            Fetch Protected Records
          </button>
        </div>

        {recordsError && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
            <XCircle className="w-4 h-4 shrink-0" />
            <span>{recordsError}</span>
          </div>
        )}

        {records.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {records.map((rec) => (
              <div key={rec.id} className="p-4 rounded-lg bg-[#060C18] border border-[#1E2E4E] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-teal-300">{rec.id}</span>
                  <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-[#12264A] text-slate-200">
                    Min role: {rec.min_role}
                  </span>
                </div>
                <div className="text-sm font-semibold text-white">{rec.title}</div>
                <div className="text-[11px] text-amber-300">Risk: {rec.risk_level}</div>
                <p className="text-xs text-slate-300">{rec.summary}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Embeddings & Predictions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0B1426] border border-[#1E2E4E] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Database className="w-4 h-4 text-teal-400" />
            3. Embed FinSight Data into Vector Store
          </h2>
          <p className="text-xs text-slate-400">
            Upload a financial document or click below to send FinSight compliance records to{' '}
            <code>POST /generate_embeddings</code>.
          </p>
          <input
            type="file"
            accept=".txt,.csv,.pdf"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            className="block w-full text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#12264A] file:text-teal-300"
          />
          <button
            type="button"
            onClick={ingestFinSightData}
            className="w-full px-3 py-2 text-xs font-semibold rounded-lg bg-teal-600 hover:bg-teal-500 text-white flex items-center justify-center gap-2"
          >
            <Upload className="w-4 h-4" />
            {selectedFile ? `Embed ${selectedFile.name}` : 'Embed Sample FinSight Practice Data'}
          </button>
          {ingestResult && (
            <pre className="text-[11px] bg-[#060C18] border border-[#16233B] rounded-lg p-3 text-slate-200 overflow-x-auto whitespace-pre-wrap">
              {ingestResult}
            </pre>
          )}
        </div>

        <div className="bg-[#0B1426] border border-[#1E2E4E] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-teal-400" />
            4. AI Semantic Search &amp; Risk Prediction
          </h2>
          <p className="text-xs text-slate-400">
            Queries stored embeddings via <code>POST /query_predictions</code> using cosine similarity.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg bg-[#060C18] border border-[#1E2E4E] text-xs text-white"
              placeholder="Ask about GST filings, audit anomalies, or forecasts..."
            />
            <button
              type="button"
              onClick={runPrediction}
              className="px-3 py-2 text-xs font-semibold rounded-lg bg-purple-600 hover:bg-purple-500 text-white flex items-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5" />
              Predict
            </button>
          </div>

          {predictionError && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{predictionError}</span>
            </div>
          )}

          {prediction && (
            <div className="space-y-2 bg-[#060C18] border border-[#1E2E4E] rounded-lg p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-teal-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  {prediction.insight.risk_signal}
                </span>
                <span className="text-slate-400">
                  Vectors searched: {prediction.total_vectors_searched}
                </span>
              </div>
              <p className="text-slate-200">{prediction.insight.prediction}</p>
              <div className="space-y-1.5 pt-1 border-t border-[#16233B]">
                {prediction.matches.map((m, i) => (
                  <div key={i} className="text-[11px] text-slate-300">
                    <span className="text-teal-400 font-mono">sim={m.similarity}</span> · {m.text_preview}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Stored Small Chunks & Vectors Inspector */}
      <div className="bg-[#0B1426] border border-[#1E2E4E] rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">
              5. Stored Document Chunks &amp; 384-d Vectors (<code>langchain_pg_embedding</code>)
            </h2>
            <p className="text-xs text-slate-400">
              Every uploaded file is split into small 350-char chunks and embedded into vectors.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchStoredVectors()}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#24437A] text-slate-200 hover:bg-[#12264A]"
          >
            Refresh Chunks
          </button>
        </div>

        {storedVectors.length === 0 ? (
          <div className="text-xs text-slate-400">
            No chunks loaded (sign in as CA Admin or User, or upload a document in AI Document Scanner).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#1E2E4E] text-slate-400">
                  <th className="py-2 pr-3">Doc ID</th>
                  <th className="py-2 pr-3">Source File</th>
                  <th className="py-2 pr-3">Chunk Text</th>
                  <th className="py-2">Vector Preview</th>
                </tr>
              </thead>
              <tbody>
                {storedVectors.map((item) => (
                  <tr key={item.id} className="border-b border-[#16233B] text-slate-200">
                    <td className="py-2 pr-3 font-mono text-teal-300">#{item.document_id}</td>
                    <td className="py-2 pr-3">{String(item.metadata?.filename || 'doc')}</td>
                    <td className="py-2 pr-3 max-w-md">{item.text_preview}</td>
                    <td className="py-2 font-mono text-[11px] text-sky-300">{item.vector_preview}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Brain,
  Check,
  Copy,
  ExternalLink,
  FileSearch,
  Globe,
  Loader2,
  MapPin,
  MessageSquare,
  MessageSquarePlus,
  Scale,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
  User as UserIcon,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import type {
  AiChatMessageItem,
  AiChatMode,
  AiChatSessionItem,
  AiPersonaKey,
  AnalyzedDocumentResult,
  AuthUser,
  DecisionEvaluateResponse,
  EvaluatedDecisionAnswer,
  MapsGroundingResponse,
  School,
  SchoolDocument,
  SearchGroundingResponse,
  SemanticSearchResponse,
} from '../types';
import type { NavSection } from './Sidebar';

type AiWorkspaceTab = 'chat' | 'decisions' | 'documents' | 'semantic_search' | 'grounding';

const PERSONAS: Array<{
  id: AiPersonaKey;
  label: string;
  description: string;
  staffOnly?: boolean;
}> = [
  {
    id: 'campus_copilot',
    label: 'Campus Operations Copilot',
    description: 'Admissions, attendance, e-Health, and general system guidance',
  },
  {
    id: 'academic_advisor',
    label: 'Academic & 30/70 SBA Advisor',
    description: 'Lesson planning, 30/70 assessment rubrics, and promotion readiness',
  },
  {
    id: 'study_tutor',
    label: 'Student Study Tutor',
    description: 'Step-by-step explanations, revision plans, and exam prep coaching',
  },
  {
    id: 'finance_analyst',
    label: 'Bursar & Tuition Strategist',
    description: 'Fee collection planning and respectful guardian arrears reminders',
    staffOnly: true,
  },
  {
    id: 'policy_writer',
    label: 'Notice & Circular Drafter',
    description: 'PTA circulars, parent SMS/Email updates, and school handbooks',
  },
];

const TASK_MODES: Array<{
  id: AiChatMode;
  label: string;
  modelLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'fast', label: 'Fast Reply', modelLabel: 'gemini-3.1-flash-lite', icon: Zap },
  { id: 'general', label: 'Balanced Chat', modelLabel: 'gemini-4-hydrogen', icon: Sparkles },
  { id: 'reasoning', label: 'Deep Analysis', modelLabel: 'gemini-4-hydrogen (High Thinking)', icon: Brain },
];

export function AiAssistantView({
  user,
  school,
  onNavigate,
}: {
  user: AuthUser;
  school: School;
  onNavigate?: (section: NavSection) => void;
}) {
  const isStudentOrParent = user.role === 'student' || user.role === 'parent';
  const availablePersonas = PERSONAS.filter((p) => !(isStudentOrParent && p.staffOnly));

  const [activeTab, setActiveTab] = useState<AiWorkspaceTab>('chat');

  // Campus Multi-Turn Chat State
  const [sessions, setSessions] = useState<AiChatSessionItem[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const [messages, setMessages] = useState<AiChatMessageItem[]>([]);
  const [persona, setPersona] = useState<AiPersonaKey>(isStudentOrParent ? 'study_tutor' : 'campus_copilot');
  const [mode, setMode] = useState<AiChatMode>('general');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Tab 2: Sort, Score & Decide (gemini-decision-1)
  const [decisionPreset, setDecisionPreset] = useState<'student_voice_triage' | 'admission_readiness' | 'custom_rubric'>(
    isStudentOrParent ? 'custom_rubric' : 'student_voice_triage'
  );
  const [decisionInput, setDecisionInput] = useState('');
  const [decisionYesNoPrompt, setDecisionYesNoPrompt] = useState(
    'Does this submission require follow-up action or priority attention?'
  );
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionResult, setDecisionResult] = useState<DecisionEvaluateResponse | null>(null);

  // Tab 3: Analyze Docs & Files (gemini-4-hydrogen)
  const [storedDocs, setStoredDocs] = useState<SchoolDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [docFile, setDocFile] = useState<{ fileName: string; mimeType: string; fileData: string; sizeBytes: number } | null>(null);
  const [docQuestion, setDocQuestion] = useState('');
  const [docBusy, setDocBusy] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docResult, setDocResult] = useState<AnalyzedDocumentResult | null>(null);

  // Tab 4: Smart Search & Match (gemini-embedding-2)
  const [semanticQuery, setSemanticQuery] = useState('');
  const [semanticScope, setSemanticScope] = useState<
    'all' | 'courses' | 'library' | 'documents' | 'announcements' | 'students' | 'staff'
  >('all');
  const [semanticMedia, setSemanticMedia] = useState<{ fileName: string; mimeType: string; base64: string } | null>(null);
  const [semanticBusy, setSemanticBusy] = useState(false);
  const [semanticError, setSemanticError] = useState<string | null>(null);
  const [semanticResult, setSemanticResult] = useState<SemanticSearchResponse | null>(null);

  // Tab 5: Google Search & Maps Grounding (gemini-4-hydrogen)
  const [groundingMode, setGroundingMode] = useState<'search' | 'maps'>('search');
  const [groundingQuery, setGroundingQuery] = useState('');
  const [groundingLatLng, setGroundingLatLng] = useState<{ latitude: number; longitude: number } | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [groundingBusy, setGroundingBusy] = useState(false);
  const [groundingError, setGroundingError] = useState<string | null>(null);
  const [searchGroundingResult, setSearchGroundingResult] = useState<SearchGroundingResponse | null>(null);
  const [mapsGroundingResult, setMapsGroundingResult] = useState<MapsGroundingResponse | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      const list = await api.getAiSessions();
      setSessions(list);
    } catch {
      // Ignore silent list fetch errors
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (activeTab === 'documents' && storedDocs.length === 0) {
      api
        .getDocuments()
        .then((rows) => setStoredDocs(rows))
        .catch(() => {});
    }
  }, [activeTab, storedDocs.length]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  async function openSession(id: number) {
    setLoadingThread(true);
    setError(null);
    try {
      const data = await api.getAiSessionMessages(id);
      setActiveSessionId(data.session.id);
      setPersona(data.session.persona);
      setMessages(data.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open conversation');
    } finally {
      setLoadingThread(false);
    }
  }

  function startNewConversation() {
    setActiveSessionId(null);
    setMessages([]);
    setError(null);
  }

  async function handleDeleteSession(id: number, e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await api.deleteAiSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeSessionId === id) {
        startNewConversation();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete session');
    }
  }

  async function sendMessage(textOverride?: string) {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || sending) return;

    setError(null);
    setSending(true);
    if (!textOverride) setInput('');

    const optimisticUserMsg: AiChatMessageItem = {
      id: Date.now(),
      session_id: activeSessionId || 0,
      role: 'user',
      model_used: mode === 'fast' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen',
      mode,
      content: trimmed,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);

    try {
      const res = await api.sendAiChatMessage({
        message: trimmed,
        sessionId: activeSessionId,
        mode,
        persona,
      });
      setActiveSessionId(res.sessionId);
      setMessages(res.messages);
      await loadSessions();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUserMsg.id));
      if (!textOverride) setInput(trimmed);
      setError(err instanceof Error ? err.message : 'Unable to send message to AI assistant.');
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  function copyContent(id: number, content: string) {
    navigator.clipboard.writeText(content).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    });
  }

  async function handleRunDecision(e?: React.FormEvent) {
    e?.preventDefault();
    if (!decisionInput.trim() || decisionBusy) return;
    setDecisionBusy(true);
    setDecisionError(null);
    setDecisionResult(null);
    try {
      const res = await api.evaluateDecision({
        preset: decisionPreset,
        inputText: decisionInput.trim(),
        yesNoInstruction: decisionPreset === 'custom_rubric' ? decisionYesNoPrompt.trim() : undefined,
      });
      setDecisionResult(res);
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Decision evaluation failed.');
    } finally {
      setDecisionBusy(false);
    }
  }

  async function handleSelectDocUpload(file: File | null) {
    if (!file) return;
    setDocError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      const idx = raw.indexOf(',');
      const base64 = idx >= 0 ? raw.slice(idx + 1) : raw;
      setSelectedDocId('');
      setDocFile({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        fileData: base64,
        sizeBytes: file.size,
      });
    };
    reader.onerror = () => setDocError('Could not read the selected file.');
    reader.readAsDataURL(file);
  }

  async function handleAnalyzeDoc(e?: React.FormEvent) {
    e?.preventDefault();
    if (docBusy) return;
    if (!selectedDocId && !docFile) {
      setDocError('Select a saved school document or upload a file (.pdf, .docx, .xlsx, .pptx, image).');
      return;
    }
    setDocBusy(true);
    setDocError(null);
    setDocResult(null);
    try {
      const res = await api.analyzeDocument(
        selectedDocId
          ? { documentId: Number(selectedDocId), question: docQuestion.trim() || undefined }
          : {
              fileName: docFile!.fileName,
              mimeType: docFile!.mimeType,
              fileData: docFile!.fileData,
              question: docQuestion.trim() || undefined,
            }
      );
      setDocResult(res);
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Unable to analyze document.');
    } finally {
      setDocBusy(false);
    }
  }

  async function handleSelectSemanticMedia(file: File | null) {
    if (!file) return;
    setSemanticError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      const idx = raw.indexOf(',');
      const base64 = idx >= 0 ? raw.slice(idx + 1) : raw;
      setSemanticMedia({
        fileName: file.name,
        mimeType: file.type || 'image/png',
        base64,
      });
    };
    reader.onerror = () => setSemanticError('Could not read attached media file.');
    reader.readAsDataURL(file);
  }

  async function handleRunSemanticSearch(e?: React.FormEvent) {
    e?.preventDefault();
    if (semanticBusy) return;
    if (!semanticQuery.trim() && !semanticMedia) {
      setSemanticError('Enter a natural-language search phrase or attach an image/audio file.');
      return;
    }
    setSemanticBusy(true);
    setSemanticError(null);
    try {
      const res = await api.semanticSearch({
        query: semanticQuery.trim() || undefined,
        mediaBase64: semanticMedia?.base64,
        mediaMimeType: semanticMedia?.mimeType,
        scope: semanticScope,
        limit: 12,
      });
      setSemanticResult(res);
    } catch (err) {
      setSemanticError(err instanceof Error ? err.message : 'Semantic search failed.');
    } finally {
      setSemanticBusy(false);
    }
  }

  function handleUseMyLocation() {
    if (!navigator.geolocation) {
      setGroundingError('Geolocation is not supported in this browser.');
      return;
    }
    setGeoBusy(true);
    setGroundingError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGroundingLatLng({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        });
        setGeoBusy(false);
      },
      (err) => {
        setGroundingError(err.message || 'Location permission declined.');
        setGeoBusy(false);
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }

  async function handleRunGrounding(e?: React.FormEvent, queryOverride?: string) {
    e?.preventDefault();
    const q = (queryOverride ?? groundingQuery).trim();
    if (!q || groundingBusy) return;
    if (queryOverride) setGroundingQuery(q);

    setGroundingBusy(true);
    setGroundingError(null);
    try {
      if (groundingMode === 'search') {
        const res = await api.searchGrounding({ query: q });
        setSearchGroundingResult(res);
      } else {
        const res = await api.mapsGrounding({ query: q, latLng: groundingLatLng });
        setMapsGroundingResult(res);
      }
    } catch (err) {
      setGroundingError(err instanceof Error ? err.message : 'Grounded query failed.');
    } finally {
      setGroundingBusy(false);
    }
  }

  const enabledModuleCount = Object.values(school.enabled_modules || {}).filter(Boolean).length;
  const levelsSummary = (school.educational_levels || []).join(', ') || 'All Levels';

  const starterPrompts = isStudentOrParent
    ? [
        `Summarize my attendance, latest 30/70 marks, and fee balance at ${school.name}.`,
        'Build a 5-day revision schedule for my upcoming end-of-term exams.',
        'Explain how the 30% class SBA and 70% exam score grading works.',
        'How do I submit an anonymous Student Voice concern or Digital Lost & Found report?',
      ]
    : [
        `Give me a full executive status report across all opened modules at ${school.name}.`,
        'Summarize current student & staff attendance, fee arrears, payroll, and Student Voice alerts.',
        'Which exam schedules and hall seating plans are coming up, and are there any safety alerts?',
        `Draft a warm ${school.current_term} reopening & fee reminder notice for ${school.name} parents.`,
      ];

  const activePersonaMeta = availablePersonas.find((p) => p.id === persona) || availablePersonas[0];

  const tabs: Array<{
    id: AiWorkspaceTab;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'chat', label: 'Campus Chat', subtitle: 'Multi-turn copilot', icon: MessageSquare },
    { id: 'decisions', label: 'Sort, Score & Decide', subtitle: 'Calibrated triage & rubrics', icon: Scale },
    { id: 'documents', label: 'Analyze Docs & Files', subtitle: 'PDF, Word, Excel, Slides', icon: FileSearch },
    { id: 'semantic_search', label: 'Smart Search & Match', subtitle: 'Semantic similarity', icon: Search },
    { id: 'grounding', label: 'Web & Maps Grounding', subtitle: 'Live Search & Places', icon: Globe },
  ];

  return (
    <div className="space-y-4">
      {/* Unified AI Capability Switcher */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 flex flex-wrap gap-1.5">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-left transition-colors border ${
                active
                  ? 'bg-[#047857] text-white border-[#047857] shadow-2xs'
                  : 'bg-[#faf8f3]/70 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#047857]/60'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <div className="leading-tight">
                <div className="text-xs font-semibold whitespace-nowrap">{t.label}</div>
                <div className={`text-[10px] ${active ? 'text-emerald-100' : 'text-slate-500 dark:text-slate-400'}`}>
                  {t.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* TAB 1: CAMPUS CHAT */}
      {activeTab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch min-h-[600px]">
          <aside className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col gap-3">
            <button
              type="button"
              onClick={startNewConversation}
              className="w-full flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg transition-colors"
            >
              <MessageSquarePlus className="w-4 h-4" />
              <span>New Conversation</span>
            </button>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex-1 overflow-y-auto space-y-1.5 max-h-[520px]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 px-1 mb-1">
                Recent Threads
              </p>
              {sessions.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 px-1 py-4">
                  Start a conversation to save your multi-turn thread history here.
                </p>
              ) : (
                sessions.map((sess) => {
                  const selected = activeSessionId === sess.id;
                  return (
                    <div
                      key={sess.id}
                      onClick={() => openSession(sess.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') openSession(sess.id);
                      }}
                      className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
                        selected
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-[#047857] dark:text-emerald-300 font-semibold border border-emerald-200 dark:border-emerald-800'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate">{sess.title}</p>
                        <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                          {sess.model}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSession(sess.id, e)}
                        className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-600 rounded transition-opacity"
                        title="Delete thread"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          <section className="lg:col-span-9 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-[#faf8f3]/70 dark:bg-slate-950/50 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Assistant Role:
                </label>
                <select
                  value={persona}
                  onChange={(e) => setPersona(e.target.value as AiPersonaKey)}
                  className="px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#047857]"
                >
                  {availablePersonas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
                {TASK_MODES.map((m) => {
                  const Icon = m.icon;
                  const active = mode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMode(m.id)}
                      title={`Uses ${m.modelLabel}`}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-all ${
                        active
                          ? 'bg-white dark:bg-slate-900 text-[#047857] dark:text-emerald-400 shadow-xs font-semibold'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 p-5 overflow-y-auto space-y-4 max-h-[460px] min-h-[380px]">
              {loadingThread ? (
                <div className="h-full flex items-center justify-center text-sm text-slate-500">
                  Loading conversation history...
                </div>
              ) : messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto py-6 space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-[#047857] dark:text-emerald-400">
                    <Sparkles className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      {activePersonaMeta.label}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {activePersonaMeta.description} · Live school-scoped context for {school.name}.
                    </p>
                    <p className="text-[11px] font-mono text-[#047857] dark:text-emerald-400 mt-1.5">
                      {enabledModuleCount}/26 Modules Open · Levels: {levelsSummary} · Models: Fast / Balanced / Deep Analysis
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full pt-2">
                    {starterPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => sendMessage(prompt)}
                        className="text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#faf8f3]/60 dark:bg-slate-800/50 hover:border-[#047857] dark:hover:border-emerald-500 text-xs text-slate-700 dark:text-slate-200 transition-colors"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  return (
                    <div key={msg.id} className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}>
                      {!isUser && (
                        <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-950 text-[#047857] dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-200 dark:border-emerald-800">
                          <Bot className="w-4 h-4" />
                        </div>
                      )}
                      <div
                        className={`max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                          isUser
                            ? 'bg-[#047857] text-white'
                            : 'bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                        {!isUser && (
                          <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-700 flex items-center justify-between gap-4 text-[10px] text-slate-500 dark:text-slate-400">
                            <span className="font-mono">{msg.model_used || 'gemini-4-hydrogen'}</span>
                            <button
                              type="button"
                              onClick={() => copyContent(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-white"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-600" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                      {isUser && (
                        <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                          <UserIcon className="w-4 h-4" />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              {sending && (
                <div className="flex gap-3 justify-start">
                  <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-950 text-[#047857] dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Bot className="w-4 h-4 animate-pulse" />
                  </div>
                  <div className="rounded-xl px-4 py-3 bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
                    Thinking ({mode === 'fast' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen'})...
                  </div>
                </div>
              )}
              <div ref={threadEndRef} />
            </div>

            {error && (
              <div className="mx-4 mb-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
                <button type="button" onClick={() => setError(null)} aria-label="Dismiss alert" className="p-0.5 rounded hover:bg-red-100 dark:hover:bg-red-900/40 shrink-0">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-end gap-3"
            >
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask a follow-up question or draft a notice (Enter to send, Shift+Enter for new line)..."
                className="flex-1 resize-none px-3.5 py-2.5 text-sm bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#047857]"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="px-4 py-3 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] disabled:opacity-50 rounded-xl flex items-center gap-1.5 transition-colors shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>Send</span>
              </button>
            </form>
          </section>
        </div>
      )}

      {/* TAB 2: SORT, SCORE & DECIDE (gemini-decision-1) */}
      {activeTab === 'decisions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleRunDecision}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#047857] dark:text-emerald-400">
                Decisions API · gemini-decision-1
              </span>
              <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                Sort, Score &amp; Decide
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Calibrated probability judgments with zero generated token drift across binary checks, category routing, and ordered scoring rubrics.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Evaluation Preset
              </label>
              <select
                value={decisionPreset}
                onChange={(e) =>
                  setDecisionPreset(
                    e.target.value as 'student_voice_triage' | 'admission_readiness' | 'custom_rubric'
                  )
                }
                className="w-full px-3 py-2 text-xs font-medium bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              >
                <option value="student_voice_triage">Safeguarding &amp; Student Voice Triage</option>
                <option value="admission_readiness">Admission Applicant Readiness &amp; Track Routing</option>
                <option value="custom_rubric">Custom Rubric, Ownership Routing &amp; Action Check</option>
              </select>
            </div>

            {decisionPreset === 'custom_rubric' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Binary Yes/No Question
                </label>
                <input
                  type="text"
                  value={decisionYesNoPrompt}
                  onChange={(e) => setDecisionYesNoPrompt(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Submission, Report, or Application Text *
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setDecisionInput(
                      decisionPreset === 'admission_readiness'
                        ? 'Applicant Kwaku Boateng applying for Basic 5. Guardian: Mrs. Akosua Boateng (+233 24 881 2290). Previous school report card attached showing A in Maths and B+ in English; needs transport route check.'
                        : 'Two senior students blocked a Basic 6 pupil behind the Science Block during afternoon break and took their lunch bag repeatedly over three days.'
                    )
                  }
                  className="text-[11px] font-semibold text-[#047857] dark:text-emerald-400 hover:underline"
                >
                  Load Example
                </button>
              </div>
              <textarea
                rows={6}
                required
                value={decisionInput}
                onChange={(e) => setDecisionInput(e.target.value)}
                placeholder="Paste a Student Voice report, admission enquiry, essay response, or parent request..."
                className="w-full px-3 py-2.5 text-sm bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#047857]"
              />
            </div>

            <button
              type="submit"
              disabled={decisionBusy || !decisionInput.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
            >
              {decisionBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scale className="w-4 h-4" />}
              <span>{decisionBusy ? 'Scoring with Decisions Engine...' : 'Evaluate & Score'}</span>
            </button>
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Calibrated Decision Output</h3>
                <p className="text-[11px] text-slate-500">Probabilistic judgment without LLM hallucination or token variance</p>
              </div>
              {decisionResult && (
                <span className="font-mono text-[11px] px-2.5 py-1 rounded bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                  {decisionResult.model} · {decisionResult.totalOutputTokens} output tokens
                </span>
              )}
            </div>

            {decisionError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{decisionError}</span>
                </div>
                <button type="button" onClick={() => setDecisionError(null)} aria-label="Dismiss alert" className="p-0.5 rounded hover:bg-red-100 dark:hover:bg-red-900/40 shrink-0">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {!decisionResult ? (
              <div className="py-16 text-center text-xs text-slate-500 dark:text-slate-400">
                Submit a record on the left to inspect calibrated Yes/No likelihoods, class routing probabilities, and rubric scores.
              </div>
            ) : (
              <div className="space-y-4">
                {Object.values(decisionResult.answers).map((ans: EvaluatedDecisionAnswer) => (
                  <div
                    key={ans.key}
                    className="p-4 rounded-xl bg-[#faf8f3]/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-white">
                        {ans.key.replace(/_/g, ' ')}
                      </span>
                      <span className="font-mono text-[11px] text-[#047857] dark:text-emerald-400 font-semibold">
                        Confidence: {Math.round((ans.confidence || 0) * 100)}%
                      </span>
                    </div>

                    {ans.type === 'noul' && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {(ans.noul ?? 0) >= 0.5 ? 'YES — Condition Met' : 'NO — Below Threshold'}
                          </span>
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                            {Math.round((ans.noul ?? 0) * 1000) / 10}% likelihood
                          </span>
                        </div>
                        <div className="w-full h-2.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#047857] transition-all"
                            style={{ width: `${Math.min(100, Math.round((ans.noul ?? 0) * 100))}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {ans.type === 'choice' && (
                      <div className="space-y-2">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-[#047857] dark:text-emerald-300">
                          Selected: {ans.choice?.replace(/_/g, ' ')}
                        </div>
                        {ans.probabilities && (
                          <div className="space-y-1 pt-1">
                            {Object.entries(ans.probabilities)
                              .sort((a, b) => b[1] - a[1])
                              .map(([label, prob]) => (
                                <div key={label} className="grid grid-cols-12 items-center gap-2 text-[11px]">
                                  <span className="col-span-4 truncate text-slate-600 dark:text-slate-300 capitalize">
                                    {label.replace(/_/g, ' ')}
                                  </span>
                                  <div className="col-span-6 h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-[#047857]"
                                      style={{ width: `${Math.round(prob * 100)}%` }}
                                    />
                                  </div>
                                  <span className="col-span-2 text-right font-mono text-slate-700 dark:text-slate-200">
                                    {Math.round(prob * 100)}%
                                  </span>
                                </div>
                              ))}
                          </div>
                        )}
                      </div>
                    )}

                    {ans.type === 'score' && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            Rubric Score: {ans.score} ({ans.normalizedScore ?? 0}%)
                          </span>
                        </div>
                        <div className="w-full h-2.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#047857]"
                            style={{ width: `${Math.min(100, ans.normalizedScore ?? 0)}%` }}
                          />
                        </div>
                        {ans.legend && ans.score !== undefined && ans.legend[String(ans.score)] && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700">
                            {ans.legend[String(ans.score)]}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ANALYZE DOCS & FILES (gemini-4-hydrogen) */}
      {activeTab === 'documents' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleAnalyzeDoc}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#047857] dark:text-emerald-400">
                Multimodal Document Intelligence · gemini-4-hydrogen
              </span>
              <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                Analyze Docs &amp; Files
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Extract summaries, structured tables/fields, and grounded answers from PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), CSV, or scanned images.
              </p>
            </div>

            {storedDocs.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Pick Saved School Document
                </label>
                <select
                  value={selectedDocId}
                  onChange={(e) => {
                    setSelectedDocId(e.target.value);
                    if (e.target.value) setDocFile(null);
                  }}
                  className="w-full px-3 py-2 text-xs bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                >
                  <option value="">— Or upload a file below —</option>
                  {storedDocs.map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {d.title} ({d.file_name})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Upload File (.pdf, .docx, .xlsx, .pptx, .txt, .csv, image)
              </label>
              <label className="flex items-center justify-center gap-2 px-4 py-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-[#faf8f3]/70 dark:bg-slate-800/50 cursor-pointer hover:border-[#047857] transition-colors">
                <Upload className="w-4 h-4 text-[#047857]" />
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                  {docFile ? `${docFile.fileName} (${(docFile.sizeBytes / 1024).toFixed(1)} KB)` : 'Choose file to analyze'}
                </span>
                <input
                  type="file"
                  accept=".pdf,.docx,.xlsx,.pptx,.txt,.csv,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => handleSelectDocUpload(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Question or Extraction Focus (Optional)
              </label>
              <textarea
                rows={3}
                value={docQuestion}
                onChange={(e) => setDocQuestion(e.target.value)}
                placeholder="e.g. Extract all fee totals, due dates, and action items for parents..."
                className="w-full px-3 py-2 text-xs bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={docBusy || (!selectedDocId && !docFile)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
            >
              {docBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSearch className="w-4 h-4" />}
              <span>{docBusy ? 'Analyzing File...' : 'Analyze Document'}</span>
            </button>
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Extracted Document Report</h3>
              {docResult && (
                <span className="font-mono text-[11px] px-2.5 py-1 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[#047857] dark:text-emerald-300">
                  {docResult.documentType} · {docResult.model}
                </span>
              )}
            </div>

            {docError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{docError}</span>
                </div>
                <button type="button" onClick={() => setDocError(null)} aria-label="Dismiss alert" className="p-0.5 rounded hover:bg-red-100 dark:hover:bg-red-900/40 shrink-0">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {!docResult ? (
              <div className="py-16 text-center text-xs text-slate-500 dark:text-slate-400">
                Upload or pick a school document on the left to inspect structured fields, key takeaways, and grounded answers.
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="p-3.5 rounded-xl bg-[#faf8f3] dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <div className="font-bold text-slate-900 dark:text-white mb-1">Executive Summary</div>
                  <p className="text-slate-700 dark:text-slate-200 leading-relaxed">{docResult.summary}</p>
                </div>

                {docResult.answer && (
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                    <div className="font-bold text-[#047857] dark:text-emerald-300 mb-1">Direct Answer</div>
                    <p className="text-slate-800 dark:text-slate-100 leading-relaxed">{docResult.answer}</p>
                  </div>
                )}

                {docResult.keyPoints.length > 0 && (
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white mb-1.5">Key Points</div>
                    <ul className="space-y-1.5 list-disc pl-5 text-slate-700 dark:text-slate-300">
                      {docResult.keyPoints.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {docResult.extractedFields.length > 0 && (
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white mb-1.5">Extracted Facts &amp; Fields</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {docResult.extractedFields.map((f, i) => (
                        <div
                          key={i}
                          className="p-2.5 rounded-lg bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                        >
                          <div className="text-[10px] font-semibold uppercase text-slate-500">{f.label}</div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">{f.value}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: SMART SEARCH & MATCH (gemini-embedding-2) */}
      {activeTab === 'semantic_search' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#047857] dark:text-emerald-400">
                Multimodal Embeddings · gemini-embedding-2
              </span>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Smart Search &amp; Match Across {school.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Finds records by conceptual meaning and optional image/audio attachment using cosine similarity vector ranking.
              </p>
            </div>
          </div>

          <form onSubmit={handleRunSemanticSearch} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <input
              type="text"
              value={semanticQuery}
              onChange={(e) => setSemanticQuery(e.target.value)}
              placeholder="Describe what you're looking for (e.g. 'science practical lab subject' or 'term reopening circular')..."
              className="md:col-span-6 px-3.5 py-2.5 text-sm bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
            />
            <select
              value={semanticScope}
              onChange={(e) => setSemanticScope(e.target.value as typeof semanticScope)}
              className="md:col-span-2 px-3 py-2.5 text-xs font-semibold bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
            >
              <option value="all">All Modules</option>
              <option value="courses">Subjects &amp; Courses</option>
              <option value="library">Library Catalog</option>
              <option value="documents">School Documents</option>
              <option value="announcements">Announcements</option>
              {!isStudentOrParent && <option value="students">Students</option>}
              {!isStudentOrParent && <option value="staff">Faculty &amp; Staff</option>}
            </select>
            <label className="md:col-span-2 flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer hover:border-[#047857] text-slate-700 dark:text-slate-200 truncate">
              <Upload className="w-3.5 h-3.5 text-[#047857] shrink-0" />
              <span className="truncate">{semanticMedia ? semanticMedia.fileName : 'Image / Audio'}</span>
              <input
                type="file"
                accept="image/*,audio/*"
                onChange={(e) => handleSelectSemanticMedia(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
            <button
              type="submit"
              disabled={semanticBusy}
              className="md:col-span-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-xl disabled:opacity-50"
            >
              {semanticBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>{semanticBusy ? 'Matching...' : 'Rank Matches'}</span>
            </button>
          </form>

          {semanticError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{semanticError}</span>
              </div>
              <button type="button" onClick={() => setSemanticError(null)} aria-label="Dismiss alert" className="p-0.5 rounded hover:bg-red-100 dark:hover:bg-red-900/40 shrink-0">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {semanticResult && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>
                  Evaluated {semanticResult.totalEvaluated} indexed records using{' '}
                  <span className="font-mono text-[#047857]">{semanticResult.model}</span>
                </span>
              </div>
              {semanticResult.matches.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">No matching records found in selected scope.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {semanticResult.matches.map((m) => (
                    <div
                      key={`${m.entityType}-${m.entityId}`}
                      className="p-3.5 rounded-xl bg-[#faf8f3]/80 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 text-[#047857] dark:text-emerald-300">
                            {m.entityType}
                          </span>
                          <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200">
                            {m.similarity}% match
                          </span>
                        </div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{m.title}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{m.subtitle}</p>
                      </div>
                      {onNavigate && (
                        <button
                          type="button"
                          onClick={() => onNavigate(m.targetSection as NavSection)}
                          className="px-2.5 py-1.5 text-[11px] font-semibold text-[#047857] dark:text-emerald-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-[#047857] rounded-lg shrink-0"
                        >
                          Open →
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: GOOGLE SEARCH & GOOGLE MAPS GROUNDING */}
      {activeTab === 'grounding' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#047857] dark:text-emerald-400">
                Real-Time Grounding · gemini-4-hydrogen
              </span>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Web Search &amp; Google Maps Data Assistant
              </h2>
            </div>

            <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setGroundingMode('search');
                  setGroundingError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  groundingMode === 'search'
                    ? 'bg-white dark:bg-slate-900 text-[#047857] dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Google Search Data</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setGroundingMode('maps');
                  setGroundingError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  groundingMode === 'maps'
                    ? 'bg-white dark:bg-slate-900 text-[#047857] dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Google Maps Places</span>
              </button>
            </div>
          </div>

          <form onSubmit={(e) => handleRunGrounding(e)} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={groundingQuery}
              onChange={(e) => setGroundingQuery(e.target.value)}
              placeholder={
                groundingMode === 'search'
                  ? 'Ask about current GES/NaCCA curriculum updates, national exam calendars, or education policy...'
                  : 'Ask for nearby clinics, hospitals, bookshops, banks, or transit hubs near the school...'
              }
              className="flex-1 px-3.5 py-2.5 text-sm bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
            />
            {groundingMode === 'maps' && (
              <button
                type="button"
                onClick={handleUseMyLocation}
                disabled={geoBusy}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#047857] text-slate-700 dark:text-slate-200 rounded-xl shrink-0"
              >
                {geoBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5 text-[#047857]" />}
                <span>{groundingLatLng ? `${groundingLatLng.latitude}, ${groundingLatLng.longitude}` : 'Use My Location'}</span>
              </button>
            )}
            <button
              type="submit"
              disabled={groundingBusy || !groundingQuery.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-xl disabled:opacity-50 shrink-0"
            >
              {groundingBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>{groundingBusy ? 'Searching...' : groundingMode === 'search' ? 'Search Web' : 'Find Places'}</span>
            </button>
          </form>

          {groundingError && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{groundingError}</span>
              </div>
              <button type="button" onClick={() => setGroundingError(null)} aria-label="Dismiss notice" className="p-0.5 rounded hover:bg-amber-100 dark:hover:bg-amber-900/40 shrink-0">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {groundingMode === 'search' && searchGroundingResult && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#faf8f3] dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                {searchGroundingResult.answer}
              </div>
              {searchGroundingResult.sources.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    Grounded Web Sources ({searchGroundingResult.sources.length})
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {searchGroundingResult.sources.map((src, i) => (
                      <a
                        key={i}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#047857] text-xs text-[#047857] dark:text-emerald-300"
                      >
                        <span className="truncate font-medium">{src.title}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {groundingMode === 'maps' && mapsGroundingResult && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#faf8f3] dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                {mapsGroundingResult.answer}
              </div>
              {mapsGroundingResult.places.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    Google Maps Places ({mapsGroundingResult.places.length})
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {mapsGroundingResult.places.map((pl, i) => (
                      <div
                        key={i}
                        className="p-3 rounded-xl bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1.5"
                      >
                        <a
                          href={pl.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between gap-2 text-xs font-bold text-[#047857] dark:text-emerald-300 hover:underline"
                        >
                          <span className="truncate">{pl.title}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        </a>
                        {pl.reviewSnippets.slice(0, 2).map((snip, idx) => (
                          <p key={idx} className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                            “{snip}”
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

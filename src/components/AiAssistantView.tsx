import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  User as UserIcon,
  Zap,
  Brain,
} from 'lucide-react';
import { api } from '../api';
import type {
  AiChatMessageItem,
  AiChatMode,
  AiChatSessionItem,
  AiPersonaKey,
  AuthUser,
  School,
} from '../types';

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

export function AiAssistantView({ user, school }: { user: AuthUser; school: School }) {
  const isStudentOrParent = user.role === 'student' || user.role === 'parent';
  const availablePersonas = PERSONAS.filter((p) => !(isStudentOrParent && p.staffOnly));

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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch min-h-[640px]">
      {/* Left History Sidebar */}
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

      {/* Main Multi-Turn Chat Workspace */}
      <section className="lg:col-span-9 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden">
        {/* Role Instruction & Model Speed Header */}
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

        {/* Scrollable Message Thread */}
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

        {/* Error Display */}
        {error && (
          <div className="mx-4 mb-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Composer */}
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
  );
}

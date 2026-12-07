import { useEffect, useRef, useState } from 'react';
import { Bot, Send, CheckCircle2, XCircle, Loader2, User as UserIcon } from 'lucide-react';
import type { AiActionProposal, AiChatMessage, Store, User } from '../types/inventory.ts';
import { apiRequest, ApiError } from '../utils/api.ts';

interface AiAssistantViewProps {
  store: Store;
  user: User;
  onInventoryMutated: () => void;
}

const SUGGESTIONS = [
  '¿Cuántos productos tengo registrados?',
  '¿Qué productos tienen pocas existencias o están agotados?',
  '¿Cuánto dinero tengo invertido en inventario?',
  'Crea una categoría llamada Bebidas',
  'Quiero crear un producto nuevo',
  'Explícame cómo usar InventaPro paso a paso',
];

export function AiAssistantView({ store, user, onInventoryMutated }: AiAssistantViewProps) {
  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: `Hola ${user.fullName.split(' ')[0]}, soy InventaPro AI. Estoy conectado en tiempo real al inventario de "${store.name}". Puedes pedirme crear productos o categorías, registrar entradas y salidas, consultar existencias, calcular el valor de tu inventario o explicarte cualquier función de la plataforma.`,
      createdAt: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [executingProposalId, setExecutingProposalId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending]);

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;

    const userMsg: AiChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };

    const historySnapshot = messages
      .filter((m) => m.id !== 'welcome')
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setInput('');
    setSending(true);

    try {
      const res = await apiRequest<{ reply: string; proposals: AiActionProposal[] }>('/api/ai/chat', {
        method: 'POST',
        body: {
          message: text,
          history: historySnapshot,
        },
      });

      const assistantMsg: AiChatMessage = {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        proposals: res.proposals,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const errMsg =
        err instanceof ApiError
          ? err.message
          : 'No se pudo conectar con InventaPro AI. Intenta nuevamente.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: errMsg,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const updateProposalState = (
    messageId: string,
    proposalId: string,
    status: AiActionProposal['status'],
    errorMessage?: string,
  ) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId || !m.proposals) return m;
        return {
          ...m,
          proposals: m.proposals.map((p) =>
            p.id === proposalId ? { ...p, status, errorMessage } : p,
          ),
        };
      }),
    );
  };

  const handleConfirmProposal = async (messageId: string, proposal: AiActionProposal) => {
    setExecutingProposalId(proposal.id);
    try {
      if (proposal.type === 'create_product') {
        await apiRequest('/api/products', { method: 'POST', body: proposal.payload });
      } else if (proposal.type === 'create_category') {
        await apiRequest('/api/categories', { method: 'POST', body: proposal.payload });
      } else if (proposal.type === 'register_movement') {
        await apiRequest('/api/movements', { method: 'POST', body: proposal.payload });
      } else if (proposal.type === 'update_product') {
        const { productId, ...rest } = proposal.payload;
        await apiRequest(`/api/products/${productId}`, { method: 'PUT', body: rest });
      }

      updateProposalState(messageId, proposal.id, 'confirmed');
      onInventoryMutated();

      setMessages((prev) => [
        ...prev,
        {
          id: `confirm-${Date.now()}`,
          role: 'assistant',
          content: `Listo. Se aplicó "${proposal.title}" y tu inventario quedó actualizado en la base de datos.`,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      updateProposalState(
        messageId,
        proposal.id,
        'error',
        err instanceof ApiError ? err.message : 'No se pudo ejecutar la acción.',
      );
    } finally {
      setExecutingProposalId(null);
    }
  };

  const handleCancelProposal = (messageId: string, proposalId: string) => {
    updateProposalState(messageId, proposalId, 'cancelled');
  };

  return (
    <div className="h-[calc(100vh-8.5rem)] min-h-[540px] flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-200 bg-[#0B1437] text-white flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="font-display text-base font-bold text-white">InventaPro AI</h1>
            <p className="text-xs text-slate-300">
              Asistente inteligente conectado al inventario de {store.name}
            </p>
          </div>
        </div>
      </div>

      {/* Chat Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-slate-50">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {msg.role === 'assistant' && (
              <div className="w-8 h-8 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                <Bot className="w-4 h-4" />
              </div>
            )}

            <div className={`max-w-2xl space-y-3 ${msg.role === 'user' ? 'items-end flex flex-col' : ''}`}>
              <div
                className={`px-4 py-3 rounded-xl text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-800'
                }`}
              >
                {msg.content}
              </div>

              {/* Action Confirmation Proposals */}
              {msg.proposals &&
                msg.proposals.map((prop) => (
                  <div
                    key={prop.id}
                    className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 w-full max-w-md shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-bold text-slate-900">{prop.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5">{prop.summary}</p>
                      </div>
                    </div>

                    <div className="border-t border-b border-slate-100 py-2.5 space-y-1.5 text-xs">
                      {prop.details.map((d, i) => (
                        <div key={i} className="flex items-center justify-between gap-4">
                          <span className="text-slate-500">{d.label}</span>
                          <span className="font-medium text-slate-900 text-right tabular-nums">
                            {d.value}
                          </span>
                        </div>
                      ))}
                    </div>

                    {prop.status === 'error' && (
                      <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                        {prop.errorMessage}
                      </div>
                    )}

                    {prop.status === 'confirmed' ? (
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Cambios guardados en tu inventario</span>
                      </div>
                    ) : prop.status === 'cancelled' ? (
                      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                        <XCircle className="w-4 h-4" />
                        <span>Operación cancelada</span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleCancelProposal(msg.id, prop.id)}
                          disabled={executingProposalId === prop.id}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleConfirmProposal(msg.id, prop)}
                          disabled={executingProposalId === prop.id}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg"
                        >
                          {executingProposalId === prop.id ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Guardando...</span>
                            </>
                          ) : (
                            <span>Confirmar y guardar</span>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
            </div>

            {msg.role === 'user' && (
              <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0 mt-0.5">
                <UserIcon className="w-4 h-4" />
              </div>
            )}
          </div>
        ))}

        {sending && (
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div className="px-4 py-3 rounded-xl bg-white border border-slate-200 text-sm text-slate-500 inline-flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-violet-600" />
              <span>Consultando tu inventario...</span>
            </div>
          </div>
        )}
      </div>

      {/* Quick Prompts & Input */}
      <div className="p-4 bg-white border-t border-slate-200 space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => sendMessage(s)}
              disabled={sending}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {s}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Escribe una instrucción (ej. Agrega 20 unidades de café, ¿qué productos están agotados?)..."
            className="flex-1 px-4 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600 focus:bg-white"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Enviar</span>
          </button>
        </form>
      </div>
    </div>
  );
}
